"""主题规范：iov/v1/{tenant}/{kind}/{device_id}/{direction}/{channel}

- kind：veh 车辆、pile 充电桩、sensor 传感器
- direction：up 设备→云，down 云→设备
- 设备只能发布自己的 up 分支、订阅自己的 down 分支（见 emqx/lab-acl.conf）
"""
from __future__ import annotations

ROOT = "iov/v1"


def base(tenant: str, kind: str, device_id: str) -> str:
    return f"{ROOT}/{tenant}/{kind}/{device_id}"


def up(tenant: str, kind: str, device_id: str, channel: str) -> str:
    return f"{base(tenant, kind, device_id)}/up/{channel}"


def down(tenant: str, kind: str, device_id: str, channel: str) -> str:
    return f"{base(tenant, kind, device_id)}/down/{channel}"


def parse(topic: str) -> dict | None:
    """把主题拆成字段；不符合规范时返回 None。"""
    parts = topic.split("/")
    if len(parts) < 7 or parts[0] != "iov" or parts[1] != "v1":
        return None
    return {
        "tenant": parts[2],
        "kind": parts[3],
        "device_id": parts[4],
        "direction": parts[5],
        "channel": "/".join(parts[6:]),
    }


CATALOG = [
    {"pattern": "iov/v1/{tenant}/{kind}/{id}/up/telemetry", "dir": "up", "qos": "0 或 1", "retain": False,
     "desc": "周期遥测：车速、SOC、电池温度、位置等"},
    {"pattern": "iov/v1/{tenant}/veh/{id}/up/can", "dir": "up", "qos": "0", "retain": False,
     "desc": "CAN 原始帧批量上报（十六进制），云端按 DBC 解码"},
    {"pattern": "iov/v1/{tenant}/veh/{id}/up/dtc", "dir": "up", "qos": "1", "retain": False,
     "desc": "故障码事件，带冻结帧"},
    {"pattern": "iov/v1/{tenant}/{kind}/{id}/up/status", "dir": "up", "qos": "1", "retain": True,
     "desc": "在线状态：上线时发布 online，遗嘱消息发布 offline"},
    {"pattern": "iov/v1/{tenant}/{kind}/{id}/up/reply", "dir": "up", "qos": "1", "retain": False,
     "desc": "指令应答，对应 MQTT 5.0 的响应主题与关联数据"},
    {"pattern": "iov/v1/{tenant}/veh/{id}/up/ota", "dir": "up", "qos": "1", "retain": False,
     "desc": "OTA 升级进度"},
    {"pattern": "iov/v1/{tenant}/{kind}/{id}/down/cmd", "dir": "down", "qos": "1", "retain": False,
     "desc": "远程控制与 OTA 指令，带消息过期时间"},
    {"pattern": "iov/v1/{tenant}/veh/{id}/alert", "dir": "cloud", "qos": "1", "retain": False,
     "desc": "规则引擎重发布的实时告警，供云端服务订阅"},
]
