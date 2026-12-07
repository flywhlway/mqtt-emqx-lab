"""EMQX 管理：客户端、订阅、路由、保留消息、规则引擎、数据集成。全部转调 EMQX REST API v5。"""
from __future__ import annotations

import re
import time
from typing import Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from ..emqx_api import EmqxApiError
from ..state import emqx

router = APIRouter(prefix="/api/emqx", tags=["EMQX"])

METRIC_KEYS = [
    "messages.received", "messages.sent", "messages.publish", "messages.delivered", "messages.acked",
    "messages.dropped", "messages.dropped.no_subscribers", "messages.dropped.await_pubrel_timeout",
    "messages.qos0.received", "messages.qos1.received", "messages.qos2.received",
    "messages.qos0.sent", "messages.qos1.sent", "messages.qos2.sent", "messages.retained",
    "messages.delayed", "messages.forward",
    "packets.connect.received", "packets.connack.sent", "packets.connack.error",
    "packets.connack.auth_error", "packets.publish.received", "packets.publish.sent",
    "packets.publish.auth_error", "packets.publish.dropped", "packets.puback.received", "packets.puback.sent",
    "packets.pubrec.received", "packets.pubrel.received", "packets.pubcomp.received",
    "packets.subscribe.received", "packets.subscribe.auth_error", "packets.pingreq.received",
    "packets.disconnect.received",
    "client.connected", "client.disconnected", "client.authenticate", "client.auth.anonymous",
    "session.created", "session.resumed", "session.takenover", "session.discarded", "session.terminated",
    "authorization.allow", "authorization.deny", "authorization.cache_hit", "authorization.cache_miss",
    "delivery.dropped", "delivery.dropped.queue_full", "delivery.dropped.expired",
    "bytes.received", "bytes.sent",
]


def _wrap(exc: EmqxApiError) -> HTTPException:
    return HTTPException(exc.status if 400 <= exc.status < 600 else 502, {"emqx": exc.body})


@router.get("/overview")
async def overview() -> dict[str, Any]:
    nodes = await emqx.get("/nodes")
    stats = await emqx.get("/stats", aggregate="true")
    metrics = await emqx.get("/metrics", aggregate="true")
    current = await emqx.get("/monitor_current")
    listeners = await emqx.get("/listeners")
    lic = await emqx.request("GET", "/license", ok=(404,))
    node = nodes[0] if nodes else {}
    return {
        "node": {k: node.get(k) for k in ("node", "version", "edition", "uptime", "otp_release", "role",
                                          "process_used", "process_available", "memory_used", "memory_total",
                                          "connections", "live_connections", "load1", "node_status")},
        "stats": stats,
        "metrics": {k: metrics.get(k, 0) for k in METRIC_KEYS},
        "current": current,
        "listeners": [{"id": l["id"], "type": l["type"], "bind": l["bind"], "enable": l.get("enable"),
                       "connections": (l.get("status") or {}).get("current_connections"),
                       "max_connections": (l.get("status") or {}).get("max_connections")} for l in listeners],
        "license": lic if isinstance(lic, dict) else None,
    }


@router.get("/clients")
async def clients(like: str | None = None, conn_state: str | None = None, limit: int = 100) -> Any:
    return await emqx.get("/clients", like_clientid=like, conn_state=conn_state, limit=limit)


@router.get("/clients/{clientid}")
async def client_detail(clientid: str) -> Any:
    cid = quote(clientid, safe="")
    try:
        info = await emqx.get(f"/clients/{cid}")
        subs = await emqx.get(f"/clients/{cid}/subscriptions")
    except EmqxApiError as exc:
        raise _wrap(exc) from None
    return {"client": info, "subscriptions": subs}


@router.delete("/clients/{clientid}")
async def kick(clientid: str) -> dict[str, Any]:
    await emqx.kick(clientid)
    return {"kicked": clientid}


@router.get("/subscriptions")
async def subscriptions(clientid: str | None = None, match_topic: str | None = None, limit: int = 200) -> Any:
    return await emqx.get("/subscriptions", clientid=clientid, match_topic=match_topic, limit=limit)


@router.get("/topics")
async def routes(limit: int = 500) -> Any:
    return await emqx.get("/topics", limit=limit)


@router.get("/retained")
async def retained(limit: int = 200) -> Any:
    return await emqx.get("/mqtt/retainer/messages", limit=limit)


@router.get("/retained/{topic:path}")
async def retained_detail(topic: str) -> Any:
    try:
        return await emqx.get(f"/mqtt/retainer/message/{quote(topic, safe='')}")
    except EmqxApiError as exc:
        raise _wrap(exc) from None


@router.delete("/retained/{topic:path}")
async def retained_delete(topic: str) -> dict[str, Any]:
    await emqx.delete(f"/mqtt/retainer/message/{quote(topic, safe='')}", ok=(404,))
    return {"deleted": topic}


class PublishBody(BaseModel):
    topic: str
    payload: str = ""
    qos: Literal[0, 1, 2] = 0
    retain: bool = False


@router.post("/publish")
async def http_publish(body: PublishBody) -> Any:
    """通过 EMQX 的 HTTP 发布接口投递消息（业务后端不想维护 MQTT 长连接时的常见做法）。"""
    try:
        return await emqx.post("/publish", body.model_dump(), ok=(202,))
    except EmqxApiError as exc:
        raise _wrap(exc) from None


