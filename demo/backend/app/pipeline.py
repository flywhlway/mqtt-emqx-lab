"""下游数据管道的观测：Kafka 位点与消费积压、Flink 作业、ClickHouse 落库、告警消费、链路追踪。"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from collections import deque
from typing import Any

import httpx
from aiokafka import AIOKafkaConsumer, TopicPartition
from aiokafka.admin import AIOKafkaAdminClient

from .config import settings
from .emqx_api import EmqxApi
from .live import Hub

log = logging.getLogger("pipeline")

TOPICS = ["iov.telemetry.raw", "iov.telemetry.agg10s", "iov.alerts", "iov.events.dtc", "iov.conn.events"]
GROUPS = {
    "flink-iov-pipeline": "Flink 作业（iov.telemetry.raw）",
    "clickhouse-telemetry": "ClickHouse 遥测明细",
    "clickhouse-agg": "ClickHouse 窗口聚合",
    "clickhouse-alerts": "ClickHouse 告警",
    "clickhouse-dtc": "ClickHouse 故障码",
    "clickhouse-conn": "ClickHouse 连接事件",
}
ALERT_SUPPRESS_S = 20  # 同一设备同一规则，20 秒内只向界面推一次


class Pipeline:
    def __init__(self, hub: Hub, api: EmqxApi) -> None:
        self.hub = hub
        self.api = api
        self.http = httpx.AsyncClient(timeout=10.0)
        self.recent_alerts: deque[dict[str, Any]] = deque(maxlen=300)
        self.latest_agg: dict[str, dict[str, Any]] = {}
        self.alerts_total = 0
        self.alerts_suppressed = 0
        self._last_alert: dict[tuple[str, str], float] = {}
        self._tasks: list[asyncio.Task] = []
        self._meta: AIOKafkaConsumer | None = None
        self._admin: AIOKafkaAdminClient | None = None
        self._stats_cache: tuple[float, dict[str, Any]] = (0.0, {})
        self._prev_offsets: tuple[float, dict[str, int]] = (0.0, {})

    def start(self) -> None:
        self._tasks.append(asyncio.create_task(self._consume(), name="kafka-consume"))

    async def stop(self) -> None:
        for t in self._tasks:
            t.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        for c in (self._meta, self._admin):
            if c is not None:
                try:
                    await (c.stop() if isinstance(c, AIOKafkaConsumer) else c.close())
                except Exception as exc:  # noqa: BLE001
                    log.debug("关闭 Kafka 客户端时出错：%s", exc)
        await self.http.aclose()

    # ---------- Kafka 消费：告警与窗口聚合 ----------
    async def _consume(self) -> None:
        while True:
            consumer = AIOKafkaConsumer(
                "iov.alerts", "iov.telemetry.agg10s", bootstrap_servers=settings.kafka_bootstrap,
                group_id="backend-live", auto_offset_reset="latest", enable_auto_commit=True,
            )
            try:
                await consumer.start()
                log.info("后端 Kafka 消费者已启动")
                async for rec in consumer:
                    try:
                        value = json.loads(rec.value)
                    except (ValueError, TypeError):
                        continue
                    if rec.topic == "iov.alerts":
                        self._on_alert(value, rec)
                    else:
                        value["kafka"] = {"partition": rec.partition, "offset": rec.offset}
                        self.latest_agg[value.get("device_id", "?")] = value
            except asyncio.CancelledError:
                await consumer.stop()
                raise
            except Exception as exc:  # noqa: BLE001
                log.warning("Kafka 消费异常：%s，5 秒后重试", exc)
            await asyncio.gather(consumer.stop(), return_exceptions=True)
            await asyncio.sleep(5)

    def _on_alert(self, alert: dict[str, Any], rec: Any) -> None:
        self.alerts_total += 1
        key = (alert.get("device_id", ""), alert.get("rule", ""))
        now = time.time()
        if now - self._last_alert.get(key, 0) < ALERT_SUPPRESS_S:
            self.alerts_suppressed += 1
            return
        self._last_alert[key] = now
        alert["kafka"] = {"partition": rec.partition, "offset": rec.offset, "ts": rec.timestamp}
        self.recent_alerts.append(alert)
        self.hub.publish({"type": "alert", **alert})

    # ---------- ClickHouse ----------
    async def ch(self, sql: str, **params: Any) -> list[dict[str, Any]]:
        # prefer_column_name_to_alias：SELECT 里把列转成毫秒并沿用原列名作别名时，WHERE 仍按原列比较。
        # 不开的话别名会遮住同名列，时间过滤条件形同虚设（窗口聚合查询曾因此返回了全部历史）。
        q = {"database": settings.clickhouse_db, "default_format": "JSON",
             "output_format_json_quote_64bit_integers": "0", "prefer_column_name_to_alias": "1"}
        q.update({f"param_{k}": str(v) for k, v in params.items()})
        resp = await self.http.post(
            f"http://{settings.clickhouse_host}:{settings.clickhouse_http_port}/", params=q, content=sql,
            auth=(settings.clickhouse_user, settings.clickhouse_password))
        if resp.status_code != 200:
            raise RuntimeError(f"ClickHouse {resp.status_code}: {resp.text[:300]}")
        return resp.json().get("data", [])

    # ---------- 汇总 ----------
    async def _kafka_stats(self) -> dict[str, Any]:
        if self._meta is None:
            self._meta = AIOKafkaConsumer(bootstrap_servers=settings.kafka_bootstrap, enable_auto_commit=False)
            await self._meta.start()
        if self._admin is None:
            self._admin = AIOKafkaAdminClient(bootstrap_servers=settings.kafka_bootstrap)
            await self._admin.start()
        tps: list[TopicPartition] = []
        for t in TOPICS:
            parts = self._meta.partitions_for_topic(t)
            if parts is None:
                await self._meta._client.force_metadata_update()
                parts = self._meta.partitions_for_topic(t) or set()
            tps += [TopicPartition(t, p) for p in parts]
        ends = await self._meta.end_offsets(tps)
        topic_end: dict[str, int] = {}
        partitions: dict[str, list[dict[str, int]]] = {}
        for tp, off in ends.items():
            topic_end[tp.topic] = topic_end.get(tp.topic, 0) + off
            partitions.setdefault(tp.topic, []).append({"partition": tp.partition, "end": off})
        now = time.time()
        prev_t, prev = self._prev_offsets
        rates = {t: round((topic_end[t] - prev.get(t, topic_end[t])) / (now - prev_t), 1) if prev_t else 0.0
                 for t in topic_end}
        self._prev_offsets = (now, dict(topic_end))
        groups = []
        for gid, label in GROUPS.items():
            try:
                committed = await self._admin.list_consumer_group_offsets(gid)
            except Exception:  # noqa: BLE001
                committed = {}
            lag = sum(max(0, ends.get(tp, 0) - om.offset) for tp, om in committed.items() if tp in ends)
            groups.append({"group": gid, "label": label, "lag": lag, "partitions": len(committed)})
        return {
            "topics": [{"topic": t, "end_offset": topic_end.get(t, 0), "rate": rates.get(t, 0.0),
                        "partitions": sorted(partitions.get(t, []), key=lambda p: p["partition"])}
                       for t in TOPICS],
            "groups": groups,
        }

    async def _flink_stats(self) -> dict[str, Any]:
        base = settings.flink_rest_url
        jobs = (await self.http.get(f"{base}/jobs/overview")).json().get("jobs", [])
        out = []
        for j in jobs:
            if j["state"] not in ("RUNNING", "RESTARTING", "CREATED", "INITIALIZING", "FAILING"):
                continue
            detail = (await self.http.get(f"{base}/jobs/{j['jid']}")).json()
            vertices = [{"name": v["name"][:120], "status": v["status"],
                         "records_in": v["metrics"].get("read-records", 0),
                         "records_out": v["metrics"].get("write-records", 0)}
                        for v in detail.get("vertices", [])]
            cp = {}
            try:
                c = (await self.http.get(f"{base}/jobs/{j['jid']}/checkpoints")).json()
                cp = {"completed": c["counts"]["completed"], "failed": c["counts"]["failed"],
                      "latest_ms": (c.get("latest", {}).get("completed") or {}).get("end_to_end_duration")}
            except Exception as exc:  # noqa: BLE001
                log.debug("读取 Flink 检查点统计失败：%s", exc)
            late = 0
            watermark = None
            try:
                for v in detail.get("vertices", []):
                    ms = (await self.http.get(f"{base}/jobs/{j['jid']}/vertices/{v['id']}/subtasks/metrics")).json()
                    ids = [m["id"] for m in ms]
                    want = [i for i in ids if i.endswith(("numLateRecordsDropped", "currentInputWatermark"))]
                    if not want:
                        continue
                    vals = (await self.http.get(
                        f"{base}/jobs/{j['jid']}/vertices/{v['id']}/subtasks/metrics",
                        params={"get": ",".join(want[:12])})).json()
                    for m in vals:
                        if m["id"].endswith("numLateRecordsDropped"):
                            # 同一算子的各并行子任务求和；聚合与告警两条支路各算各的，取较大的一条避免重复计数
                            late = max(late, int(m.get("sum", m.get("max", 0)) or 0))
                        elif m.get("max") not in (None, "NaN") and float(m["max"]) > 0:
                            watermark = max(watermark or 0, int(float(m["max"])))
            except Exception as exc:  # noqa: BLE001
                log.debug("读取 Flink 算子指标失败：%s", exc)
            out.append({"jid": j["jid"], "name": j["name"], "state": j["state"],
                        "uptime_s": int(j["duration"] / 1000), "vertices": vertices, "checkpoints": cp,
                        "late_records_dropped": late, "watermark": watermark})
        return {"jobs": out}

    async def _clickhouse_stats(self) -> dict[str, Any]:
        rows = await self.ch(
            "SELECT 'telemetry' AS t, count() AS c, toUnixTimestamp64Milli(max(ingest_ts)) AS last FROM telemetry "
            "UNION ALL SELECT 'telemetry_agg', count(), toUnixTimestamp64Milli(max(ingest_ts)) FROM telemetry_agg "
            "UNION ALL SELECT 'alerts', count(), toUnixTimestamp64Milli(max(ingest_ts)) FROM alerts "
            "UNION ALL SELECT 'dtc_events', count(), toUnixTimestamp64Milli(max(ingest_ts)) FROM dtc_events "
            "UNION ALL SELECT 'conn_events', count(), toUnixTimestamp64Milli(max(ingest_ts)) FROM conn_events")
        lat = await self.ch(
            "SELECT count() AS n, "
            "round(avg(toUnixTimestamp64Milli(broker_ts) - toUnixTimestamp64Milli(device_ts))) AS dev_to_broker, "
            "round(avg(toUnixTimestamp64Milli(kafka_ts) - toUnixTimestamp64Milli(broker_ts))) AS broker_to_kafka, "
            "round(avg(toUnixTimestamp64Milli(ingest_ts) - toUnixTimestamp64Milli(kafka_ts))) AS kafka_to_ch, "
            "round(quantile(0.95)(toUnixTimestamp64Milli(ingest_ts) - toUnixTimestamp64Milli(device_ts))) AS e2e_p95 "
            "FROM telemetry WHERE ingest_ts > now() - INTERVAL 1 MINUTE AND replay = 0")
        return {"tables": {r["t"]: {"rows": r["c"], "last_ingest_ts": r["last"]} for r in rows},
                "latency_1m": lat[0] if lat else {}}

    async def _emqx_stats(self) -> dict[str, Any]:
        rules = (await self.api.get("/rules", limit=100))["data"]
        out = []
        for r in rules:
            m = (await self.api.get(f"/rules/{r['id']}/metrics"))["metrics"]
            out.append({"id": r["id"], "enable": r["enable"], "matched": m.get("matched", 0),
                        "passed": m.get("passed", 0), "failed": m.get("failed", 0),
                        "rate": m.get("matched.rate", 0), "actions_success": m.get("actions.success", 0),
                        "actions_failed": m.get("actions.failed", 0)})
        return {"rules": out}

    async def stats(self, max_age: float = 2.0) -> dict[str, Any]:
        ts, cached = self._stats_cache
        if time.time() - ts < max_age and cached:
            return cached
        names = ["emqx", "kafka", "flink", "clickhouse"]
        results = await asyncio.gather(self._emqx_stats(), self._kafka_stats(), self._flink_stats(),
                                       self._clickhouse_stats(), return_exceptions=True)
        out: dict[str, Any] = {"ts": int(time.time() * 1000)}
        for name, res in zip(names, results):
            out[name] = {"error": f"{type(res).__name__}: {res}"} if isinstance(res, Exception) else res
        out["alerts"] = {"total": self.alerts_total, "suppressed": self.alerts_suppressed,
                         "suppress_window_s": ALERT_SUPPRESS_S}
        self._stats_cache = (time.time(), out)
        return out

    # ---------- 链路追踪 ----------
    async def trace(self, trace_id: str, device_rec: dict[str, Any] | None, cloud_recv_ts: int | None
                    ) -> dict[str, Any]:
        rows = await self.ch(
            "SELECT device_id, seq, replay, qos, topic, emqx_msg_id, kafka_partition, kafka_offset, "
            "toUnixTimestamp64Milli(device_ts) AS device_ts, toUnixTimestamp64Milli(broker_ts) AS broker_ts, "
            "toUnixTimestamp64Milli(kafka_ts) AS kafka_ts, toUnixTimestamp64Milli(ingest_ts) AS ingest_ts "
            "FROM telemetry WHERE trace_id = {tid:String} ORDER BY ingest_ts LIMIT 5", tid=trace_id)
        hops: list[dict[str, Any]] = []
        row = rows[0] if rows else None
        device_ts = (device_rec or {}).get("device_ts") or (row or {}).get("device_ts")
        if device_ts:
            hops.append({"stage": "device", "label": "车端采集", "ts": device_ts,
                         "detail": {"replay": (device_rec or row or {}).get("replay", 0)}})
        if device_rec:
            hops.append({"stage": "publish", "label": "车端发布 PUBLISH", "ts": device_rec["publish_ts"],
                         "detail": {"topic": device_rec["topic"], "qos": device_rec["qos"],
                                    "bytes": device_rec["bytes"]}})
        if row:
            hops.append({"stage": "emqx", "label": "EMQX 收到并路由", "ts": row["broker_ts"],
                         "detail": {"emqx_msg_id": row["emqx_msg_id"], "topic": row["topic"]}})
        if device_rec and device_rec.get("ack_ts"):
            hops.append({"stage": "puback", "label": "车端收到 PUBACK", "ts": device_rec["ack_ts"], "detail": {}})
        if cloud_recv_ts:
            hops.append({"stage": "subscriber", "label": "云端订阅者收到", "ts": cloud_recv_ts,
                         "detail": {"client": "svc-backend-live"}})
        agg = None
        if row:
            hops.append({"stage": "kafka", "label": "规则引擎写入 Kafka", "ts": row["kafka_ts"],
                         "detail": {"topic": "iov.telemetry.raw", "partition": row["kafka_partition"],
                                    "offset": row["kafka_offset"]}})
            hops.append({"stage": "clickhouse", "label": "ClickHouse 落库", "ts": row["ingest_ts"],
                         "detail": {"table": "iov.telemetry", "copies": len(rows)}})
            aggs = await self.ch(
                "SELECT toUnixTimestamp64Milli(window_start) AS ws, toUnixTimestamp64Milli(window_end) AS we, "
                "msg_count, avg_speed, toUnixTimestamp64Milli(ingest_ts) AS ingest_ts FROM telemetry_agg FINAL "
                "WHERE device_id = {d:String} AND window_start <= fromUnixTimestamp64Milli({t:Int64}) "
                "AND window_end > fromUnixTimestamp64Milli({t:Int64}) LIMIT 1", d=row["device_id"], t=row["device_ts"])
            if aggs:
                agg = aggs[0]
                hops.append({"stage": "flink", "label": "Flink 窗口聚合输出", "ts": agg["ingest_ts"],
                             "detail": {"window_start": agg["ws"], "window_end": agg["we"],
                                        "msg_count": agg["msg_count"], "avg_speed": agg["avg_speed"]}})
        hops.sort(key=lambda h: h["ts"])
        base = hops[0]["ts"] if hops else 0
        for i, h in enumerate(hops):
            h["offset_ms"] = h["ts"] - base
            h["delta_ms"] = h["ts"] - hops[i - 1]["ts"] if i else 0
        return {"trace_id": trace_id, "found": bool(hops), "in_clickhouse": row is not None,
                "in_flink_window": agg is not None, "hops": hops,
                "total_ms": hops[-1]["ts"] - base if hops else 0}
