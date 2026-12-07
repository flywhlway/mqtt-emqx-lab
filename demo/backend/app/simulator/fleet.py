"""车队管理：创建/启停设备，向 EMQX 登记设备凭据，保存最近的发布追踪记录。"""
from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict
from collections.abc import Callable
from typing import Any

from ..config import settings
from ..emqx_api import EmqxApi
from .device import KINDS, Device, DeviceConfig

log = logging.getLogger("fleet")

ID_FORMAT = {"veh": "LSVLAB{:011d}", "pile": "PILE-{:04d}", "sensor": "SENS-{:04d}"}
NAME_FORMAT = {"veh": "沪AD{:05d}", "pile": "充电桩 {:02d} 号", "sensor": "冷链传感器 {:02d} 号"}
MAX_DEVICES = 300


class Fleet:
    def __init__(self, api: EmqxApi, emit_event: Callable[[dict[str, Any]], None]) -> None:
        self.api = api
        self.emit_event = emit_event
        self.devices: dict[str, Device] = {}
        self._next = {"veh": 1, "pile": 1, "sensor": 1}      # 设备 ID 的序号
        self._display = {"veh": 1, "pile": 1, "sensor": 1}   # 显示名里的序号，始终连续
        self.traces: OrderedDict[str, dict[str, Any]] = OrderedDict()

    def _record_trace(self, rec: dict[str, Any]) -> None:
        self.traces[rec["trace_id"]] = rec
        while len(self.traces) > 6000:
            self.traces.popitem(last=False)

    async def add(self, kind: str, count: int = 1, *, config: DeviceConfig | None = None,
                  autostart: bool = True) -> list[Device]:
        if kind not in KINDS:
            raise ValueError(f"未知设备类型 {kind}")
        if len(self.devices) + count > MAX_DEVICES:
            raise ValueError(f"设备总数上限 {MAX_DEVICES}")
        created: list[Device] = []
        for _ in range(count):
            n = self._next[kind]
            self._next[kind] += 1
            shown = self._display[kind]
            self._display[kind] += 1
            device_id = ID_FORMAT[kind].format(n)
            cfg = DeviceConfig(**(config.__dict__ if config else {}))
            if kind != "veh" and config is None:
                cfg.interval_s = 2.0
            dev = KINDS[kind](device_id=device_id, kind=kind, tenant=settings.tenant,
                              name=NAME_FORMAT[kind].format(shown), config=cfg,
                              emit_event=self.emit_event, record_trace=self._record_trace)
            # 设备入网登记：把一机一密的凭据写进 EMQX 的内置认证库
            await self.api.upsert_user(device_id, settings.device_secret(device_id))
            self.devices[device_id] = dev
            created.append(dev)
        if autostart:
            for i, dev in enumerate(created):
                dev.start()
                if i % 20 == 19:
                    await asyncio.sleep(0.2)  # 分批上线，别让模拟器自己制造连接风暴
        return created

    def reserve_dynamic_ids(self) -> None:
        """默认车队建好后调用：之后新增的设备改用带启动时间的序号段。

        默认车队的 ID 每次启动都一样（文档和实验里好引用）；临时加的设备如果也从小号排起，
        后端重启后就会复用以前的 ID，和数仓里上一批同名设备的历史数据混在一起。
        """
        base = (int(time.time()) % 100_000_000) * 1000
        for kind in self._next:
            self._next[kind] = base + 1

    def get(self, device_id: str) -> Device:
        dev = self.devices.get(device_id)
        if dev is None:
            raise KeyError(device_id)
        return dev

    async def remove(self, device_id: str) -> None:
        dev = self.devices.pop(device_id, None)
        if dev is None:
            return
        await dev.stop()
        await self.api.kick(device_id)
        await self.api.delete_user(device_id)

    async def stop_all(self) -> None:
        await asyncio.gather(*(d.stop() for d in self.devices.values()), return_exceptions=True)

    def start_all(self) -> None:
        for d in self.devices.values():
            d.start()

    def summary(self) -> dict[str, Any]:
        states: dict[str, int] = {}
        kinds: dict[str, int] = {}
        totals = {"produced": 0, "sent": 0, "acked": 0, "buffered": 0, "replayed": 0, "dropped": 0,
                  "ack_timeouts": 0, "connects": 0}
        buffer_len = 0
        for d in self.devices.values():
            states[d.state] = states.get(d.state, 0) + 1
            kinds[d.kind] = kinds.get(d.kind, 0) + 1
            buffer_len += len(d._buffer)
            for k in totals:
                totals[k] += getattr(d.counters, k)
        return {"total": len(self.devices), "states": states, "kinds": kinds, "totals": totals,
                "buffer_len": buffer_len}
