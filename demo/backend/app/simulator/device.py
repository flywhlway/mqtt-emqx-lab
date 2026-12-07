"""设备模拟器：每台设备是一个真实的 MQTT 5.0 客户端，经故障注入代理连到 EMQX。

车端行为对应真实车载终端（T-Box）的常见做法：
- 连接：Client ID = 用户名 = 设备 ID，密码一机一密；持久会话（Clean Start=0 + 会话过期间隔），离线期间的下行指令由 Broker 代存。
- 遗嘱：异常掉线时由 Broker 代发 offline 状态（保留消息），正常下线则自己发 offline 再 DISCONNECT。
- 重连：指数退避 + 随机抖动，避免大量车辆同时重连把 Broker 打垮。
- 离线补偿：断线期间继续采集并写入本地环形缓存，重连后带原始采集时间补传，下游按（设备, 采集时间, 序号）幂等去重。
- 应用层保活：QoS 1 连续两次等不到 PUBACK 就主动判定链路已死并重连，不等 Keep Alive 超时。
"""
from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import random
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import aiomqtt
from paho.mqtt.packettypes import PacketTypes
from paho.mqtt.properties import Properties

from .. import topics
from ..config import settings
from . import can
from .geo import ROUTES, RouteCursor

log = logging.getLogger("sim")

ACK_TIMEOUT_S = 5.0
BUFFER_MAX = 900
REPLAY_RATE = 25  # 补传限速：每秒条数，避免重连瞬间冲击 Broker


def now_ms() -> int:
    return int(time.time() * 1000)


class LabClient(aiomqtt.Client):
    """在 aiomqtt 基础上记下 CONNACK 里的 Session Present 标志。"""

    session_present: bool | None = None

    def _on_connect(self, client, userdata, flags, reason_code, properties=None):  # type: ignore[override]
        self.session_present = bool(getattr(flags, "session_present", False))
        super()._on_connect(client, userdata, flags, reason_code, properties)


@dataclass
class DeviceConfig:
    interval_s: float = 1.0
    qos: int = 1
    keepalive: int = 20
    clean_start: bool = False
    session_expiry_s: int = 3600
    will_delay_s: int = 0


@dataclass
class Counters:
    produced: int = 0        # 采集的样本数
    sent: int = 0            # 交给 Broker 的发布次数
    acked: int = 0           # QoS1 收到 PUBACK 的次数
    ack_timeouts: int = 0    # 等确认超时的次数
    buffered: int = 0        # 进入离线缓存的次数
    replayed: int = 0        # 补传成功的条数
    dropped: int = 0         # 缓存溢出被丢弃的条数
    connects: int = 0        # 成功建立连接的次数
    connect_failures: int = 0
    commands: int = 0


