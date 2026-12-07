"""启动时把 EMQX 的数据集成与规则幂等地装配好。

对象关系：Connector（连接器，管连接）→ Action（动作，管往哪写、怎么写）→ Rule（规则，SQL 选数据并触发动作）。
这里创建的对象 ID 都以 iov_ 开头；用户在界面上自建的规则以 user_ 开头，互不干扰。
"""
from __future__ import annotations

import logging
from typing import Any

from .config import settings
from .emqx_api import EmqxApi, EmqxApiError

log = logging.getLogger("provision")

KAFKA_CONNECTOR = "iov_kafka"
HTTP_CONNECTOR = "backend_webhook"

# 从主题里取出租户、设备类型、设备 ID：iov/v1/{tenant}/{kind}/{id}/up/...
TOPIC_FIELDS = (
    "nth(3, split(topic, '/')) as tenant, "
    "nth(4, split(topic, '/')) as kind, "
    "nth(5, split(topic, '/')) as device_id"
)

RULES: list[dict[str, Any]] = [
    {
        "id": "iov_telemetry_to_kafka",
        "description": "车辆遥测打平后写入 Kafka：iov.telemetry.raw（按设备 ID 分区，保证单车有序）",
        "sql": (
            f"SELECT {TOPIC_FIELDS}, "
            "payload.ts as device_ts, payload.seq as seq, payload.trace_id as trace_id, payload.replay as replay, "
            "payload.speed as speed, payload.soc as soc, payload.battery_temp as battery_temp, "
            "payload.motor_rpm as motor_rpm, payload.lat as lat, payload.lon as lon, payload.odometer as odometer, "
            "qos, publish_received_at as broker_ts, id as emqx_msg_id, topic "
            'FROM "iov/v1/+/veh/+/up/telemetry"'
        ),
        "actions": ["kafka_producer:iov_telemetry_raw"],
    },
    {
        "id": "iov_alert_battery_overheat",
        "description": "即时阈值告警：电池温度 ≥ 55℃。写 Kafka 并重发布到告警主题",
        "sql": (
            f"SELECT {TOPIC_FIELDS}, id as msg_id, payload.ts as device_ts, payload.battery_temp as value "
            'FROM "iov/v1/+/veh/+/up/telemetry" WHERE payload.battery_temp >= 55'
        ),
        "actions": [
            "kafka_producer:iov_alert_overheat",
            {
                "function": "republish",
                "args": {
                    "topic": "iov/v1/${tenant}/veh/${device_id}/alert",
                    "qos": 1,
                    "retain": False,
                    "payload": (
                        '{"rule":"battery_overheat","severity":"critical","device_id":"${device_id}",'
                        '"ts":${device_ts},"value":${value},"threshold":55}'
                    ),
                },
            },
        ],
    },
    {
        "id": "iov_alert_low_soc",
        "description": "即时阈值告警：电量 SOC ≤ 10%",
        "sql": (
            f"SELECT {TOPIC_FIELDS}, id as msg_id, payload.ts as device_ts, payload.soc as value "
            'FROM "iov/v1/+/veh/+/up/telemetry" WHERE payload.soc <= 10'
        ),
        "actions": ["kafka_producer:iov_alert_low_soc"],
    },
    {
        "id": "iov_dtc_to_kafka",
        "description": "故障码事件写入 Kafka：iov.events.dtc",
        "sql": (
            f"SELECT {TOPIC_FIELDS}, payload.ts as device_ts, payload.seq as seq, payload.trace_id as trace_id, "
            "payload.dtc as dtc, payload.ecu as ecu, payload.status as status, "
            "payload.description as description, json_encode(payload.freeze_frame) as freeze_frame, "
            "publish_received_at as broker_ts "
            'FROM "iov/v1/+/veh/+/up/dtc"'
        ),
        "actions": ["kafka_producer:iov_dtc_events"],
    },
    {
        "id": "iov_conn_connected",
        "description": "客户端上线事件写入 Kafka：iov.conn.events",
        "sql": (
            "SELECT 'connected' as event, clientid, username, peername, proto_ver, keepalive, clean_start, "
            "'' as reason, timestamp as event_ts "
            'FROM "$events/client/connected"'
        ),
        "actions": ["kafka_producer:iov_conn_events"],
    },
    {
        "id": "iov_conn_disconnected",
        "description": "客户端下线事件写入 Kafka：iov.conn.events（reason 区分正常断开、心跳超时、被踢等）",
        "sql": (
            "SELECT 'disconnected' as event, clientid, username, peername, proto_ver, 0 as keepalive, "
            "false as clean_start, reason, timestamp as event_ts "
            'FROM "$events/client/disconnected"'
        ),
        "actions": ["kafka_producer:iov_conn_events"],
    },
    {
        "id": "iov_security_authz_deny",
        "description": "安全审计：越权的发布/订阅通过 Webhook 推给后端",
        "sql": (
            "SELECT event, clientid, username, peername, topic, action, authz_source, result, timestamp "
            "FROM \"$events/auth/check_authz_complete\" WHERE result = 'deny'"
        ),
        "actions": ["http:backend_security_audit"],
    },
    {
        "id": "iov_security_authn_fail",
        "description": "安全审计：认证失败通过 Webhook 推给后端",
        "sql": (
            "SELECT event, clientid, username, peername, reason_code, timestamp "
            "FROM \"$events/auth/check_authn_complete\" WHERE reason_code != 'success'"
        ),
        "actions": ["http:backend_security_audit"],
    },
]


