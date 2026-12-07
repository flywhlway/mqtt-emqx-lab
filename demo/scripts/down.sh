#!/usr/bin/env bash
# 停止并移除容器与网络，数据卷默认保留（EMQX 配置、Kafka 日志、ClickHouse 数据都还在）。
# 加 --purge 会连数据卷一起删除，执行前要求手动输入确认。
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${1:-}" = "--purge" ]; then
  echo "将删除本项目的数据卷（不可恢复）："
  docker volume ls -q --filter "label=com.docker.compose.project=mqttlab" | sed 's/^/  /'
  read -r -p "确认删除请输入 DELETE：" answer
  if [ "$answer" != "DELETE" ]; then echo "已取消，未删除任何东西。"; exit 1; fi
  docker compose down --volumes
  echo "容器、网络与数据卷已删除。"
else
  docker compose down
  echo "容器与网络已移除，数据卷保留。下次 up.sh 会接着用原来的数据。"
fi
