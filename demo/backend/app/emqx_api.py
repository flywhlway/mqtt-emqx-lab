"""EMQX REST API v5 的薄封装：HTTP Basic 认证使用 API Key / Secret。"""
from __future__ import annotations

from typing import Any
from urllib.parse import quote

import httpx

from .config import settings


class EmqxApiError(Exception):
    def __init__(self, status: int, body: Any):
        super().__init__(f"EMQX API {status}: {body}")
        self.status = status
        self.body = body


class EmqxApi:
    def __init__(self) -> None:
        self._client = httpx.AsyncClient(
            base_url=settings.emqx_api_url,
            auth=(settings.emqx_api_key, settings.emqx_api_secret),
            timeout=10.0,
        )

    async def close(self) -> None:
        await self._client.aclose()

    async def request(self, method: str, path: str, *, ok: tuple[int, ...] = (), **kw: Any) -> Any:
        resp = await self._client.request(method, path, **kw)
        if resp.status_code >= 400 and resp.status_code not in ok:
            try:
                body = resp.json()
            except ValueError:
                body = resp.text
            raise EmqxApiError(resp.status_code, body)
        if not resp.content:
            return None
        try:
            return resp.json()
        except ValueError:
            return resp.text

    async def get(self, path: str, **params: Any) -> Any:
        return await self.request("GET", path, params={k: v for k, v in params.items() if v is not None})

    async def post(self, path: str, body: Any = None, **kw: Any) -> Any:
        return await self.request("POST", path, json=body, **kw)

    async def put(self, path: str, body: Any = None, **kw: Any) -> Any:
        return await self.request("PUT", path, json=body, **kw)

    async def delete(self, path: str, **kw: Any) -> Any:
        return await self.request("DELETE", path, **kw)

    # ---- 设备凭据（内置数据库认证）----
    AUTHN = "/authentication/password_based:built_in_database/users"

    async def upsert_user(self, username: str, password: str, superuser: bool = False) -> None:
        body = {"user_id": username, "password": password, "is_superuser": superuser}
        resp = await self._client.post(self.AUTHN, json=body)
        if resp.status_code == 409:
            await self.put(f"{self.AUTHN}/{quote(username, safe='')}",
                           {"password": password, "is_superuser": superuser})
        elif resp.status_code >= 400:
            raise EmqxApiError(resp.status_code, resp.text)

    async def delete_user(self, username: str) -> None:
        await self.delete(f"{self.AUTHN}/{quote(username, safe='')}", ok=(404,))

    async def kick(self, clientid: str) -> None:
        await self.delete(f"/clients/{quote(clientid, safe='')}", ok=(404,))


emqx = EmqxApi()