@dataclass
class Device:
    device_id: str
    kind: str
    tenant: str
    name: str
    config: DeviceConfig = field(default_factory=DeviceConfig)
    emit_event: Callable[[dict[str, Any]], None] = lambda e: None
    record_trace: Callable[[dict[str, Any]], None] = lambda t: None

    state: str = "stopped"  # stopped / connecting / online / backoff
    session_present: bool | None = None
    last_error: str = ""
    retry_in_s: float = 0.0
    attempt: int = 0
    connected_at: int = 0
    counters: Counters = field(default_factory=Counters)
    last_sample: dict[str, Any] = field(default_factory=dict)
    faults: dict[str, float] = field(default_factory=dict)  # 故障名 → 结束时间戳

    def __post_init__(self) -> None:
        self._client: LabClient | None = None
        self._tasks: list[asyncio.Task] = []
        self._buffer: deque[tuple[str, dict[str, Any]]] = deque()
        self._seq = 0
        self._event_seq = 0
        self._boot = f"{int(time.time()) & 0xFFFFFF:06x}"
        self._ack_fail_streak = 0
        self._kick = asyncio.Event()
        self._inflight = 0
        self._stopping = False

    # ---------- 对外 ----------
    @property
    def client_id(self) -> str:
        return self.device_id

    def start(self) -> None:
        if self._tasks:
            return
        self._stopping = False
        self._tasks = [asyncio.create_task(self._conn_loop(), name=f"conn-{self.device_id}"),
                       asyncio.create_task(self._produce_loop(), name=f"prod-{self.device_id}")]

    async def stop(self) -> None:
        self._stopping = True
        client = self._client
        if client is not None and self.state == "online":
            with contextlib.suppress(Exception):
                await client.publish(self._topic_up("status"), self._status_payload(False, "shutdown"),
                                     qos=1, retain=True, timeout=2)
        for t in self._tasks:
            t.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks = []
        self._set_state("stopped")

    def snapshot(self) -> dict[str, Any]:
        active = {k: round(v - time.time(), 1) for k, v in self.faults.items() if v > time.time()}
        return {
            "device_id": self.device_id, "kind": self.kind, "tenant": self.tenant, "name": self.name,
            "state": self.state, "session_present": self.session_present, "last_error": self.last_error,
            "retry_in_s": round(self.retry_in_s, 1), "attempt": self.attempt,
            "connected_at": self.connected_at, "buffer_len": len(self._buffer),
            "config": self.config.__dict__, "counters": self.counters.__dict__,
            "faults": active, "sample": self.last_sample,
        }

    def inject(self, fault: str, duration_s: float) -> None:
        self.faults[fault] = time.time() + duration_s
        self.emit_event({"type": "sim", "device_id": self.device_id, "event": "fault", "fault": fault,
                         "duration_s": duration_s})

    def fault_on(self, fault: str) -> bool:
        return self.faults.get(fault, 0) > time.time()

    # ---------- 子类实现 ----------
    def sample(self, dt: float) -> dict[str, Any]:
        raise NotImplementedError

    async def on_command(self, cmd: dict[str, Any]) -> dict[str, Any]:
        return {"result": "rejected", "detail": "该设备不支持指令"}

    def extra_tick(self, sample: dict[str, Any]) -> None:
        """每个采样周期额外要发的东西（如 CAN 帧）。"""

    # ---------- 内部 ----------
    def _topic_up(self, channel: str) -> str:
        return topics.up(self.tenant, self.kind, self.device_id, channel)

    def _status_payload(self, online: bool, reason: str) -> str:
        return json.dumps({"online": online, "reason": reason, "ts": now_ms(), "device_id": self.device_id})

    def _set_state(self, state: str) -> None:
        if state != self.state:
            self.state = state
            self.emit_event({"type": "sim", "device_id": self.device_id, "event": "state", "state": state,
                             "attempt": self.attempt, "retry_in_s": round(self.retry_in_s, 1),
                             "session_present": self.session_present, "error": self.last_error})

    def _make_client(self) -> LabClient:
        props = Properties(PacketTypes.CONNECT)
        props.SessionExpiryInterval = self.config.session_expiry_s
        will_props = Properties(PacketTypes.WILLMESSAGE)
        will_props.WillDelayInterval = self.config.will_delay_s
        will = aiomqtt.Will(topic=self._topic_up("status"), payload=self._status_payload(False, "lost"),
                            qos=1, retain=True, properties=will_props)
        return LabClient(
            hostname="127.0.0.1", port=settings.chaos_tcp_port,  # 经故障注入代理转发到 EMQX
            identifier=self.client_id, username=self.device_id,
            password=settings.device_secret(self.device_id),
            protocol=aiomqtt.ProtocolVersion.V5, clean_start=self.config.clean_start, properties=props,
            will=will, keepalive=self.config.keepalive, timeout=ACK_TIMEOUT_S,
        )

    async def _conn_loop(self) -> None:
        while not self._stopping:
            self._set_state("connecting")
            was_online = False
            try:
                client = self._make_client()
                async with client:
                    self._client = client
                    self.session_present = client.session_present
                    await client.subscribe(topics.down(self.tenant, self.kind, self.device_id, "#"), qos=1)
                    await client.publish(self._topic_up("status"), self._status_payload(True, "connected"),
                                         qos=1, retain=True)
                    self.attempt, self.retry_in_s, self.last_error = 0, 0.0, ""
                    self._ack_fail_streak = 0
                    self._kick.clear()
                    self.connected_at = now_ms()
                    self.counters.connects += 1
                    was_online = True
                    self._set_state("online")
                    reader = asyncio.create_task(self._read_loop(client))
                    replay = asyncio.create_task(self._replay_loop(client))
                    kick = asyncio.create_task(self._kick.wait())
                    try:
                        done, _ = await asyncio.wait({reader, kick}, return_when=asyncio.FIRST_COMPLETED)
                        if reader in done:
                            reader.result()
                        else:
                            raise aiomqtt.MqttError("连续等不到 PUBACK，判定链路已死，主动重连")
                    finally:
                        for t in (reader, replay, kick):
                            t.cancel()
                        await asyncio.gather(reader, replay, kick, return_exceptions=True)
            except aiomqtt.MqttError as exc:
                self.last_error = str(exc)
                if not was_online:
                    self.counters.connect_failures += 1
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.last_error = f"{type(exc).__name__}: {exc}"
                log.exception("设备 %s 连接循环异常", self.device_id)
            finally:
                self._client = None
            if self._stopping:
                break
            # 指数退避 + 抖动：1s、2s、4s … 封顶 30s，再乘 0.5～1.0 的随机系数
            self.attempt += 1
            self.retry_in_s = min(30.0, 2.0 ** (self.attempt - 1)) * (0.5 + random.random() / 2)
            self._set_state("backoff")
            await asyncio.sleep(self.retry_in_s)

    async def _read_loop(self, client: LabClient) -> None:
        async for msg in client.messages:
            asyncio.create_task(self._handle_down(client, msg))

    async def _handle_down(self, client: LabClient, msg: aiomqtt.Message) -> None:
        try:
            cmd = json.loads(msg.payload)
        except (ValueError, TypeError):
            return
        self.counters.commands += 1
        props = msg.properties
        response_topic = getattr(props, "ResponseTopic", None) if props else None
        correlation = getattr(props, "CorrelationData", None) if props else None
        started = time.time()
        self.emit_event({"type": "cmd", "stage": "received", "device_id": self.device_id,
                         "cmd_id": cmd.get("cmd_id"), "cmd_type": cmd.get("type"), "ts": now_ms()})
        expire_at = cmd.get("expire_at")
        if isinstance(expire_at, (int, float)) and now_ms() > expire_at:
            # 纵深防御：不依赖 Broker 的消息过期，车端自己拒绝过期指令
            late_s = (now_ms() - expire_at) / 1000
            result = {"result": "stale", "detail": f"指令到达时已过期 {late_s:.1f} 秒，车端拒绝执行"}
        else:
            result = await self.on_command(cmd)
        reply = {"cmd_id": cmd.get("cmd_id"), "type": cmd.get("type"), "ts": now_ms(),
                 "exec_ms": int((time.time() - started) * 1000), **result}
        if response_topic:
            rprops = Properties(PacketTypes.PUBLISH)
            if correlation:
                rprops.CorrelationData = correlation
            with contextlib.suppress(aiomqtt.MqttError):
                await client.publish(response_topic, json.dumps(reply, ensure_ascii=False), qos=1,
                                     properties=rprops)

    async def _produce_loop(self) -> None:
        last = time.time()
        while not self._stopping:
            await asyncio.sleep(self.config.interval_s)
            now = time.time()
            dt, last = now - last, now
            body = self.sample(dt)
            self._seq += 1
            self.counters.produced += 1
            payload = {"ts": now_ms(), "seq": self._seq, "trace_id": f"{self.device_id}.{self._boot}.{self._seq}",
                       "replay": 0, **body}
            self.last_sample = payload
            self.emit("telemetry", payload, self.config.qos)
            self.extra_tick(payload)

    def emit(self, channel: str, payload: dict[str, Any], qos: int, *, keep_offline: bool = True) -> None:
        """在线就发，不在线（或在途太多）就进离线缓存。"""
        client = self._client
        if self.state == "online" and client is not None and self._inflight < 64:
            asyncio.create_task(self._publish(client, channel, payload, qos, keep_offline))
        elif keep_offline:
            self._to_buffer(channel, payload)

    def _to_buffer(self, channel: str, payload: dict[str, Any]) -> None:
        if len(self._buffer) >= BUFFER_MAX:
            self._buffer.popleft()  # 缓存满了丢最旧的：保新弃旧
            self.counters.dropped += 1
        self._buffer.append((channel, payload))
        self.counters.buffered += 1

    async def _publish(self, client: LabClient, channel: str, payload: dict[str, Any], qos: int,
                       keep_offline: bool) -> bool:
        topic = self._topic_up(channel)
        self._inflight += 1
        try:
            sent_at = now_ms()
            await client.publish(topic, json.dumps(payload, ensure_ascii=False), qos=qos, timeout=ACK_TIMEOUT_S)
            self.counters.sent += 1
            if qos:
                self.counters.acked += 1
                self._ack_fail_streak = 0
            if channel == "telemetry":
                self.record_trace({"trace_id": payload["trace_id"], "device_id": self.device_id, "topic": topic,
                                   "qos": qos, "device_ts": payload["ts"], "publish_ts": sent_at,
                                   "ack_ts": now_ms() if qos else None, "replay": payload.get("replay", 0),
                                   "bytes": len(json.dumps(payload))})
            return True
        except aiomqtt.MqttError:
            if qos:
                self.counters.ack_timeouts += 1
                self._ack_fail_streak += 1
                if self._ack_fail_streak >= 2:
                    self._kick.set()
            if keep_offline and (qos or self.state != "online"):
                self._to_buffer(channel, payload)
            return False
        finally:
            self._inflight -= 1

    async def _replay_loop(self, client: LabClient) -> None:
        """重连后补传离线缓存：一律用 QoS 1，带 replay=1 和原始采集时间。"""
        while True:
            if not self._buffer:
                await asyncio.sleep(0.5)
                continue
            channel, payload = self._buffer.popleft()
            payload = {**payload, "replay": 1}
            try:
                ok = await self._publish(client, channel, payload, 1, keep_offline=True)
            except asyncio.CancelledError:
                # 补传途中连接被重置：这条数据还没确认，放回队首，下次重连后接着补
                self._buffer.appendleft((channel, payload))
                raise
            if ok:
                self.counters.replayed += 1
            else:
                await asyncio.sleep(1.0)
            await asyncio.sleep(1 / REPLAY_RATE)


