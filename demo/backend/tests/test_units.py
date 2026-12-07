"""不依赖运行环境的单元测试：报文解析、主题规范、CAN 编解码、序号统计。"""
from app import topics
from app.chaos import ChaosProxy, parse_connect_client_id
from app.cloud import SeqTracker
from app.simulator import can


def _connect_packet(client_id: str, level: int) -> bytes:
    cid = client_id.encode()
    body = b"\x00\x04MQTT" + bytes([level, 0x02]) + b"\x00\x3c"
    if level >= 5:
        body += b"\x05\x11\x00\x00\x0e\x10"  # 属性：会话过期间隔 3600 秒
    body += len(cid).to_bytes(2, "big") + cid
    return bytes([0x10, len(body)]) + body


def test_parse_connect_v5_and_v4():
    assert parse_connect_client_id(_connect_packet("LSVLAB00000000001", 5)) == "LSVLAB00000000001"
    assert parse_connect_client_id(_connect_packet("veh-1", 4)) == "veh-1"


def test_parse_connect_incomplete_and_non_connect():
    pkt = _connect_packet("LSVLAB00000000001", 5)
    assert parse_connect_client_id(pkt[:8]) is None      # 数据还没收全，继续等
    assert parse_connect_client_id(b"\x30\x02\x00\x00") == ""  # 不是 CONNECT


def test_topic_parse_and_build():
    t = topics.up("demo", "veh", "LSV1", "telemetry")
    assert t == "iov/v1/demo/veh/LSV1/up/telemetry"
    assert topics.parse(t) == {"tenant": "demo", "kind": "veh", "device_id": "LSV1", "direction": "up",
                               "channel": "telemetry"}
    assert topics.parse("other/topic") is None


def test_can_roundtrip():
    values = {"speed": 88.5, "odometer": 12345.6, "soc": 64.5, "battery_temp": 31, "pack_voltage": 371.6,
              "motor_rpm": 8142, "motor_torque": 132.7}
    frames = can.encode_frames(values, 0)
    decoded = {}
    for f in frames:
        assert len(f["d"]) == 16  # 经典 CAN：8 字节
        decoded.update(can.decode_frame(int(f["id"], 16), f["d"]))
    for k, v in values.items():
        assert abs(decoded[k] - v) < 0.11, (k, decoded[k], v)


def test_dtc_catalog_format():
    """故障码格式：字母 P/C/B/U + 第一位 0～3 + 三位十六进制字符。"""
    import re
    for item in can.DTC_CATALOG:
        assert re.fullmatch(r"[PCBU][0-3][0-9A-F]{3}", item["dtc"]), item


def test_seq_tracker_counts_duplicates_and_gaps():
    tr = SeqTracker()
    for s in (1, 2, 3, 3, 6, 5):
        tr.add(s, replay=(s == 5))
    assert (tr.unique, tr.duplicates, tr.missing, tr.replayed, tr.max) == (5, 1, 1, 1, 6)


def test_chaos_policy_expiry_and_clear():
    proxy = ChaosProxy("emqx", 1883, 8083)
    proxy.set_policy("veh-1", drop_s2c=True, duration_s=0.01)
    import time
    time.sleep(0.03)
    assert proxy.policy_for("veh-1") is None          # 到期自动恢复
    proxy.set_policy("veh-2", delay_ms=500)
    assert proxy.policy_for("veh-2").delay_ms == 500
    assert proxy.clear_policy("veh-2") is True
    assert proxy.policy_for("veh-2") is None
