"""设备模拟器、故障注入、远程指令。"""
from __future__ import annotations

import asyncio
from typing import Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .. import topics
from ..simulator.device import DeviceConfig, Vehicle
from ..state import chaos, cloud, emqx, fleet

router = APIRouter(prefix="/api", tags=["模拟器"])


class AddDevices(BaseModel):
    kind: Literal["veh", "pile", "sensor"] = "veh"
    count: int = Field(1, ge=1, le=100)
    interval_s: float | None = Field(None, ge=0.2, le=60)
    qos: Literal[0, 1] | None = None
    keepalive: int | None = Field(None, ge=5, le=600)
    clean_start: bool | None = None
    session_expiry_s: int | None = Field(None, ge=0, le=86400)


class PatchDevice(BaseModel):
    interval_s: float | None = Field(None, ge=0.2, le=60)
    qos: Literal[0, 1] | None = None
    keepalive: int | None = Field(None, ge=5, le=600)
    clean_start: bool | None = None
    session_expiry_s: int | None = Field(None, ge=0, le=86400)


class Fault(BaseModel):
    fault: Literal["overheat", "overspeed", "low_soc", "dtc", "cut", "tunnel", "weak", "ack_loss"]
    duration_s: float = Field(30, ge=1, le=600)
    delay_ms: int = Field(800, ge=0, le=10000)
    dtc: str | None = None


class Command(BaseModel):
    device_id: str
    type: str
    params: dict[str, Any] = {}
    expiry_s: int = Field(30, ge=1, le=3600)


def _device(device_id: str):
    try:
        return fleet.get(device_id)
    except KeyError:
        raise HTTPException(404, f"设备 {device_id} 不存在") from None


@router.get("/sim/devices")
async def list_devices() -> dict[str, Any]:
    return {"summary": fleet.summary(), "devices": [d.snapshot() for d in fleet.devices.values()]}


@router.post("/sim/devices")
async def add_devices(body: AddDevices) -> dict[str, Any]:
    cfg = None
    overrides = body.model_dump(exclude={"kind", "count"}, exclude_none=True)
    if overrides:
        cfg = DeviceConfig(**overrides)
        if body.kind != "veh" and body.interval_s is None:
            cfg.interval_s = 2.0
    try:
        created = await fleet.add(body.kind, body.count, config=cfg)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from None
    return {"created": [d.snapshot() for d in created]}


@router.delete("/sim/devices/{device_id}")
async def remove_device(device_id: str) -> dict[str, Any]:
    dev = _device(device_id)
    chaos.clear_policy(device_id)
    await fleet.remove(device_id)
    # 设备注销后把它留在 Broker 上的保留状态消息也清掉，否则新订阅者还会收到一条「已离线」
    status_topic = topics.up(dev.tenant, dev.kind, device_id, "status")
    await emqx.delete(f"/mqtt/retainer/message/{quote(status_topic, safe='')}", ok=(404,))
    await asyncio.sleep(0.3)  # 等下线时那条 offline 状态先被云端服务处理完，再清影子
    cloud.forget(device_id)
    return {"removed": device_id}


@router.patch("/sim/devices/{device_id}")
async def patch_device(device_id: str, body: PatchDevice) -> dict[str, Any]:
    dev = _device(device_id)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(dev.config, k, v)
    return dev.snapshot()


@router.post("/sim/devices/{device_id}/start")
async def start_device(device_id: str) -> dict[str, Any]:
    dev = _device(device_id)
    dev.start()
    return dev.snapshot()


@router.post("/sim/devices/{device_id}/stop")
async def stop_device(device_id: str) -> dict[str, Any]:
    dev = _device(device_id)
    await dev.stop()
    return dev.snapshot()


@router.post("/sim/start-all")
async def start_all() -> dict[str, Any]:
    fleet.start_all()
    return fleet.summary()


@router.post("/sim/stop-all")
async def stop_all() -> dict[str, Any]:
    await fleet.stop_all()
    return fleet.summary()


@router.post("/sim/devices/{device_id}/faults")
async def inject_fault(device_id: str, body: Fault) -> dict[str, Any]:
    """数据类故障改的是车端采样值；网络类故障由代理在传输层制造。"""
    dev = _device(device_id)
    detail: dict[str, Any] = {"fault": body.fault}
    if body.fault in ("overheat", "overspeed", "low_soc"):
        if not isinstance(dev, Vehicle):
            raise HTTPException(400, "只有车辆支持该故障")
        dev.inject(body.fault, body.duration_s)
    elif body.fault == "dtc":
        if not isinstance(dev, Vehicle):
            raise HTTPException(400, "只有车辆支持故障码")
        detail["dtc"] = dev.report_dtc(body.dtc)
    elif body.fault == "cut":
        detail["links_cut"] = chaos.cut(device_id)
        dev.inject("cut", 1)
    elif body.fault == "tunnel":
        chaos.set_policy(device_id, drop_c2s=True, drop_s2c=True, duration_s=body.duration_s)
        dev.inject("tunnel", body.duration_s)
    elif body.fault == "weak":
        chaos.set_policy(device_id, delay_ms=body.delay_ms, duration_s=body.duration_s)
        dev.inject("weak", body.duration_s)
    elif body.fault == "ack_loss":
        chaos.set_policy(device_id, drop_s2c=True, duration_s=body.duration_s)
        dev.inject("ack_loss", body.duration_s)
    return {"device": dev.snapshot(), **detail}


@router.delete("/sim/devices/{device_id}/faults")
async def clear_faults(device_id: str) -> dict[str, Any]:
    dev = _device(device_id)
    dev.faults.clear()
    chaos.clear_policy(device_id)
    return dev.snapshot()


# ---------- 故障注入代理（浏览器实验用）----------
class PolicyBody(BaseModel):
    delay_ms: int = Field(0, ge=0, le=10000)
    drop_c2s: bool = False
    drop_s2c: bool = False
    duration_s: float | None = Field(None, ge=1, le=600)


@router.get("/chaos")
async def chaos_snapshot() -> dict[str, Any]:
    return chaos.snapshot()


@router.put("/chaos/policy/{key:path}")
async def chaos_set(key: str, body: PolicyBody) -> dict[str, Any]:
    return chaos.set_policy(key, **body.model_dump()).to_dict()


@router.delete("/chaos/policy/{key:path}")
async def chaos_clear(key: str) -> dict[str, Any]:
    return {"cleared": chaos.clear_policy(key)}


@router.post("/chaos/cut/{key:path}")
async def chaos_cut(key: str) -> dict[str, Any]:
    return {"links_cut": chaos.cut(key)}


# ---------- 指令 ----------
@router.post("/commands")
async def send_command(body: Command) -> dict[str, Any]:
    dev = _device(body.device_id)
    try:
        return await cloud.send_command(body.device_id, dev.kind, body.type, body.params, body.expiry_s)
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from None


@router.get("/commands")
async def list_commands(device_id: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
    items = [c for c in cloud.commands.values() if device_id is None or c["device_id"] == device_id]
    return items[-limit:][::-1]
