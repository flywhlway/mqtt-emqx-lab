<script setup lang="ts">
// Kafka：各主题的末端位点、写入速率、分区明细，以及消费组积压。
import { fmtNum } from '@/lib/format'
import type { PipelineStats } from '@/lib/types'

defineProps<{ stats: PipelineStats }>()
const TOPIC_DESC: Record<string, string> = {
  'iov.telemetry.raw': '规则引擎写入的遥测明细，按设备 ID 分区',
  'iov.telemetry.agg10s': 'Flink 窗口聚合输出',
  'iov.alerts': '规则引擎与 Flink 的告警',
  'iov.events.dtc': '故障码事件',
  'iov.conn.events': '客户端上下线事件',
}
const share = (end: number, parts: Array<{ end: number }>) => {
  const max = Math.max(...parts.map((p) => p.end), 1)
  return (end / max) * 100
}
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>Kafka</h2>
      <span class="xs muted">主题位点与消费组积压</span>
    </div>
    <div v-if="stats.kafka.error" class="panel-body"><div class="note danger">读取 Kafka 失败：{{ stats.kafka.error }}</div></div>
    <template v-else>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>主题</th><th class="num">末端位点</th><th class="num">条/秒</th><th>各分区位点</th></tr></thead>
          <tbody>
            <tr v-for="t in stats.kafka.topics" :key="t.topic">
              <td><span class="mono small">{{ t.topic }}</span><div class="xs muted">{{ TOPIC_DESC[t.topic] ?? '' }}</div></td>
              <td class="num mono">{{ fmtNum(t.end_offset) }}</td>
              <td :class="['num mono', { live: t.rate > 0 }]">{{ fmtNum(t.rate, 1) }}</td>
              <td>
                <div class="parts">
                  <div v-for="p in t.partitions" :key="p.partition" class="part" :title="`分区 ${p.partition} 末端位点 ${p.end}`">
                    <span class="mono xs faint">p{{ p.partition }}</span>
                    <span class="pbar"><i :style="{ width: share(p.end, t.partitions) + '%' }" /></span>
                    <span class="mono xs">{{ fmtNum(p.end) }}</span>
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="foot xs muted">同一台设备的消息用设备 ID 做分区键，始终落在同一个分区，所以单车有序；分区之间位点不均是正常的。</p>
      <div class="table-wrap groups">
        <table class="table">
          <thead><tr><th>消费组</th><th>用途</th><th class="num">分区</th><th class="num" title="末端位点减去已提交位点">积压 lag</th></tr></thead>
          <tbody>
            <tr v-for="g in stats.kafka.groups" :key="g.group">
              <td class="mono small">{{ g.group }}</td>
              <td class="muted small">{{ g.label }}</td>
              <td class="num mono">{{ g.partitions }}</td>
              <td :class="['num mono', { lagging: g.lag > 200 }]">{{ fmtNum(g.lag) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="foot xs muted">积压是「还没消费的条数」。Flink 按检查点提交位点，所以它的积压会在 0 到几十之间来回跳，不代表处理慢。</p>
    </template>
  </section>
</template>

<style scoped>
.parts {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 150px;
}
.part {
  display: grid;
  grid-template-columns: 18px minmax(40px, 1fr) 48px;
  align-items: center;
  gap: 6px;
}
.part > :last-child {
  text-align: right;
}
.pbar {
  height: 5px;
  border-radius: 3px;
  background: var(--surface-3);
  overflow: hidden;
}
.pbar i {
  display: block;
  height: 100%;
  background: var(--series-2);
}
td.live {
  color: var(--up);
  font-weight: 600;
}
td.lagging {
  color: var(--warn);
  font-weight: 600;
}
.groups {
  border-top: 1px solid var(--border);
}
.foot {
  padding: 8px var(--sp-4) 10px;
  border-top: 1px solid var(--border);
}
@media (max-width: 720px) {
  .foot {
    padding: 8px var(--sp-3);
  }
}
</style>
