#!/usr/bin/env bash
# 一键启动：生成运行时文件 → 构建并启动全部服务 → 等待就绪 → 打印入口地址
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

bash scripts/gen-runtime.sh
echo "==> 构建并启动（首次需要拉取镜像和安装依赖，可能要几分钟）"
docker compose up -d --build

echo "==> 等待后端就绪"
for i in $(seq 1 90); do
  if curl -fsS "http://localhost:${PORT_BACKEND}/api/health" >/dev/null 2>&1; then break; fi
  sleep 2
  if [ "$i" = 90 ]; then echo "后端 180 秒内没有就绪，请查看：docker compose logs backend"; exit 1; fi
done
echo "==> 等待 Flink 作业"
for i in $(seq 1 45); do
  state=$(curl -fsS "http://localhost:${PORT_FLINK_UI}/jobs/overview" 2>/dev/null | grep -o '"state":"RUNNING"' | head -1 || true)
  [ -n "$state" ] && break
  sleep 2
done

cat <<INFO

启动完成。
  实验平台        http://localhost:${PORT_FRONTEND}
  后端接口文档    http://localhost:${PORT_BACKEND}/docs
  EMQX Dashboard  http://localhost:${PORT_EMQX_DASHBOARD}   （admin / ${EMQX_DASHBOARD_PASSWORD}）
  Flink Web UI    http://localhost:${PORT_FLINK_UI}
  MQTT            tcp://localhost:${PORT_MQTT_TCP}   tls://localhost:${PORT_MQTT_TLS}   ws://localhost:${PORT_MQTT_WS}/mqtt

查看状态：bash scripts/status.sh      停止：bash scripts/down.sh
INFO
