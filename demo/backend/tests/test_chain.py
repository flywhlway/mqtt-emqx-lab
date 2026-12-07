"""真实消息链路与异常场景的集成测试。

每个用例都驱动真实的组件：模拟车辆（真实 MQTT 客户端）→ 故障注入代理 → EMQX → 规则引擎 → Kafka → Flink → ClickHouse。
"""
import time

import pytest


def test_stack_is_provisioned(lab):
    meta = lab.get("/meta")
    assert set(meta["provision"]["rules"]) >= {"iov_telemetry_to_kafka", "iov_alert_battery_overheat", "iov_dtc_to_kafka"}
    stats = lab.get("/pipeline/stats")
    for part in ("emqx", "kafka", "flink", "clickhouse"):
        assert "error" not in stats[part], (part, stats[part])
    assert [j["state"] for j in stats["flink"]["jobs"]] == ["RUNNING"]
    # 后端刚重启时 Webhook 连接器要等一次健康检查（15 秒）才恢复为 connected
    lab.wait(lambda: {c["name"]: c["status"] for c in lab.get("/emqx/integrations")["connectors"]}
             == {"iov_kafka": "connected", "backend_webhook": "connected"}, 40, interval=2, what="两个连接器就绪")


def test_telemetry_reaches_clickhouse_and_trace(lab, vehicle):
    """遥测：车端 → EMQX → 规则引擎 → Kafka → ClickHouse，并能逐跳追踪。"""
    rows = lab.wait(lambda: lab.get("/pipeline/telemetry", device_id=vehicle, minutes=5), 25, what="遥测落库")
    assert rows[0]["qos"] == 1 and rows[0]["speed"] >= 0
    sh = lab.shadow(vehicle)
    assert sh["online"] is True and sh["recv"]["unique"] > 0

    recent = lab.get("/trace/recent", device_id=vehicle, limit=30)
    oldest = recent[-1]["trace_id"]
    trace = lab.wait(lambda: (t := lab.get(f"/trace/{oldest}"))["in_clickhouse"] and t, 20, what="追踪到落库")
    stages = [h["stage"] for h in trace["hops"]]
    for s in ("device", "publish", "emqx", "puback", "subscriber", "kafka", "clickhouse"):
        assert s in stages, stages
    assert trace["hops"] == sorted(trace["hops"], key=lambda h: h["ts"])
    kafka = next(h for h in trace["hops"] if h["stage"] == "kafka")
    assert kafka["detail"]["topic"] == "iov.telemetry.raw" and kafka["detail"]["offset"] >= 0


def test_rule_engine_alert_and_dtc(lab, vehicle):
    """规则引擎即时告警（电池过热）与故障码事件。"""
    lab.post(f"/sim/devices/{vehicle}/faults", {"fault": "overheat", "duration_s": 30})
    dtc = lab.post(f"/sim/devices/{vehicle}/faults", {"fault": "dtc", "dtc": "P0A80"})["dtc"]
    assert dtc["dtc"] == "P0A80" and "freeze_frame" in dtc

    def alert():
        return [a for a in lab.get("/pipeline/alerts", limit=200, source="emqx-rule") if a["device_id"] == vehicle]
    alerts = lab.wait(alert, 40, what="过热告警落库")
    assert alerts[0]["rule"] == "battery_overheat" and alerts[0]["value"] >= 55 and alerts[0]["threshold"] == 55

    rows = lab.wait(lambda: [d for d in lab.get("/pipeline/dtc", limit=50) if d["device_id"] == vehicle], 20, what="故障码落库")
    assert rows[0]["dtc"] == "P0A80" and rows[0]["ecu"] == "BMS"


def test_abrupt_disconnect_triggers_will_and_resumes_session(lab, vehicle):
    """掐线：Broker 发布遗嘱（云端看到 offline/lost），车辆重连后会话仍在。"""
    before = lab.device(vehicle)["counters"]["connects"]
    assert lab.post(f"/sim/devices/{vehicle}/faults", {"fault": "cut"})["links_cut"] == 1
    lab.wait(lambda: any(e["device_id"] == vehicle and e["online"] is False and e["reason"] == "lost"
                         for e in lab.get("/events/recent", type="status", limit=50)), 10, what="遗嘱消息")
    dev = lab.wait(lambda: (d := lab.device(vehicle))["state"] == "online" and d["counters"]["connects"] > before and d,
                   20, what="重连")
    assert dev["session_present"] is True
    events = lab.wait(lambda: [e for e in lab.get("/pipeline/conn-events", clientid=vehicle, limit=10)
                               if e["event"] == "disconnected"], 20, what="下线事件落库")
    assert events[0]["reason"] == "tcp_closed"


