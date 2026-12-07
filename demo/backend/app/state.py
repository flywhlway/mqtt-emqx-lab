"""进程内单例：各路由共享同一份模拟器、代理、云端服务和管道观测对象。"""
from __future__ import annotations

from .chaos import ChaosProxy
from .cloud import CloudService
from .config import settings
from .emqx_api import emqx
from .live import hub
from .pipeline import Pipeline
from .simulator.fleet import Fleet

chaos = ChaosProxy(settings.emqx_host, settings.emqx_mqtt_port, settings.emqx_ws_port)
fleet = Fleet(emqx, hub.publish)
cloud = CloudService(hub)
pipeline = Pipeline(hub, emqx)
provision_report: dict = {}
security_events: list[dict] = []