# ======================= 车辆 =======================
class Vehicle(Device):
    def __post_init__(self) -> None:
        super().__post_init__()
        route = random.choice(list(ROUTES))
        self.route = RouteCursor(route, random.random())
        self.speed = random.uniform(20, 60)
        self.target_speed = self.speed
        self.soc = random.uniform(45, 95)
        self.battery_temp = random.uniform(26, 32)
        self.odometer = random.uniform(3000, 60000)
        self.power = "driving"  # driving / charging / ota
        self.fw_version = "2.4.0"
        self.doors_locked = True
        self.ac_on = False
        self._mood_until = 0.0
        self._can_tick = 0
        self.ota: dict[str, Any] | None = None

    def sample(self, dt: float) -> dict[str, Any]:
        now = time.time()
        if self.power == "driving":
            if now > self._mood_until:
                self.target_speed = random.choice([0, 35, 50, 60, 80, 100, 110])
                self._mood_until = now + random.uniform(15, 40)
            target = 138.0 if self.fault_on("overspeed") else self.target_speed
            step = max(-10.0, min(7.0, target - self.speed)) * dt
            self.speed = max(0.0, self.speed + step + random.uniform(-0.6, 0.6))
            if self.soc <= 4:
                self.power = "charging"
        else:
            self.speed = max(0.0, self.speed - 12 * dt)
            if self.power == "charging":
                self.soc = min(100.0, self.soc + 0.6 * dt)  # 充电速度做了加速，便于观察
                if self.soc >= 90:
                    self.power = "driving"
        dist_m = self.speed / 3.6 * dt
        lat, lon = self.route.advance(dist_m)
        self.odometer += dist_m / 1000
        if self.power == "driving":
            self.soc = max(0.0, self.soc - dist_m / 1000 * 1.2)  # 能耗做了加速
        if self.fault_on("low_soc"):
            self.soc = min(self.soc, 8.0)
        temp_target = 28 + self.speed * 0.07 + (9 if self.power == "charging" else 0)
        if self.fault_on("overheat"):
            temp_target = 68
        self.battery_temp += (temp_target - self.battery_temp) * min(1.0, 0.12 * dt) + random.uniform(-0.15, 0.15)
        rpm = self.speed * 92 + random.uniform(-30, 30) if self.speed > 0.5 else 0
        return {
            "speed": round(self.speed, 1), "soc": round(self.soc, 1),
            "battery_temp": round(self.battery_temp, 1), "motor_rpm": round(max(0, rpm)),
            "lat": round(lat, 6), "lon": round(lon, 6), "odometer": round(self.odometer, 2),
            "power": self.power, "route": self.route.name, "fw": self.fw_version,
            "doors_locked": self.doors_locked, "ac_on": self.ac_on,
        }

    def extra_tick(self, sample: dict[str, Any]) -> None:
        self._can_tick += 1
        if self._can_tick % 3 == 0:  # 每 3 个周期上报一批 CAN 原始帧，QoS 0，掉了不补
            values = {"speed": sample["speed"], "odometer": sample["odometer"], "soc": sample["soc"],
                      "battery_temp": sample["battery_temp"], "pack_voltage": 320 + sample["soc"] * 0.8,
                      "motor_rpm": sample["motor_rpm"], "motor_torque": sample["speed"] * 1.5}
            self.emit("can", {"ts": sample["ts"], "frames": can.encode_frames(values, sample["ts"])}, 0,
                      keep_offline=False)

    def report_dtc(self, code: str | None = None) -> dict[str, Any]:
        item = next((d for d in can.DTC_CATALOG if d["dtc"] == code), None) or random.choice(can.DTC_CATALOG)
        self._event_seq += 1  # 事件用独立序号，遥测序号保持连续，方便按序号找缺口
        payload = {
            "ts": now_ms(), "seq": self._event_seq,
            "trace_id": f"{self.device_id}.{self._boot}.e{self._event_seq}",
            **item, "status": "confirmed",
            "freeze_frame": {"speed": round(self.speed, 1), "soc": round(self.soc, 1),
                             "battery_temp": round(self.battery_temp, 1), "odometer": round(self.odometer, 1)},
        }
        self.emit("dtc", payload, 1)
        return payload

    async def on_command(self, cmd: dict[str, Any]) -> dict[str, Any]:
        ctype = cmd.get("type")
        await asyncio.sleep(random.uniform(0.2, 0.8))  # 车内总线执行耗时
        if ctype == "door_lock":
            self.doors_locked = True
            return {"result": "ok", "detail": "车门已上锁"}
        if ctype == "door_unlock":
            if self.speed > 5:
                return {"result": "rejected", "detail": f"车速 {self.speed:.0f} km/h，行驶中拒绝解锁"}
            self.doors_locked = False
            return {"result": "ok", "detail": "车门已解锁"}
        if ctype == "ac_on":
            self.ac_on = True
            return {"result": "ok", "detail": f"空调已开启，目标 {cmd.get('params', {}).get('temp', 24)}℃"}
        if ctype == "ac_off":
            self.ac_on = False
            return {"result": "ok", "detail": "空调已关闭"}
        if ctype == "find_car":
            return {"result": "ok", "detail": "已闪灯鸣笛"}
        if ctype == "ota_start":
            if self.ota and self.ota.get("stage") not in ("success", "failed"):
                return {"result": "rejected", "detail": "已有升级任务在进行"}
            params = cmd.get("params", {})
            self.ota = {"task_id": cmd.get("cmd_id"), "version": params.get("version", "2.5.0"),
                        "size_mb": params.get("size_mb", 120), "stage": "accepted", "progress": 0}
            asyncio.create_task(self._ota_run())
            return {"result": "ok", "detail": f"已接受升级任务，目标版本 {self.ota['version']}"}
        return {"result": "rejected", "detail": f"未知指令 {ctype}"}

    async def _ota_run(self) -> None:
        """OTA 状态机：下载（断线暂停、恢复后续传）→ 校验 → 安装（驻车）→ 重启 → 成功。"""
        assert self.ota is not None
        ota = self.ota

        def report() -> None:
            self.emit("ota", {"ts": now_ms(), "task_id": ota["task_id"], "version": ota["version"],
                              "stage": ota["stage"], "progress": ota["progress"], "from": self.fw_version}, 1)

        ota["stage"] = "downloading"
        while ota["progress"] < 100:
            await asyncio.sleep(1.0)
            if self.state != "online":
                continue  # 断点续传：离线时不前进，恢复后从原进度继续
            ota["progress"] = min(100, ota["progress"] + random.randint(6, 12))
            report()
        ota["stage"] = "verifying"
        report()
        await asyncio.sleep(2)
        ota["stage"] = "installing"
        prev_power, self.power = self.power, "ota"
        report()
        await asyncio.sleep(4)
        self.fw_version = ota["version"]
        ota["stage"] = "success"
        self.power = "driving" if prev_power == "ota" else prev_power
        report()


