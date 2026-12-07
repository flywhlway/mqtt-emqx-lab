"""云端业务服务：以 svc-backend 身份直连 EMQX，扮演「车云服务」的角色。

- 订阅全部上行主题，维护每台设备的「设备影子」（云端看到的最新状态）。
- 下发指令：MQTT 5.0 请求/响应模式——响应主题 + 关联数据 + 消息过期间隔。
- 按序号统计云端实际收到的条数、重复条数和缺口，用来对照设备侧的发送计数。
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from collections import OrderedDict, deque
from typing import Any

import aiomqtt
from paho.mqtt.packettypes import PacketTypes
from paho.mqtt.properties import Properties

from . import topics
from .config import settings
from .live import Hub
from .simulator import can

log = logging.getLogger("cloud")


def now_ms() -> int:
    return int(time.time() * 1000)


class SeqTracker:
    """按序号去重与找缺口。只保留最近一段窗口，内存有界。"""

    def __init__(self) -> None:
        self.seen: set[int] = set()
        self.first: int | None = None
        self.max = 0
        self.unique = 0
        self.duplicates = 0
        self.replayed = 0

    def add(self, seq: int, replay: bool) -> None:
        if self.first is None:
            self.first = seq
        if seq in self.seen:
            self.duplicates += 1
            return
        self.seen.add(seq)
        self.unique += 1
        if replay:
            self.replayed += 1
        self.max = max(self.max, seq)
        if len(self.seen) > 20000:
            floor = self.max - 10000
            self.seen = {s for s in self.seen if s >= floor}

    @property
    def missing(self) -> int:
        if self.first is None:
            return 0
        return max(0, (self.max - self.first + 1) - self.unique)


class CloudService:
    def __init__(self, hub: Hub) -> None:
        self.hub = hub
        self.shadows: dict[str, dict[str, Any]] = {}
        self.trackers: dict[str, SeqTracker] = {}
        self.commands: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self.recv_ts: OrderedDict[str, int] = OrderedDict()  # trace_id → 云端收到时间
        self.can_frames: dict[str, dict[str, Any]] = {}
        self.connected = False
        self.total_in = 0
        self._rate_window: deque[tuple[float, int]] = deque(maxlen=20)
        self._client: aiomqtt.Client | None = None
        self._task: asyncio.Task | None = None

    def start(self) -> None:
        self._task = asyncio.create_task(self._run(), name="cloud-service")

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)

    async def _run(self) -> None:
        while True:
            try:
                # 持久会话：云端服务短暂断线期间，EMQX 把 QoS 1 的上行消息存在会话队列里，重连后补发
                props = Properties(PacketTypes.CONNECT)
                props.SessionExpiryInterval = 300
                async with aiomqtt.Client(
                    hostname=settings.emqx_host, port=settings.emqx_mqtt_port,
                    identifier="svc-backend-live", username=settings.mqtt_backend_user,
                    password=settings.mqtt_backend_password, protocol=aiomqtt.ProtocolVersion.V5,
                    clean_start=False, properties=props, keepalive=30, max_queued_incoming_messages=20000,
                ) as client:
                    self._client = client
                    await client.subscribe("iov/v1/+/+/+/up/#", qos=1)
                    self.connected = True
                    log.info("云端服务已连接 EMQX")
                    async for msg in client.messages:
                        try:
                            self._on_message(msg)
                        except Exception:
                            log.exception("处理上行消息失败 topic=%s", msg.topic)
            except aiomqtt.MqttError as exc:
                log.warning("云端服务断开：%s，3 秒后重连", exc)
            finally:
                self.connected = False
                self._client = None
            await asyncio.sleep(3)

    def _shadow(self, info: dict[str, str]) -> dict[str, Any]:
        sid = info["device_id"]
        sh = self.shadows.get(sid)
        if sh is None:
            sh = {"device_id": sid, "kind": info["kind"], "tenant": info["tenant"], "online": None,
                  "status_reason": "", "status_ts": 0, "last_seen": 0, "telemetry": {}, "ota": None,
                  "last_dtc": None}
            self.shadows[sid] = sh
        return sh

    def _on_message(self, msg: aiomqtt.Message) -> None:
        topic = str(msg.topic)
        info = topics.parse(topic)
        if info is None or info["direction"] != "up":
            return
        self.total_in += 1
        try:
            payload = json.loads(msg.payload) if msg.payload else {}
        except (ValueError, TypeError):
            return
        sh = self._shadow(info)
        channel = info["channel"]
        device_id = info["device_id"]
        if channel == "telemetry":
            sh["telemetry"] = payload
            sh["last_seen"] = now_ms()
            sh["lag_ms"] = now_ms() - int(payload.get("ts", now_ms()))
            seq = payload.get("seq")
            if isinstance(seq, int):
                self.trackers.setdefault(device_id, SeqTracker()).add(seq, bool(payload.get("replay")))
            tid = payload.get("trace_id")
            if tid:
                self.recv_ts[tid] = now_ms()
                while len(self.recv_ts) > 6000:
                    self.recv_ts.popitem(last=False)
        elif channel == "status":
            if not msg.retain or sh["online"] is None:
                changed = sh["online"] != payload.get("online")
                sh["online"] = bool(payload.get("online"))
                sh["status_reason"] = payload.get("reason", "")
                sh["status_ts"] = payload.get("ts", now_ms())
                if changed and not msg.retain:
                    self.hub.publish({"type": "status", "device_id": device_id, "online": sh["online"],
                                      "reason": sh["status_reason"], "kind": info["kind"]})
        elif channel == "reply":
            self._on_reply(device_id, payload, msg)
        elif channel == "ota":
            sh["ota"] = payload
            self.hub.publish({"type": "ota", "device_id": device_id, **payload})
        elif channel == "dtc":
            sh["last_dtc"] = payload
            self.hub.publish({"type": "dtc", "device_id": device_id, **payload})
        elif channel == "can":
            frames = payload.get("frames", [])
            decoded = [{**f, "signals": can.decode_frame(int(f["id"], 16), f["d"])} for f in frames]
            self.can_frames[device_id] = {"ts": payload.get("ts"), "frames": decoded,
                                          "topic": topic, "bytes": len(msg.payload)}

    # ---------- 指令 ----------
    def _on_reply(self, device_id: str, payload: dict[str, Any], msg: aiomqtt.Message) -> None:
        corr = getattr(msg.properties, "CorrelationData", None) if msg.properties else None
        cmd_id = corr.decode() if corr else payload.get("cmd_id")
        cmd = self.commands.get(cmd_id or "")
        if cmd is None:
            return
        if payload.get("result") == "stale":
            cmd["state"] = "expired"   # 指令过了有效期才到车端，车端拒绝执行
        else:
            cmd["state"] = "ok" if payload.get("result") == "ok" else "rejected"
        cmd["reply"] = payload
        cmd["replied_ts"] = now_ms()
        cmd["latency_ms"] = cmd["replied_ts"] - cmd["created_ts"]
        self.hub.publish({"type": "cmd", "stage": "replied", **cmd})

    async def send_command(self, device_id: str, kind: str, ctype: str, params: dict[str, Any] | None,
                           expiry_s: int = 30) -> dict[str, Any]:
        client = self._client
        if client is None:
            raise RuntimeError("云端服务尚未连接到 EMQX")
        cmd_id = uuid.uuid4().hex[:12]
        topic = topics.down(settings.tenant, kind, device_id, "cmd")
        response_topic = topics.up(settings.tenant, kind, device_id, "reply")
        props = Properties(PacketTypes.PUBLISH)
        props.ResponseTopic = response_topic          # 告诉设备把应答发到哪
        props.CorrelationData = cmd_id.encode()       # 应答原样带回，用来对上是哪条请求
        props.MessageExpiryInterval = expiry_s        # 设备离线超过这个时间，Broker 直接丢弃这条指令
        props.UserProperty = [("issuer", "svc-backend"), ("cmd_type", ctype)]
        cmd = {"cmd_id": cmd_id, "device_id": device_id, "kind": kind, "cmd_type": ctype,
               "params": params or {}, "expiry_s": expiry_s, "state": "sending", "created_ts": now_ms(),
               "topic": topic, "response_topic": response_topic, "reply": None, "latency_ms": None}
        self.commands[cmd_id] = cmd
        while len(self.commands) > 500:
            self.commands.popitem(last=False)
        # 载荷里也带上失效时刻：消息过期间隔只管「还没开始投递」的消息，
        # 已发出但未确认的指令在会话恢复后仍会被重发，所以车端必须自己再校验一次有效期
        body = json.dumps({"cmd_id": cmd_id, "type": ctype, "params": params or {}, "ts": now_ms(),
                           "expire_at": now_ms() + expiry_s * 1000}, ensure_ascii=False)
        await client.publish(topic, body, qos=1, properties=props)
        cmd["state"] = "sent"   # Broker 已确认收下；设备不在线时由持久会话代存
        cmd["sent_ts"] = now_ms()
        self.hub.publish({"type": "cmd", "stage": "sent", **cmd})
        asyncio.create_task(self._expire(cmd_id, expiry_s))
        return cmd

    async def _expire(self, cmd_id: str, expiry_s: int) -> None:
        await asyncio.sleep(expiry_s + 3)
        cmd = self.commands.get(cmd_id)
        if cmd and cmd["state"] == "sent":
            cmd["state"] = "expired"
            self.hub.publish({"type": "cmd", "stage": "expired", **cmd})

    # ---------- 汇总 ----------
    def rate(self) -> float:
        now = time.time()
        self._rate_window.append((now, self.total_in))
        if len(self._rate_window) < 2:
            return 0.0
        (t0, c0), (t1, c1) = self._rate_window[0], self._rate_window[-1]
        return round((c1 - c0) / (t1 - t0), 1) if t1 > t0 else 0.0

    def shadow_list(self) -> list[dict[str, Any]]:
        out = []
        for sid, sh in self.shadows.items():
            tr = self.trackers.get(sid)
            out.append({**sh, "recv": {"unique": tr.unique, "duplicates": tr.duplicates,
                                       "missing": tr.missing, "replayed": tr.replayed, "max_seq": tr.max}
                        if tr else None})
        return out

    def forget(self, device_id: str) -> None:
        self.shadows.pop(device_id, None)
        self.trackers.pop(device_id, None)
        self.can_frames.pop(device_id, None)
