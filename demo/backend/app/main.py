"""FastAPI 入口：启动时装配 EMQX、拉起代理/云端服务/管道观测/默认车队，并周期性推送全局快照。"""
from __future__ import annotations

import asyncio
import logging
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware

from . import state
from .api import emqx as emqx_routes
from .api import misc, sim
from .api import pipeline as pipeline_routes
from .config import settings
from .live import hub
from .provision import provision
from .state import chaos, cloud, emqx, fleet, pipeline

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("aiokafka").setLevel(logging.WARNING)
log = logging.getLogger("main")

_emqx_cache: dict[str, Any] = {}


async def _wait_and_provision() -> None:
    for attempt in range(60):
        try:
            state.provision_report = await provision(emqx)
            return
        except Exception as exc:  # noqa: BLE001 EMQX 或 Kafka 还没就绪时重试
            if attempt % 5 == 0:
                log.info("等待 EMQX 就绪：%s", exc)
            await asyncio.sleep(2)
    log.error("EMQX 装配失败，规则引擎与数据集成可能不可用")


async def _emqx_poll() -> None:
    while True:
        try:
            cur = await emqx.get("/monitor_current")
            stats = await emqx.get("/stats", aggregate="true")
            _emqx_cache.update({
                "connections": cur.get("connections"), "live_connections": cur.get("live_connections"),
                "received_rate": cur.get("received_msg_rate"), "sent_rate": cur.get("sent_msg_rate"),
                "dropped_rate": cur.get("dropped_msg_rate"), "topics": cur.get("topics"),
                "subscriptions": cur.get("subscriptions"), "retained": stats.get("retained.count"),
                "sessions": stats.get("sessions.count"), "shared_subscriptions": cur.get("shared_subscriptions"),
            })
        except Exception as exc:  # noqa: BLE001
            _emqx_cache["error"] = str(exc)
        await asyncio.sleep(2)


async def _tick() -> None:
    n = 0
    while True:
        await asyncio.sleep(1)
        n += 1
        if hub.clients == 0:
            cloud.rate()
            continue
        snap = chaos.snapshot()
        hub.publish({
            "type": "tick", "ts": int(time.time() * 1000), "fleet": fleet.summary(),
            "devices": [d.snapshot() for d in fleet.devices.values()], "shadows": cloud.shadow_list(),
            "cloud": {"connected": cloud.connected, "rate_in": cloud.rate(), "total_in": cloud.total_in},
            "emqx": dict(_emqx_cache),
            "chaos": {"policies": snap["policies"], "links": len(snap["links"])},
            "hub": {"clients": hub.clients, "dropped": hub.dropped},
        })
        if n % 3 == 0:
            try:
                hub.publish({"type": "pipeline", **(await pipeline.stats())})
            except Exception as exc:  # noqa: BLE001
                log.warning("管道统计失败：%s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await chaos.start(settings.chaos_tcp_port, settings.chaos_ws_port)
    await _wait_and_provision()
    cloud.start()
    pipeline.start()
    tasks = [asyncio.create_task(_emqx_poll()), asyncio.create_task(_tick())]
    if settings.sim_autostart:
        try:
            await fleet.add("veh", settings.sim_default_vehicles)
            await fleet.add("pile", settings.sim_default_piles)
            await fleet.add("sensor", settings.sim_default_sensors)
        except Exception:
            log.exception("默认车队创建失败")
    fleet.reserve_dynamic_ids()
    yield
    for t in tasks:
        t.cancel()
    await fleet.stop_all()
    await cloud.stop()
    await pipeline.stop()
    await chaos.stop()
    await emqx.close()


app = FastAPI(title="MQTT/EMQX 车联网教学实验平台", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.include_router(misc.router)
app.include_router(sim.router)
app.include_router(emqx_routes.router)
app.include_router(pipeline_routes.router)


@app.websocket("/ws/live")
async def ws_live(ws: WebSocket) -> None:
    await hub.serve(ws)