# ======================= 充电桩 =======================
class ChargingPile(Device):
    def __post_init__(self) -> None:
        super().__post_init__()
        self.energy = random.uniform(1000, 9000)
        self.charging = random.random() > 0.4
        self._switch_at = time.time() + random.uniform(30, 120)
        self.locked = False

    def sample(self, dt: float) -> dict[str, Any]:
        if time.time() > self._switch_at:
            self.charging = not self.charging
            self._switch_at = time.time() + random.uniform(40, 150)
        power = random.uniform(55, 118) if self.charging and not self.locked else 0.0
        voltage = random.uniform(395, 410) if power else random.uniform(0, 1)
        self.energy += power * dt / 3600
        return {"power_kw": round(power, 1), "voltage": round(voltage, 1),
                "current": round(power * 1000 / voltage, 1) if power else 0.0,
                "energy_kwh": round(self.energy, 2),
                "connector": "charging" if power else ("locked" if self.locked else "idle"),
                "temp": round(30 + power * 0.12 + random.uniform(-1, 1), 1)}

    async def on_command(self, cmd: dict[str, Any]) -> dict[str, Any]:
        if cmd.get("type") == "pile_lock":
            self.locked = True
            return {"result": "ok", "detail": "充电枪已锁定，停止充电"}
        if cmd.get("type") == "pile_unlock":
            self.locked = False
            return {"result": "ok", "detail": "充电枪已解锁"}
        return {"result": "rejected", "detail": f"未知指令 {cmd.get('type')}"}


# ======================= 环境传感器 =======================
class EnvSensor(Device):
    def __post_init__(self) -> None:
        super().__post_init__()
        self.temp = random.uniform(2, 8)  # 冷链场景
        self.humidity = random.uniform(55, 75)
        self.battery = random.uniform(60, 100)

    def sample(self, dt: float) -> dict[str, Any]:
        self.temp += random.uniform(-0.15, 0.15)
        self.humidity = max(20.0, min(95.0, self.humidity + random.uniform(-0.4, 0.4)))
        self.battery = max(0.0, self.battery - 0.001 * dt)
        return {"temperature": round(self.temp, 2), "humidity": round(self.humidity, 1),
                "battery": round(self.battery, 1), "door_open": random.random() < 0.02}


KINDS: dict[str, type[Device]] = {"veh": Vehicle, "pile": ChargingPile, "sensor": EnvSensor}
