"""元信息、云端视图、事件、安全实验。"""
from __future__ import annotations

import asyncio
import os
import ssl
import time
from typing import Any, Literal

import aiomqtt
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from .. import state, topics
from ..config import settings
from ..live import hub
from ..simulator import can
from ..simulator.geo import ROUTES
from ..state import chaos, cloud, emqx, fleet

router = APIRouter(prefix="/api", tags=["通用"])


@router.get("/health")
async def health() -> dict[str, Any]:
    return {"ok": True, "cloud_connected": cloud.connected, "devices": len(fleet.devices),
            "provisioned": bool(state.provision_report), "ws_clients": hub.clients}


@router.get("/meta")
async def meta(request: Request) -> dict[str, Any]:
    """前端启动时取一次：浏览器直连 EMQX / 代理要用的地址与实验账号。"""
    host = request.url.hostname or "localhost"
    return {
        "tenant": settings.tenant,
        "urls": {
            "mqtt_ws": f"ws://{host}:{settings.port_mqtt_ws}/mqtt",
            "chaos_ws": f"ws://{host}:{settings.port_chaos_ws}/mqtt",
            "mqtt_tcp": f"mqtt://{host}:{settings.port_mqtt_tcp}",
            "mqtt_tls": f"mqtts://{host}:{settings.port_mqtt_tls}",
            "chaos_tcp": f"mqtt://{host}:{settings.port_chaos_tcp}",
            "emqx_dashboard": f"http://{host}:{settings.port_emqx_dashboard}",
            "flink_ui": f"http://{host}:{settings.port_flink_ui}",
        },
        "credentials": {
            "lab": {"username": settings.mqtt_lab_user, "password": settings.mqtt_lab_password,
                    "note": "超级用户，可订阅发布任意主题"},
            "guest": {"username": settings.mqtt_guest_user, "password": settings.mqtt_guest_password,
                      "note": "普通用户，只允许 lab/guest/#"},
        },
        "topic_catalog": topics.CATALOG,
        "dbc": can.DBC,
        "dtc_catalog": can.DTC_CATALOG,
        "routes": {name: [list(p) for p in pts] for name, pts in ROUTES.items()},
        "command_types": {
            "veh": [{"type": "door_lock", "label": "锁车"}, {"type": "door_unlock", "label": "解锁"},
                    {"type": "ac_on", "label": "开空调"}, {"type": "ac_off", "label": "关空调"},
                    {"type": "find_car", "label": "寻车"}, {"type": "ota_start", "label": "OTA 升级"}],
            "pile": [{"type": "pile_lock", "label": "锁枪停充"}, {"type": "pile_unlock", "label": "解锁"}],
            "sensor": [],
        },
        "provision": state.provision_report,
    }


@router.get("/cloud/shadows")
async def shadows() -> list[dict[str, Any]]:
    return cloud.shadow_list()


@router.get("/cloud/devices/{device_id}/can")
async def can_frames(device_id: str) -> dict[str, Any]:
    data = cloud.can_frames.get(device_id)
    if data is None:
        raise HTTPException(404, "还没有收到该设备的 CAN 帧")
    return data


@router.get("/events/recent")
async def events(type: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    return hub.recent_events(type, limit)


# ---------- 安全 ----------
@router.post("/ingest/security")
async def ingest_security(request: Request) -> dict[str, bool]:
    """EMQX 规则引擎的 Webhook 落点：认证失败、越权访问。"""
    body = await request.json()
    event = {"type": "security", "event": body.get("event"), "clientid": body.get("clientid"),
             "username": body.get("username"), "peername": body.get("peername"), "topic": body.get("topic"),
             "action": body.get("action"), "result": body.get("result"), "reason_code": body.get("reason_code"),
             "ts": body.get("timestamp") or int(time.time() * 1000)}
    state.security_events.append(event)
    del state.security_events[:-300]
    hub.publish(event)
    return {"ok": True}


@router.get("/security/events")
async def security_events(limit: int = 50) -> list[dict[str, Any]]:
    return state.security_events[-limit:][::-1]


class TlsCheck(BaseModel):
    mode: Literal["one_way", "mutual", "untrusted_ca", "rogue_client_cert"] = "one_way"


@router.post("/security/tls-check")
async def tls_check(body: TlsCheck) -> dict[str, Any]:
    """由后端真实发起一次到 EMQX 8883 端口的 TLS 连接，返回握手结果。"""
    d = settings.certs_dir
    ca = os.path.join(d, "ca.crt")
    if not os.path.exists(ca):
        raise HTTPException(503, "未找到实验证书，请先运行 scripts/gen-runtime.sh")
    if body.mode == "untrusted_ca":
        ctx = ssl.create_default_context()  # 只信任系统 CA，不认识实验用的自签 CA
    else:
        ctx = ssl.create_default_context(cafile=ca)
    client_cn = None
    if body.mode == "mutual":
        ctx.load_cert_chain(os.path.join(d, "client.crt"), os.path.join(d, "client.key"))
        client_cn = "LSVLAB00000000001"
    elif body.mode == "rogue_client_cert":
        ctx.load_cert_chain(os.path.join(d, "rogue.crt"), os.path.join(d, "rogue.key"))
        client_cn = "rogue-device（不是实验 CA 签发的）"
    started = time.time()
    result: dict[str, Any] = {"mode": body.mode, "target": f"{settings.emqx_host}:{settings.emqx_tls_port}",
                              "client_cert_cn": client_cn}
    try:
        async with aiomqtt.Client(
            hostname=settings.emqx_host, port=settings.emqx_tls_port, tls_context=ctx,
            identifier=f"tls-check-{body.mode}", username=settings.mqtt_lab_user,
            password=settings.mqtt_lab_password, protocol=aiomqtt.ProtocolVersion.V5, timeout=6,
        ) as client:
            sock = client._client.socket()
            cert = sock.getpeercert() or {}
            await client.publish("lab/tls/ping", "ok", qos=1)
            await asyncio.sleep(0.2)
            result.update({
                "ok": True, "tls_version": sock.version(), "cipher": sock.cipher()[0],
                "server_subject": dict(x[0] for x in cert.get("subject", ())),
                "server_issuer": dict(x[0] for x in cert.get("issuer", ())),
                "server_san": [v for _, v in cert.get("subjectAltName", ())],
                "server_not_after": cert.get("notAfter"),
                "mqtt": "CONNACK 成功，QoS 1 发布得到 PUBACK",
            })
    except (aiomqtt.MqttError, ssl.SSLError, OSError) as exc:
        result.update({"ok": False, "error": str(exc)})
        if body.mode == "rogue_client_cert":
            result["explain"] = ("EMQX 校验客户端证书失败后关闭了连接。TLS 1.3 下客户端证书在握手末尾才被校验，"
                                 "所以客户端这边表现为连接被重置或等待 CONNACK 超时。")
        elif body.mode == "untrusted_ca":
            result["explain"] = "客户端不信任签发服务端证书的 CA，握手在校验服务端证书这一步就失败了。"
    result["elapsed_ms"] = int((time.time() - started) * 1000)
    return result


@router.get("/chaos/keys")
async def chaos_keys() -> dict[str, Any]:
    return {"links": [l["key"] for l in chaos.snapshot()["links"]]}


@router.get("/emqx-ready")
async def emqx_ready() -> dict[str, Any]:
    status = await emqx.request("GET", "/status")
    return {"status": status}
