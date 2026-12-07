"""极简 CAN 编解码：用一张小 DBC 表把物理量打包成 8 字节经典 CAN 帧（大端）。

真实车辆的 DBC 由整车厂定义且保密；这里的报文 ID 与信号布局是教学用的自定义定义。
"""
from __future__ import annotations

DBC = [
    {"id": 0x1A0, "name": "VehicleSpeed", "signals": [
        {"name": "speed", "start_byte": 0, "length": 2, "factor": 0.01, "offset": 0, "unit": "km/h"},
        {"name": "odometer", "start_byte": 2, "length": 4, "factor": 0.1, "offset": 0, "unit": "km"},
    ]},
    {"id": 0x2B0, "name": "BatteryStatus", "signals": [
        {"name": "soc", "start_byte": 0, "length": 1, "factor": 0.5, "offset": 0, "unit": "%"},
        {"name": "battery_temp", "start_byte": 1, "length": 1, "factor": 1, "offset": -40, "unit": "℃"},
        {"name": "pack_voltage", "start_byte": 2, "length": 2, "factor": 0.1, "offset": 0, "unit": "V"},
    ]},
    {"id": 0x3C0, "name": "MotorStatus", "signals": [
        {"name": "motor_rpm", "start_byte": 0, "length": 2, "factor": 1, "offset": 0, "unit": "rpm"},
        {"name": "motor_torque", "start_byte": 2, "length": 2, "factor": 0.1, "offset": -500, "unit": "N·m"},
    ]},
]


def encode_frame(msg: dict, values: dict[str, float]) -> str:
    data = bytearray(8)
    for sig in msg["signals"]:
        phys = values.get(sig["name"], 0.0)
        raw = int(round((phys - sig["offset"]) / sig["factor"]))
        raw = max(0, min(raw, (1 << (8 * sig["length"])) - 1))
        data[sig["start_byte"]:sig["start_byte"] + sig["length"]] = raw.to_bytes(sig["length"], "big")
    return data.hex().upper()


def encode_frames(values: dict[str, float], ts_ms: int) -> list[dict]:
    return [{"id": f"0x{m['id']:03X}", "t": ts_ms, "d": encode_frame(m, values)} for m in DBC]


def decode_frame(can_id: int, hex_data: str) -> dict[str, float]:
    msg = next((m for m in DBC if m["id"] == can_id), None)
    if msg is None:
        return {}
    data = bytes.fromhex(hex_data)
    out = {}
    for sig in msg["signals"]:
        raw = int.from_bytes(data[sig["start_byte"]:sig["start_byte"] + sig["length"]], "big")
        out[sig["name"]] = round(raw * sig["factor"] + sig["offset"], 3)
    return out


# 教学用的故障码目录：编码遵循 SAE J2012 / ISO 15031-6 的「字母 + 4 位」格式
DTC_CATALOG = [
    {"dtc": "P0A80", "ecu": "BMS", "description": "动力电池组性能劣化，建议更换"},
    {"dtc": "P0A94", "ecu": "DCDC", "description": "DC/DC 转换器性能异常"},
    {"dtc": "P0A0D", "ecu": "VCU", "description": "高压互锁回路电压过高"},
    {"dtc": "P0562", "ecu": "VCU", "description": "系统电压过低"},
    {"dtc": "U0100", "ecu": "GW", "description": "与发动机/动力控制模块失去通信"},
    {"dtc": "U0073", "ecu": "GW", "description": "控制模块通信总线关闭（Bus Off）"},
    {"dtc": "C0035", "ecu": "ESP", "description": "左前轮速传感器电路故障"},
]
