<script setup lang="ts">
// ClickHouse 落库情况 + 延迟分解。延迟由 ClickHouse 里每行自带的三个时间戳算出：车端采集、Broker 收到、落库。
import { computed } from 'vue'
import { fmtAgo, fmtMs, fmtNum } from '@/lib/format'
import type { PipelineStats } from '@/lib/types'

const props = defineProps<{ stats: PipelineStats }>()
const TABLE_DESC: Record<string, string> = {
  telemetry: '遥测明细（ReplacingMergeTree，按设备 + 采集时间 + 序号去重）',
  telemetry_agg: 'Flink 10 秒窗口聚合结果',
  alerts: '告警（规则引擎 + Flink 两个来源）',
  dtc_events: '故障码事件',
  conn_events: '客户端上下线事件',
}
const tables = computed(() => Object.entries(props.stats.clickhouse.tables).map(([name, t]) => ({ name, ...t })))
const lat = computed(() => props.stats.clickhouse.latency_1m)
const parts = computed(() => {
  const l = lat.value
  const list = [
    { key: 'a', label: '车端 → Broker', hint: '采集到 EMQX 收到：含排队、网络、弱网时延', ms: l.dev_to_broker ?? 0 },
    { key: 'b', label: 'Broker → Kafka', hint: '规则引擎处理并写入 Kafka', ms: l.broker_to_kafka ?? 0 },
    { key: 'c', label: 'Kafka → ClickHouse', hint: 'ClickHouse 的 Kafka 引擎表攒批消费，通常是最大的一段', ms: l.kafka_to_ch ?? 0 },
  ]
  const total = list.reduce((s, x) => s + x.ms, 0)
  return list.map((x) => ({ ...x, pct: total ? (x.ms / total) * 100 : 0 }))
})
const hasLat = computed(() => (lat.value.n ?? 0) > 0)
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>ClickHouse 与延迟分解</h2>
      <span class="xs muted">最近 1 分钟</span>
    </div>
    <div v-if="stats.clickhouse.error" class="panel-body"><div class="note danger">查询 ClickHouse 失败：{{ stats.clickhouse.error }}</div></div>
    <template v-else>
      <div class="panel-body lat">
        <div v-if="!hasLat" class="xs muted">最近 1 分钟没有新落库的遥测，暂时算不出延迟。</div>
        <template v-else>
          <div class="bar" role="img" :aria-label="parts.map((p) => `${p.label} ${p.ms} 毫秒`).join('，')">
            <i v-for="p in parts" :key="p.key" :class="p.key" :style="{ flexGrow: Math.max(p.pct, 2) }" :title="`${p.label}：${p.hint}`" />
          </div>
          <ul class="legend">
            <li v-for="p in parts" :key="p.key" :title="p.hint"><i :class="p.key" /><span class="muted">{{ p.label }}</span><b class="mono">{{ fmtMs(p.ms) }}</b></li>
            <li class="p95"><span class="muted">端到端 P95</span><b class="mono">{{ fmtMs(lat.e2e_p95) }}</b></li>
          </ul>
          <p class="xs muted">三段是平均值，样本 <span class="mono">{{ fmtNum(lat.n) }}</span> 行；P95 是「车端采集 → ClickHouse 落库」整段的 95 分位。补传的数据采集时间早，会把这个数拉高。</p>
        </template>
      </div>
      <div class="table-wrap tables">
        <table class="table">
          <thead><tr><th>表</th><th class="num">行数</th><th class="num">最后写入</th></tr></thead>
          <tbody>
            <tr v-for="t in tables" :key="t.name">
              <td><span class="mono small">iov.{{ t.name }}</span><div class="xs muted">{{ TABLE_DESC[t.name] ?? '' }}</div></td>
              <td class="num mono">{{ fmtNum(t.rows) }}</td>
              <td class="num nowrap">{{ fmtAgo(t.last_ingest_ts) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<style scoped>
.lat {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
.bar {
  display: flex;
  height: 14px;
  border-radius: 4px;
  overflow: hidden;
  gap: 2px;
}
.bar i {
  flex-basis: 0;
  min-width: 6px;
}
i.a {
  background: var(--series-1);
}
i.b {
  background: var(--series-2);
}
i.c {
  background: var(--series-4);
}
.legend {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  font-size: var(--fs-sm);
}
.legend li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.legend i {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}
.legend .p95 {
  margin-left: auto;
}
.tables {
  border-top: 1px solid var(--border);
}
.nowrap {
  white-space: nowrap;
}
</style>
