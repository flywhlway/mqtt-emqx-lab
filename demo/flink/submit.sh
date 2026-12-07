#!/usr/bin/env bash
# 向会话集群提交 SQL 作业；同名作业已在运行时跳过，保证重复执行 up 不会提交出两份作业。
set -euo pipefail
JM="${FLINK_JOBMANAGER:-flink-jobmanager}"
JOB_NAME="iov-pipeline"

for i in $(seq 1 60); do
  if curl -fsS "http://${JM}:8081/overview" >/dev/null 2>&1; then break; fi
  sleep 2
done

running=$(curl -fsS "http://${JM}:8081/jobs/overview" | tr '{' '\n' | grep "\"name\":\"${JOB_NAME}\"" | grep -cE '"state":"(RUNNING|CREATED|RESTARTING|INITIALIZING)"' || true)
if [ "${running}" -gt 0 ]; then
  echo "作业 ${JOB_NAME} 已在运行，跳过提交"
  exit 0
fi

echo "提交 Flink SQL 作业 ${JOB_NAME} ..."
/opt/flink/bin/sql-client.sh \
  -Drest.address="${JM}" -Drest.port=8081 -Dexecution.target=remote \
  -f /opt/flink/jobs/iov_pipeline.sql
echo "提交完成"
