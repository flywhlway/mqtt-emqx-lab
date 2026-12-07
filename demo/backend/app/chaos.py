"""故障注入代理：夹在客户端和 EMQX 之间的 TCP 转发器。

它只在传输层动手脚，MQTT 报文本身原样透传，所以看到的重连、重传、遗嘱都是客户端和 Broker 的真实行为：

- cut：立刻掐断两端的 TCP 连接（模拟进隧道、断电、杀进程），Broker 侧表现为异常断开，会触发遗嘱消息。
- drop_c2s / drop_s2c：单向黑洞，数据照收但不转发（模拟弱网丢包：上行丢了 Broker 收不到，下行丢了客户端等不到确认）。
- delay_ms：每个数据块转发前等待一段时间（模拟高时延链路）。

策略按「链路键」保存，重连后仍然生效，直到被清除或到期：
- TCP 入口：解析第一个 MQTT CONNECT 报文，取 Client ID 作为键。
- WebSocket 入口：浏览器在 URL 上带 ?link=xxx，键为 ws:xxx；转发前把查询串去掉。
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any

log = logging.getLogger("chaos")

GHOST_MAX_S = 300  # 幽灵连接最多保留多久（正常情况下 EMQX 会在 1.5 倍 Keep Alive 内关掉它）


@dataclass
class Policy:
    delay_ms: int = 0
    drop_c2s: bool = False
    drop_s2c: bool = False
    expires_at: float | None = None  # 到期自动恢复

    def active(self) -> bool:
        return self.expires_at is None or time.time() < self.expires_at

    def to_dict(self) -> dict[str, Any]:
        remain = None if self.expires_at is None else max(0.0, round(self.expires_at - time.time(), 1))
        return {
            "delay_ms": self.delay_ms,
            "drop_c2s": self.drop_c2s,
            "drop_s2c": self.drop_s2c,
            "remaining_s": remain,
        }


@dataclass
class Link:
    id: int
    entry: str  # tcp / ws
    peer: str
    key: str = ""
    opened_at: float = field(default_factory=time.time)
    bytes_c2s: int = 0
    bytes_s2c: int = 0
    dropped_c2s: int = 0
    dropped_s2c: int = 0
    ghost: bool = False  # 客户端已放弃、但 Broker 还不知道的「幽灵连接」
    writers: list[asyncio.StreamWriter] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "entry": self.entry,
            "peer": self.peer,
            "key": self.key,
            "age_s": round(time.time() - self.opened_at, 1),
            "bytes_c2s": self.bytes_c2s,
            "bytes_s2c": self.bytes_s2c,
            "dropped_c2s": self.dropped_c2s,
            "dropped_s2c": self.dropped_s2c,
            "ghost": self.ghost,
        }


def _read_varint(buf: bytes, pos: int) -> tuple[int, int] | None:
    """MQTT 变长整数：每字节低 7 位是数据，最高位表示后面还有没有。"""
    value, shift = 0, 0
    for i in range(4):
        if pos + i >= len(buf):
            return None
        b = buf[pos + i]
        value |= (b & 0x7F) << shift
        if not b & 0x80:
            return value, pos + i + 1
        shift += 7
    return None


def parse_connect_client_id(buf: bytes) -> str | None:
    """从 CONNECT 报文里取 Client ID；数据不够时返回 None，不是 CONNECT 时返回空串。"""
    if not buf:
        return None
    if buf[0] >> 4 != 1:
        return ""
    rl = _read_varint(buf, 1)
    if rl is None:
        return None
    remaining, pos = rl
    if len(buf) < pos + remaining:
        return None
    try:
        name_len = int.from_bytes(buf[pos:pos + 2], "big")
        pos += 2 + name_len
        level = buf[pos]
        pos += 1 + 1 + 2  # 协议级别、连接标志、Keep Alive
        if level >= 5:
            props = _read_varint(buf, pos)
            if props is None:
                return ""
            plen, pos = props
            pos += plen
        cid_len = int.from_bytes(buf[pos:pos + 2], "big")
        return buf[pos + 2:pos + 2 + cid_len].decode("utf-8", "replace")
    except (IndexError, ValueError):
        return ""


_WS_LINK = re.compile(rb"^(GET\s+)(\S+?)(\?\S*)?(\s+HTTP/1\.[01]\r\n)", re.DOTALL)


class ChaosProxy:
    def __init__(self, upstream_host: str, upstream_tcp: int, upstream_ws: int) -> None:
        self.upstream_host = upstream_host
        self.upstream_tcp = upstream_tcp
        self.upstream_ws = upstream_ws
        self.links: dict[int, Link] = {}
        self.policies: dict[str, Policy] = {}
        self._seq = 0
        self._servers: list[asyncio.Server] = []
        self.history: list[dict[str, Any]] = []  # 最近的注入动作，供界面展示

    # ---------- 生命周期 ----------
    async def start(self, tcp_port: int, ws_port: int) -> None:
        self._servers.append(await asyncio.start_server(
            lambda r, w: self._handle(r, w, "tcp"), "0.0.0.0", tcp_port))
        self._servers.append(await asyncio.start_server(
            lambda r, w: self._handle(r, w, "ws"), "0.0.0.0", ws_port))
        log.info("故障注入代理已启动：tcp=%s ws=%s", tcp_port, ws_port)

    async def stop(self) -> None:
        for s in self._servers:
            s.close()
        for link in list(self.links.values()):
            self._abort(link)

    # ---------- 策略 ----------
    def policy_for(self, key: str) -> Policy | None:
        p = self.policies.get(key)
        if p is None:
            return None
        if not p.active():
            self.policies.pop(key, None)
            self._note(key, "expired", {})
            return None
        return p

    def set_policy(self, key: str, *, delay_ms: int = 0, drop_c2s: bool = False, drop_s2c: bool = False,
                   duration_s: float | None = None) -> Policy:
        p = Policy(delay_ms=max(0, delay_ms), drop_c2s=drop_c2s, drop_s2c=drop_s2c,
                   expires_at=None if not duration_s else time.time() + duration_s)
        self.policies[key] = p
        self._note(key, "policy", p.to_dict())
        return p

    def clear_policy(self, key: str) -> bool:
        existed = self.policies.pop(key, None) is not None
        if existed:
            self._note(key, "clear", {})
        return existed

    def cut(self, key: str) -> int:
        """掐断该键下所有连接，返回断开的条数。"""
        n = 0
        for link in list(self.links.values()):
            if link.key == key:
                self._abort(link)
                n += 1
        self._note(key, "cut", {"links": n})
        return n

    def _note(self, key: str, action: str, detail: dict[str, Any]) -> None:
        self.history.append({"ts": int(time.time() * 1000), "key": key, "action": action, **detail})
        del self.history[:-200]

    def snapshot(self) -> dict[str, Any]:
        for k in list(self.policies):
            self.policy_for(k)
        return {
            "links": [l.to_dict() for l in self.links.values()],
            "policies": {k: p.to_dict() for k, p in self.policies.items()},
            "history": self.history[-50:],
        }

    # ---------- 转发 ----------
    @staticmethod
    def _abort(link: Link) -> None:
        for w in link.writers:
            with contextlib.suppress(Exception):
                w.transport.abort()  # 直接 RST，不走四次挥手，也不会发 MQTT DISCONNECT

    async def _handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, entry: str) -> None:
        self._seq += 1
        peer = writer.get_extra_info("peername")
        link = Link(id=self._seq, entry=entry, peer=f"{peer[0]}:{peer[1]}" if peer else "?")
        link.writers.append(writer)
        self.links[link.id] = link
        up_writer: asyncio.StreamWriter | None = None
        try:
            first = await self._read_first(reader, entry, link)
            if first is None:
                return
            port = self.upstream_tcp if entry == "tcp" else self.upstream_ws
            up_reader, up_writer = await asyncio.open_connection(self.upstream_host, port)
            link.writers.append(up_writer)
            c2s = asyncio.create_task(self._pump(reader, up_writer, link, "c2s", first))
            s2c = asyncio.create_task(self._pump(up_reader, writer, link, "s2c", b""))
            done, pending = await asyncio.wait({c2s, s2c}, return_when=asyncio.FIRST_COMPLETED)
            if c2s in done and s2c not in done:
                policy = self.policy_for(link.key)
                if policy is not None and policy.drop_c2s:
                    # 客户端在上行黑洞里放弃了这条连接（比如进了隧道）。真实网络中它的 FIN/RST 到不了 Broker，
                    # Broker 那头的连接会一直「活着」，直到 Keep Alive 超时或被同 Client ID 的新连接接管。
                    # 所以这里不关上游，只是继续丢弃下行数据，等 EMQX 自己把它关掉。
                    link.ghost = True
                    self._note(link.key, "ghost", {"link": link.id})
                    try:
                        await asyncio.wait_for(asyncio.shield(s2c), timeout=GHOST_MAX_S)
                    except (TimeoutError, ConnectionError, OSError):
                        pass
                pending = {t for t in (c2s, s2c) if not t.done()}
            for t in pending:
                t.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
        except (ConnectionError, OSError, asyncio.IncompleteReadError):
            pass
        finally:
            self.links.pop(link.id, None)
            for w in (writer, up_writer):
                if w is not None:
                    with contextlib.suppress(Exception):
                        w.close()

    async def _read_first(self, reader: asyncio.StreamReader, entry: str, link: Link) -> bytes | None:
        """读到足以识别链路键的首包。"""
        buf = b""
        for _ in range(20):
            try:
                chunk = await asyncio.wait_for(reader.read(65536), timeout=10)
            except TimeoutError:
                return None
            if not chunk:
                return None
            buf += chunk
            if entry == "tcp":
                cid = parse_connect_client_id(buf)
                if cid is not None:
                    link.key = cid or f"tcp:{link.id}"
                    return buf
            else:
                if b"\r\n" in buf:
                    m = _WS_LINK.match(buf)
                    key = ""
                    if m:
                        query = m.group(3) or b""
                        km = re.search(rb"[?&]link=([\w\-.]+)", query)
                        key = km.group(1).decode() if km else ""
                        buf = m.group(1) + m.group(2) + m.group(4) + buf[m.end():]
                    link.key = f"ws:{key}" if key else f"ws:{link.id}"
                    return buf
        return None

    async def _pump(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, link: Link,
                    direction: str, first: bytes) -> None:
        data = first
        while True:
            if not data:
                data = await reader.read(65536)
                if not data:
                    return
            policy = self.policy_for(link.key)
            dropped = False
            if policy is not None:
                if policy.delay_ms:
                    await asyncio.sleep(policy.delay_ms / 1000)
                dropped = policy.drop_c2s if direction == "c2s" else policy.drop_s2c
            if link.ghost and direction == "s2c":
                dropped = True  # 客户端早就不在了，Broker 发来的东西只能丢掉
            if dropped:
                if direction == "c2s":
                    link.dropped_c2s += len(data)
                else:
                    link.dropped_s2c += len(data)
            elif writer.is_closing():
                return
            else:
                writer.write(data)
                await writer.drain()
                if direction == "c2s":
                    link.bytes_c2s += len(data)
                else:
                    link.bytes_s2c += len(data)
            data = b""
