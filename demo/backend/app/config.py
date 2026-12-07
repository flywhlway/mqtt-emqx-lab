"""运行配置：全部来自环境变量（docker compose 通过 .env 注入）。"""
from __future__ import annotations

import hashlib
import hmac

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")

    # EMQX
    emqx_host: str = "emqx"
    emqx_mqtt_port: int = 1883
    emqx_tls_port: int = 8883
    emqx_ws_port: int = 8083
    emqx_api_url: str = "http://emqx:18083/api/v5"
    emqx_api_key: str = "mqttlab-api"
    emqx_api_secret: str = "mqttlab-api-secret-2026"

    # MQTT 账号
    mqtt_backend_user: str = "svc-backend"
    mqtt_backend_password: str = "svc-backend-2026"
    mqtt_lab_user: str = "lab"
    mqtt_lab_password: str = "lab-2026"
    mqtt_guest_user: str = "guest"
    mqtt_guest_password: str = "guest-2026"
    device_secret_seed: str = "mqttlab-device-seed"

    # 故障注入代理（容器内监听端口）
    chaos_tcp_port: int = 1884
    chaos_ws_port: int = 8085

    # 下游
    kafka_bootstrap: str = "kafka:9092"
    clickhouse_host: str = "clickhouse"
    clickhouse_http_port: int = 8123
    clickhouse_user: str = "lab"
    clickhouse_password: str = "lab-2026"
    clickhouse_db: str = "iov"
    flink_rest_url: str = "http://flink-jobmanager:8081"
    backend_internal_url: str = "http://backend:8000"

    # 宿主机端口：前端在浏览器里直连 EMQX 和代理时使用
    port_mqtt_tcp: int = 28100
    port_mqtt_tls: int = 28101
    port_mqtt_ws: int = 28102
    port_emqx_dashboard: int = 28104
    port_chaos_tcp: int = 28110
    port_chaos_ws: int = 28111
    port_backend: int = 28120
    port_flink_ui: int = 28150

    # 模拟器
    tenant: str = "demo"
    sim_autostart: bool = True
    sim_default_vehicles: int = 6
    sim_default_piles: int = 2
    sim_default_sensors: int = 2
    certs_dir: str = "/certs"

    def device_secret(self, device_id: str) -> str:
        """一机一密：密码 = HMAC-SHA256(种子, 设备ID) 的前 24 位十六进制。"""
        mac = hmac.new(self.device_secret_seed.encode(), device_id.encode(), hashlib.sha256)
        return mac.hexdigest()[:24]


settings = Settings()
