"""数据管道观测、历史查询、链路追踪。"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from ..state import cloud, fleet, pipeline

router = APIRouter(prefix="/api", tags=["数据管道"])


@router.get("/pipeline/stats")
async def stats() -> dict[str, Any]:
    return await pipeline.stats()


@router.get("/pipeline/telemetry")
async def telemetry(device_id: str, minutes: int = 10, limit: int = 1200) -> list[dict[str, Any]]:
    return await pipeline.ch(
        "SELECT toUnixTimestamp64Milli(device_ts) AS ts, seq, replay, speed, soc, battery_temp, motor_rpm, "
        "lat, lon, qos, toUnixTimestamp64Milli(ingest_ts) - toUnixTimestamp64Milli(device_ts) AS e2e_ms "
        "FROM telemetry FINAL WHERE device_id = {d:String} AND device_ts > now() - INTERVAL {m:UInt32} MINUTE "
        "ORDER BY device_ts DESC LIMIT {l:UInt32}", d=device_id, m=minutes, l=limit)


@router.get("/pipeline/agg")
async def agg(device_id: str | None = None, minutes: int = 10) -> list[dict[str, Any]]:
    cond = "AND device_id = {d:String}" if device_id else ""
    return await pipeline.ch(
        "SELECT device_id, toUnixTimestamp64Milli(window_start) AS window_start, "
        "toUnixTimestamp64Milli(window_end) AS window_end, msg_count, avg_speed, max_speed, max_battery_temp, "
        "min_soc FROM telemetry_agg FINAL WHERE window_start > now() - INTERVAL {m:UInt32} MINUTE "
        f"{cond} ORDER BY window_start DESC LIMIT 600", d=device_id or "", m=minutes)


@router.get("/pipeline/agg/latest")
async def agg_latest() -> list[dict[str, Any]]:
    """Flink 最近输出的窗口（后端直接从 Kafka 消费到的，不经 ClickHouse）。"""
    return sorted(pipeline.latest_agg.values(), key=lambda a: a.get("window_end", 0), reverse=True)


@router.get("/pipeline/alerts")
async def alerts(limit: int = 50, source: str | None = None, live: bool = False) -> list[dict[str, Any]]:
    if live:
        items = [a for a in pipeline.recent_alerts if source is None or a.get("source") == source]
        return items[-limit:][::-1]
    cond = "WHERE source = {s:String}" if source else ""
    return await pipeline.ch(
        "SELECT alert_id, source, rule, severity, device_id, toUnixTimestamp64Milli(alert_ts) AS alert_ts, "
        f"message, value, threshold FROM alerts {cond} ORDER BY alert_ts DESC LIMIT {{l:UInt32}}",
        s=source or "", l=limit)


@router.get("/pipeline/alerts/summary")
async def alerts_summary(minutes: int = 30) -> list[dict[str, Any]]:
    return await pipeline.ch(
        "SELECT source, rule, severity, count() AS n, uniqExact(device_id) AS devices, "
        "toUnixTimestamp64Milli(max(alert_ts)) AS last_ts FROM alerts "
        "WHERE alert_ts > now() - INTERVAL {m:UInt32} MINUTE GROUP BY source, rule, severity ORDER BY n DESC",
        m=minutes)


@router.get("/pipeline/dtc")
async def dtc(limit: int = 50) -> list[dict[str, Any]]:
    return await pipeline.ch(
        "SELECT device_id, toUnixTimestamp64Milli(device_ts) AS ts, dtc, ecu, status, description, freeze_frame "
        "FROM dtc_events FINAL ORDER BY device_ts DESC LIMIT {l:UInt32}", l=limit)


@router.get("/pipeline/conn-events")
async def conn_events(limit: int = 80, clientid: str | None = None) -> list[dict[str, Any]]:
    cond = "WHERE clientid = {c:String}" if clientid else ""
    return await pipeline.ch(
        "SELECT event, clientid, username, peername, proto_ver, keepalive, clean_start, reason, "
        f"toUnixTimestamp64Milli(event_ts) AS ts FROM conn_events {cond} ORDER BY event_ts DESC LIMIT {{l:UInt32}}",
        c=clientid or "", l=limit)


@router.get("/pipeline/quality")
async def quality(minutes: int = 30) -> list[dict[str, Any]]:
    """数据质量：原始行数（含重复）与按业务键去重后的行数对比，以及补传、迟到、序号缺口。

    设备重启后序号从 1 重新开始，所以按「设备 + 启动批次」统计，只看每台设备最近一次启动以来的数据。
    启动批次取自 trace_id 的第二段。
    """
    src = ("(SELECT *, splitByChar('.', trace_id)[2] AS boot FROM telemetry "
           "WHERE device_ts > now() - INTERVAL {m:UInt32} MINUTE)")
    return await pipeline.ch(
        "SELECT device_id, boot, count() AS rows_raw, uniqExact(seq) AS rows_unique, "
        "count() - uniqExact(seq) AS duplicates, countIf(replay = 1) AS replay_rows, "
        "min(seq) AS min_seq, max(seq) AS max_seq, max(seq) - min(seq) + 1 - uniqExact(seq) AS missing, "
        "max(toUnixTimestamp64Milli(ingest_ts) - toUnixTimestamp64Milli(device_ts)) AS max_lag_ms, "
        "countIf(toUnixTimestamp64Milli(broker_ts) - toUnixTimestamp64Milli(device_ts) > 5000) AS late_over_5s "
        f"FROM {src} WHERE (device_id, boot) IN "
        f"(SELECT device_id, argMax(boot, device_ts) FROM {src} GROUP BY device_id) "
        "GROUP BY device_id, boot ORDER BY device_id", m=minutes)


@router.get("/trace/recent")
async def trace_recent(device_id: str | None = None, limit: int = 20, replay: bool | None = None
                       ) -> list[dict[str, Any]]:
    items = [t for t in reversed(fleet.traces.values())
             if (device_id is None or t["device_id"] == device_id)
             and (replay is None or bool(t["replay"]) == replay)]
    return items[:limit]


@router.get("/trace/{trace_id}")
async def trace(trace_id: str) -> dict[str, Any]:
    try:
        return await pipeline.trace(trace_id, fleet.traces.get(trace_id), cloud.recv_ts.get(trace_id))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc)) from None