def _alert_value(rule: str, severity: str, message: str, threshold: float) -> str:
    return (
        '{"alert_id":"emqx-${msg_id}","source":"emqx-rule","rule":"' + rule + '","severity":"' + severity + '",'
        '"tenant":"${tenant}","device_id":"${device_id}","alert_ts":${device_ts},'
        '"message":"' + message + '","value":${value},"threshold":' + str(threshold) + "}"
    )


def _kafka_action(name: str, topic: str, key: str, value: str, desc: str) -> dict[str, Any]:
    return {
        "type": "kafka_producer",
        "name": name,
        "connector": KAFKA_CONNECTOR,
        "description": desc,
        "parameters": {
            "topic": topic,
            "message": {"key": key, "value": value, "timestamp": "${.timestamp}"},
            "partition_strategy": "key_dispatch",
            "required_acks": "all_isr",
            "compression": "no_compression",
            "buffer": {"mode": "memory", "per_partition_limit": "64MB"},
        },
        "resource_opts": {"health_check_interval": "15s"},
    }


ACTIONS: list[dict[str, Any]] = [
    _kafka_action("iov_telemetry_raw", "iov.telemetry.raw", "${device_id}", "${.}", "车辆遥测明细"),
    _kafka_action("iov_dtc_events", "iov.events.dtc", "${device_id}", "${.}", "故障码事件"),
    _kafka_action("iov_conn_events", "iov.conn.events", "${clientid}", "${.}", "连接上下线事件"),
    _kafka_action(
        "iov_alert_overheat", "iov.alerts", "${device_id}",
        _alert_value("battery_overheat", "critical", "电池温度 ${value}℃，超过阈值 55℃", 55), "电池过温告警",
    ),
    _kafka_action(
        "iov_alert_low_soc", "iov.alerts", "${device_id}",
        _alert_value("low_soc", "warning", "电量 ${value}%，低于阈值 10%", 10), "低电量告警",
    ),
    {
        "type": "http",
        "name": "backend_security_audit",
        "connector": HTTP_CONNECTOR,
        "description": "安全事件 Webhook",
        "parameters": {
            "path": "/api/ingest/security",
            "method": "post",
            "headers": {"content-type": "application/json"},
            "body": "${.}",
        },
        "resource_opts": {"health_check_interval": "15s"},
    },
]

CONNECTORS: list[dict[str, Any]] = [
    {
        "type": "kafka_producer",
        "name": KAFKA_CONNECTOR,
        "description": "实验平台的 Kafka 集群",
        "bootstrap_hosts": settings.kafka_bootstrap,
        "authentication": "none",
        "metadata_request_timeout": "5s",
        "min_metadata_refresh_interval": "3s",
        "socket_opts": {"nodelay": True},
        "resource_opts": {"health_check_interval": "15s", "start_timeout": "5s"},
    },
    {
        "type": "http",
        "name": HTTP_CONNECTOR,
        "description": "实验平台后端",
        "url": settings.backend_internal_url,
        "connect_timeout": "5s",
        "pool_size": 4,
        "headers": {"content-type": "application/json"},
        "resource_opts": {"health_check_interval": "15s", "start_timeout": "5s"},
    },
]


async def _upsert(api: EmqxApi, collection: str, item: dict[str, Any]) -> str:
    """先查后建；已存在就 PUT 更新，保证重复启动得到同一份配置。"""
    ident = f"{item['type']}:{item['name']}"
    try:
        await api.get(f"/{collection}/{ident}")
    except EmqxApiError as exc:
        if exc.status != 404:
            raise
        await api.post(f"/{collection}", item)
        return "created"
    body = {k: v for k, v in item.items() if k not in ("type", "name")}
    await api.put(f"/{collection}/{ident}", body)
    return "updated"


OBSOLETE_RULES = ["iov_conn_events"]  # 早期版本创建过、现已拆分的规则


async def provision(api: EmqxApi) -> dict[str, Any]:
    report: dict[str, Any] = {"connectors": {}, "actions": {}, "rules": {}}
    for rid in OBSOLETE_RULES:
        await api.delete(f"/rules/{rid}", ok=(404,))
    for c in CONNECTORS:
        report["connectors"][c["name"]] = await _upsert(api, "connectors", c)
    for a in ACTIONS:
        report["actions"][a["name"]] = await _upsert(api, "actions", a)
    for r in RULES:
        body = {"sql": r["sql"], "actions": r["actions"], "description": r["description"], "enable": True}
        try:
            await api.get(f"/rules/{r['id']}")
            await api.put(f"/rules/{r['id']}", body)
            report["rules"][r["id"]] = "updated"
        except EmqxApiError as exc:
            if exc.status != 404:
                raise
            await api.post("/rules", {"id": r["id"], **body})
            report["rules"][r["id"]] = "created"
    log.info("EMQX 装配完成：%s", report)
    return report