# ---------- 规则引擎 ----------
@router.get("/rules")
async def rules() -> list[dict[str, Any]]:
    out = []
    for r in (await emqx.get("/rules", limit=200))["data"]:
        m = (await emqx.get(f"/rules/{r['id']}/metrics"))["metrics"]
        out.append({"id": r["id"], "sql": r["sql"], "enable": r["enable"], "description": r.get("description", ""),
                    "actions": r.get("actions", []), "from": r.get("from", []), "created_at": r.get("created_at"),
                    "builtin": r["id"].startswith("iov_"), "metrics": m})
    out.sort(key=lambda r: (not r["builtin"], r["id"]))
    return out


class RuleCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=40)
    sql: str = Field(..., min_length=10, max_length=2000)
    description: str = ""
    republish_topic: str = Field(..., min_length=1, max_length=200)
    republish_qos: Literal[0, 1, 2] = 0
    republish_retain: bool = False
    payload_template: str = "${.}"


@router.post("/rules")
async def create_rule(body: RuleCreate) -> Any:
    """界面上只开放「重发布」动作的自建规则，ID 统一加 user_ 前缀，不会碰到内置规则。"""
    slug = re.sub(r"[^a-zA-Z0-9_]", "_", body.name)[:30] or "rule"
    rid = f"user_{slug}_{int(time.time()) % 100000}"
    payload = {
        "id": rid, "sql": body.sql, "description": body.description or body.name, "enable": True,
        "actions": [{"function": "republish", "args": {
            "topic": body.republish_topic, "qos": body.republish_qos, "retain": body.republish_retain,
            "payload": body.payload_template}}],
    }
    try:
        return await emqx.post("/rules", payload)
    except EmqxApiError as exc:
        raise _wrap(exc) from None


class EnableBody(BaseModel):
    enable: bool


@router.put("/rules/{rule_id}/enable")
async def enable_rule(rule_id: str, body: EnableBody) -> Any:
    try:
        return await emqx.put(f"/rules/{quote(rule_id, safe='')}", {"enable": body.enable})
    except EmqxApiError as exc:
        raise _wrap(exc) from None


@router.post("/rules/{rule_id}/reset-metrics")
async def reset_rule_metrics(rule_id: str) -> dict[str, Any]:
    await emqx.put(f"/rules/{quote(rule_id, safe='')}/metrics/reset")
    return {"reset": rule_id}


@router.delete("/rules/{rule_id}")
async def delete_rule(rule_id: str) -> dict[str, Any]:
    if not rule_id.startswith("user_"):
        raise HTTPException(403, "内置规则不允许删除，可以停用")
    await emqx.delete(f"/rules/{quote(rule_id, safe='')}", ok=(404,))
    return {"deleted": rule_id}


class RuleTest(BaseModel):
    sql: str
    topic: str = "iov/v1/demo/veh/LSVLAB00000000001/up/telemetry"
    payload: str = '{"speed": 88, "soc": 50, "battery_temp": 58}'
    qos: Literal[0, 1, 2] = 1
    clientid: str = "LSVLAB00000000001"
    username: str = "LSVLAB00000000001"


@router.post("/rule-test")
async def rule_test(body: RuleTest) -> dict[str, Any]:
    """用一条假想的消息试跑规则 SQL：命中则返回 SELECT 的输出，未命中返回 matched=false。"""
    ctx = {"event_type": "message_publish", "topic": body.topic, "payload": body.payload, "qos": body.qos,
           "clientid": body.clientid, "username": body.username}
    try:
        out = await emqx.post("/rule_test", {"sql": body.sql, "context": ctx})
        return {"matched": True, "output": out}
    except EmqxApiError as exc:
        if exc.status == 412:
            return {"matched": False, "output": None, "reason": "SQL 条件未命中这条消息"}
        return {"matched": False, "output": None, "error": exc.body}


@router.get("/integrations")
async def integrations() -> dict[str, Any]:
    connectors = await emqx.get("/connectors")
    actions = await emqx.get("/actions")
    out_actions = []
    for a in actions:
        m = await emqx.request("GET", f"/actions/{a['type']}:{a['name']}/metrics", ok=(404,))
        out_actions.append({"type": a["type"], "name": a["name"], "connector": a.get("connector"),
                            "status": a.get("status"), "description": a.get("description", ""),
                            "parameters": a.get("parameters", {}),
                            "metrics": (m or {}).get("metrics", {}) if isinstance(m, dict) else {}})
    return {
        "connectors": [{"type": c["type"], "name": c["name"], "status": c.get("status"),
                        "description": c.get("description", ""),
                        "target": c.get("bootstrap_hosts") or c.get("url") or c.get("server", "")}
                       for c in connectors],
        "actions": out_actions,
    }


@router.get("/raw/{path:path}")
async def raw(path: str, request: Request) -> Any:
    """只读透传：前端需要的其他 EMQX GET 接口都可以从这里取。"""
    try:
        return await emqx.request("GET", "/" + path, params=dict(request.query_params))
    except EmqxApiError as exc:
        raise _wrap(exc) from None
