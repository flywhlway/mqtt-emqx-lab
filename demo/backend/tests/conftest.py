"""集成测试的公共部分：通过 HTTP 调用运行中的实验平台。

运行前先执行 demo/scripts/up.sh。后端地址默认 http://localhost:28120，可用环境变量 LAB_BACKEND 覆盖。
"""
import os
import time

import httpx
import pytest

BASE = os.environ.get("LAB_BACKEND", "http://localhost:28120")


class Lab:
    def __init__(self) -> None:
        self.http = httpx.Client(base_url=BASE + "/api", timeout=20)

    def get(self, path, **params):
        r = self.http.get(path, params={k: v for k, v in params.items() if v is not None})
        r.raise_for_status()
        return r.json()

    def post(self, path, body=None):
        r = self.http.post(path, json=body or {})
        r.raise_for_status()
        return r.json()

    def delete(self, path):
        r = self.http.delete(path)
        r.raise_for_status()
        return r.json()

    def device(self, device_id):
        return next(d for d in self.get("/sim/devices")["devices"] if d["device_id"] == device_id)

    def shadow(self, device_id):
        return next((s for s in self.get("/cloud/shadows") if s["device_id"] == device_id), None)

    def wait(self, fn, timeout=30, interval=0.5, what="条件"):
        """轮询直到 fn() 返回真值；超时则让测试失败并带上最后一次的结果。"""
        deadline = time.time() + timeout
        last = None
        while time.time() < deadline:
            last = fn()
            if last:
                return last
            time.sleep(interval)
        pytest.fail(f"等待「{what}」超时（{timeout}s），最后一次结果：{last!r}")


@pytest.fixture(scope="session")
def lab():
    client = Lab()
    try:
        client.get("/health")
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"实验平台没有在 {BASE} 运行：{exc}")
    return client


@pytest.fixture()
def vehicle(lab):
    """每个用例新建一辆专用的车，用完删除，不影响默认车队。"""
    dev = lab.post("/sim/devices", {"kind": "veh", "count": 1, "interval_s": 0.5, "qos": 1})["created"][0]
    did = dev["device_id"]
    lab.wait(lambda: lab.device(did)["state"] == "online", 20, what=f"{did} 上线")
    yield did
    lab.delete(f"/sim/devices/{did}")
