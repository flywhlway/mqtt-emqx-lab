<script setup lang="ts">
// 单条消息的瀑布图：每行一跳，色条从上一跳的时刻画到这一跳的时刻。
// 各跳间隔差着几个数量级（Broker 内 1 毫秒，落库几百毫秒，窗口输出要几秒），所以横轴用对数刻度。
import { computed, ref, watch } from 'vue'
import { fmtMs, fmtTime } from '@/lib/format'
import type { TraceHop, TraceResult } from '@/lib/types'

const props = defineProps<{ trace: TraceResult }>()
const picked = ref(0)
watch(() => props.trace.trace_id, () => (picked.value = 0))

const total = computed(() => Math.max(1, props.trace.total_ms))
const x = (ms: number) => (Math.log1p(Math.max(0, ms)) / Math.log1p(total.value)) * 100
const GROUP: Record<TraceHop['stage'], 'mqtt' | 'kafka' | 'ch' | 'flink'> = {
  device: 'mqtt', publish: 'mqtt', emqx: 'mqtt', puback: 'mqtt', subscriber: 'mqtt', kafka: 'kafka', clickhouse: 'ch', flink: 'flink',
}
const rows = computed(() => props.trace.hops.map((h, i) => {
  const prev = i ? props.trace.hops[i - 1].offset_ms : 0
  return { ...h, i, from: x(prev), to: x(h.offset_ms), group: GROUP[h.stage] ?? 'mqtt' }
}))
const ticks = computed(() => [1, 10, 100, 1000, 10_000, 60_000].filter((t) => t < total.value).map((t) => ({ t, x: x(t) })).filter((t) => t.x >= 9))
const hop = computed(() => props.trace.hops[picked.value])

const KEY_LABEL: Record<string, string> = {
  topic: '主题', qos: 'QoS', bytes: '载荷字节数', emqx_msg_id: 'EMQX 消息 ID', partition: '分区', offset: '位点', client: '订阅客户端',
  table: '表', copies: '落库行数（大于 1 即有重复）', window_start: '窗口开始', window_end: '窗口结束', msg_count: '窗口内条数', avg_speed: '窗口平均车速',
  replay: '是否补传',
}
function fmtVal(k: string, v: unknown): string {
  if (k === 'window_start' || k === 'window_end') return fmtTime(Number(v))
  if (k === 'replay') return v ? '是（离线缓存补传）' : '否（实时上报）'
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}
</script>

<template>
  <div class="wf">
    <div class="axis" aria-hidden="true">
      <span class="axis-pad" />
      <div class="axis-track">
        <span class="tick" style="left: 0">0</span>
        <span v-for="t in ticks" :key="t.t" class="tick" :style="{ left: t.x + '%' }">{{ fmtMs(t.t) }}</span>
      </div>
      <span class="axis-nums xs faint">相邻耗时 · 距起点</span>
    </div>
    <ol class="hops">
      <li v-for="r in rows" :key="r.i">
        <button type="button" :class="['hop', r.group, { on: picked === r.i }]" :aria-pressed="picked === r.i" @click="picked = r.i">
          <span class="name"><i class="sw" />{{ r.label }}</span>
          <span class="track">
            <i v-for="t in ticks" :key="t.t" class="gl" :style="{ left: t.x + '%' }" />
            <i class="bar" :style="{ left: r.from + '%', width: Math.max(0, r.to - r.from) + '%' }" />
            <i class="pt" :style="{ left: r.to + '%' }" />
          </span>
          <span class="nums mono"><b>{{ r.i ? '+' + fmtMs(r.delta_ms) : '起点' }}</b><span class="faint">{{ fmtMs(r.offset_ms) }}</span></span>
        </button>
      </li>
    </ol>
    <div class="legend xs muted">
      <span><i class="sw mqtt" />MQTT 链路</span><span><i class="sw kafka" />Kafka</span><span><i class="sw ch" />ClickHouse</span><span><i class="sw flink" />Flink</span>
      <span class="faint">横轴为对数刻度</span>
    </div>
    <div v-if="hop" class="detail">
      <div class="row-wrap">
        <b class="small">{{ hop.label }}</b>
        <span class="mono xs muted">{{ fmtTime(hop.ts, true) }}</span>
        <span class="xs muted">距起点 <span class="mono">{{ fmtMs(hop.offset_ms) }}</span>，比上一跳晚 <span class="mono">{{ fmtMs(hop.delta_ms) }}</span></span>
      </div>
      <dl v-if="Object.keys(hop.detail).length" class="kv">
        <template v-for="(v, k) in hop.detail" :key="k"><dt>{{ KEY_LABEL[k] ?? k }}</dt><dd class="mono">{{ fmtVal(String(k), v) }}</dd></template>
      </dl>
      <div v-else class="xs muted">这一跳没有附加信息。</div>
    </div>
  </div>
</template>

<style scoped>
.wf {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  --name-w: 168px;
  --nums-w: 132px;
}
.axis,
.hop {
  display: grid;
  grid-template-columns: var(--name-w) minmax(0, 1fr) var(--nums-w);
  gap: 10px;
  align-items: center;
}
.axis-track {
  position: relative;
  height: 16px;
}
.axis-nums {
  text-align: right;
}
.tick {
  position: absolute;
  transform: translateX(-50%);
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-3);
  white-space: nowrap;
}
.tick:first-child {
  transform: none;
}
.hops {
  list-style: none;
  margin: 0;
  padding: 0;
}
.hop {
  width: 100%;
  min-height: 34px;
  padding: 2px 6px;
  margin: 0 -6px;
  width: calc(100% + 12px);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  text-align: left;
  cursor: pointer;
  font-size: var(--fs-sm);
}
.hop:hover {
  background: var(--surface-2);
}
.hop.on {
  background: var(--accent-soft);
  border-color: var(--accent);
}
.name {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  font-weight: 550;
}
.sw {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  flex: none;
  background: var(--c);
}
.mqtt {
  --c: var(--up);
}
.kafka {
  --c: var(--series-2);
}
.ch {
  --c: var(--series-4);
}
.flink {
  --c: var(--series-5);
}
.track {
  position: relative;
  height: 18px;
}
.gl {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--grid-line);
}
.bar {
  position: absolute;
  top: 6px;
  height: 6px;
  border-radius: 3px;
  background: var(--c);
  opacity: 0.55;
}
.pt {
  position: absolute;
  top: 4px;
  width: 10px;
  height: 10px;
  margin-left: -5px;
  border-radius: 50%;
  background: var(--c);
  border: 2px solid var(--surface);
}
.nums {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  white-space: nowrap;
  font-size: var(--fs-xs);
}
.nums b {
  font-weight: 600;
}
.nums span {
  min-width: 52px;
  text-align: right;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.detail {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: 10px 12px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
@media (max-width: 720px) {
  .wf {
    --name-w: 0px;
    --nums-w: 104px;
  }
  .axis-pad {
    display: none;
  }
  .axis {
    grid-template-columns: minmax(0, 1fr) var(--nums-w);
  }
  .hop {
    grid-template-columns: minmax(0, 1fr) var(--nums-w);
    row-gap: 0;
    padding-top: 6px;
  }
  .name {
    grid-column: 1 / -1;
  }
  .nums span {
    min-width: 44px;
  }
}
</style>
