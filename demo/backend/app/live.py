"""实时事件总线：后端各模块把事件丢进来，WebSocket 把它们推给浏览器。

每个浏览器连接有一个有界队列。消费慢的连接队列满了就丢最旧的事件——这是背压的最简单形态：
宁可让慢消费者看到的数据不完整，也不让它拖住生产者或撑爆内存。
"""
from __future__ import annotations

import asyncio
import json
import time
from collections import deque
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect

QUEUE_MAX = 500


class Hub:
    def __init__(self) -> None:
        self._queues: set[asyncio.Queue[str]] = set()
        self.recent: dict[str, deque[dict[str, Any]]] = {}
        self.dropped = 0

    def publish(self, event: dict[str, Any]) -> None:
        event.setdefault("ts", int(time.time() * 1000))
        etype = event.get("type", "misc")
        if etype != "tick":
            self.recent.setdefault(etype, deque(maxlen=300)).append(event)
        data = json.dumps(event, ensure_ascii=False, default=str)
        for q in self._queues:
            if q.full():
                q.get_nowait()  # 丢最旧
                self.dropped += 1
            q.put_nowait(data)

    def recent_events(self, etype: str | None, limit: int) -> list[dict[str, Any]]:
        if etype:
            return list(self.recent.get(etype, []))[-limit:]
        merged = [e for d in self.recent.values() for e in d]
        merged.sort(key=lambda e: e["ts"])
        return merged[-limit:]

    @property
    def clients(self) -> int:
        return len(self._queues)

    async def serve(self, ws: WebSocket) -> None:
        await ws.accept()
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=QUEUE_MAX)
        self._queues.add(q)
        try:
            while True:
                await ws.send_text(await q.get())
        except (WebSocketDisconnect, RuntimeError, ConnectionError):
            pass
        finally:
            self._queues.discard(q)


hub = Hub()