def test_tunnel_buffer_backoff_and_replay(lab, vehicle):
    """隧道（双向黑洞 12 秒）：车端缓存 → 退避重连 → 补传；数仓按业务键无重复、序号无缺口。"""
    time.sleep(3)
    lab.post(f"/sim/devices/{vehicle}/faults", {"fault": "tunnel", "duration_s": 12})
    dev = lab.wait(lambda: (d := lab.device(vehicle))["buffer_len"] > 0 and d["state"] != "online" and d, 15, what="进入缓存")
    assert dev["counters"]["ack_timeouts"] >= 2
    lab.wait(lambda: lab.device(vehicle)["attempt"] >= 1, 12, what="退避重试")
    dev = lab.wait(lambda: (d := lab.device(vehicle))["state"] == "online" and d["buffer_len"] == 0
                   and d["counters"]["replayed"] > 0 and d, 60, what="恢复并补传完")
    assert dev["session_present"] is True

    def settled():
        q = [r for r in lab.get("/pipeline/quality", minutes=10) if r["device_id"] == vehicle]
        d = lab.device(vehicle)
        return q and q[0]["replay_rows"] >= d["counters"]["replayed"] and q[0]
    q = lab.wait(settled, 25, what="补传数据落库")
    assert q["missing"] == 0, f"序号有缺口：{q}"
    assert q["late_over_5s"] > 0


def test_command_request_response_and_expiry(lab, vehicle):
    """下行指令：在线时请求/响应成功；离线超过消息过期间隔的指令被丢弃。"""
    cmd = lab.post("/commands", {"device_id": vehicle, "type": "find_car"})
    done = lab.wait(lambda: next((c for c in lab.get("/commands", device_id=vehicle) if c["cmd_id"] == cmd["cmd_id"]
                                  and c["state"] != "sent"), None), 10, what="指令应答")
    assert done["state"] == "ok" and done["reply"]["result"] == "ok" and done["latency_ms"] < 5000

    lab.post(f"/sim/devices/{vehicle}/faults", {"fault": "tunnel", "duration_s": 14})
    time.sleep(1)
    short = lab.post("/commands", {"device_id": vehicle, "type": "find_car", "expiry_s": 3})
    long = lab.post("/commands", {"device_id": vehicle, "type": "ac_on", "expiry_s": 120})

    def state(cid):
        return next(c for c in lab.get("/commands", device_id=vehicle) if c["cmd_id"] == cid)["state"]
    lab.wait(lambda: state(long["cmd_id"]) == "ok", 70, what="长过期指令在恢复后送达")
    lab.wait(lambda: state(short["cmd_id"]) == "expired", 15, what="短过期指令过期")


def test_security_audit_and_tls(lab):
    """认证失败经规则引擎 Webhook 进入安全审计；四种 TLS 握手得到预期结果。"""
    import asyncio

    import aiomqtt

    async def bad_login():
        try:
            async with aiomqtt.Client("localhost", 28100, identifier="pytest-bad-login", username="lab",
                                      password="wrong-password", timeout=5):
                return "connected"
        except aiomqtt.MqttError as exc:
            return str(exc)
    result = asyncio.run(bad_login())
    assert result != "connected"
    lab.wait(lambda: any(e["clientid"] == "pytest-bad-login" for e in lab.get("/security/events", limit=50)), 10,
             what="认证失败的审计事件")

    ok = {m: lab.post("/security/tls-check", {"mode": m}) for m in ("one_way", "mutual", "untrusted_ca", "rogue_client_cert")}
    assert ok["one_way"]["ok"] and ok["one_way"]["tls_version"] in ("TLSv1.3", "TLSv1.2")
    assert ok["mutual"]["ok"] and "emqx" in ok["mutual"]["server_san"]
    assert not ok["untrusted_ca"]["ok"] and "CERTIFICATE_VERIFY_FAILED" in ok["untrusted_ca"]["error"]
    assert not ok["rogue_client_cert"]["ok"]


@pytest.mark.slow
def test_flink_window_alert(lab, vehicle):
    """持续超速：Flink 10 秒窗口的平均车速超过 120 km/h 时产生窗口告警。"""
    started = int(time.time() * 1000)
    lab.post(f"/sim/devices/{vehicle}/faults", {"fault": "overspeed", "duration_s": 70})

    def alert():
        return [a for a in lab.get("/pipeline/alerts", limit=200, source="flink")
                if a["device_id"] == vehicle and a["alert_ts"] >= started]
    alerts = lab.wait(alert, 90, interval=2, what="Flink 窗口告警")
    assert alerts[0]["rule"] == "sustained_overspeed" and alerts[0]["value"] > 120
    agg = lab.get("/pipeline/agg", device_id=vehicle, minutes=5)
    assert agg and max(a["avg_speed"] for a in agg) > 120
    assert len(agg) <= 31 and {a["device_id"] for a in agg} == {vehicle}, "时间与设备过滤都要生效"
