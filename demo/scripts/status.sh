#!/usr/bin/env bash
# 查看各服务状态和链路上的关键计数
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

docker compose ps -a --format 'table {{.Name}}\t{{.Status}}'
echo
curl -fsS "http://localhost:${PORT_BACKEND}/api/pipeline/stats" | python3 -c '
import json, sys
d = json.load(sys.stdin)
def err(k): return d[k].get("error")
print("EMQX 规则   :", err("emqx") or ", ".join("%s=%d" % (r["id"].replace("iov_", ""), r["matched"]) for r in d["emqx"]["rules"]))
print("Kafka 位点  :", err("kafka") or ", ".join("%s=%d" % (t["topic"].replace("iov.", ""), t["end_offset"]) for t in d["kafka"]["topics"]))
print("消费积压    :", err("kafka") or ", ".join("%s=%d" % (g["group"], g["lag"]) for g in d["kafka"]["groups"]))
print("Flink 作业  :", err("flink") or ", ".join("%s %s 迟到丢弃=%s" % (j["name"], j["state"], j["late_records_dropped"]) for j in d["flink"]["jobs"]) or "没有运行中的作业")
print("ClickHouse  :", err("clickhouse") or ", ".join("%s=%d" % (k, v["rows"]) for k, v in d["clickhouse"]["tables"].items()))
print("近 1 分钟延迟:", err("clickhouse") or d["clickhouse"]["latency_1m"])
' || echo "后端未就绪"
