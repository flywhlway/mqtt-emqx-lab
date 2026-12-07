<script setup lang="ts">
// 报文时序图：把真实抓到的报文按时间顺序画在「客户端 ↔ EMQX」的生命线之间。
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { fmtTime } from '@/lib/format'
import type { WirePacket } from '@/lib/mqttx'

const props = withDefaults(defineProps<{
  packets: WirePacket[]
  /** 客户端参与者的显示顺序；第一个画在 EMQX 左边，其余画在右边。不传则按出现顺序 */
  participants?: string[]
  selected?: number | null
  maxRows?: number
  height?: number
  /** 是否隐藏心跳报文 */
  hidePing?: boolean
  autoScroll?: boolean
}>(), { maxRows: 240, height: 360, hidePing: false, autoScroll: true })
const emit = defineEmits<{ select: [packet: WirePacket] }>()

const wrap = ref<HTMLDivElement>()
const width = ref(640)
const box = ref<HTMLDivElement>()
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver((es) => (width.value = Math.max(300, es[0].contentRect.width)))
  ro.observe(box.value!)
})
onBeforeUnmount(() => ro?.disconnect())

const rows = computed(() => {
  const list = props.hidePing ? props.packets.filter((p) => p.type !== 'PINGREQ' && p.type !== 'PINGRESP') : props.packets
  return list.slice(-props.maxRows)
})
const clients = computed(() => {
  const seen = props.participants ? [...props.participants] : []
  for (const p of rows.value) if (!seen.includes(p.client)) seen.push(p.client)
  return seen
})
const BROKER = 'EMQX'
const lanes = computed(() => {
  const c = clients.value
  if (c.length === 0) return [BROKER]
  return [c[0], BROKER, ...c.slice(1)]
})
const ROW = 32
const HEAD = 34
const laneX = computed(() => {
  const n = lanes.value.length
  const pad = Math.min(90, width.value / (n * 2))
  const span = n > 1 ? (width.value - pad * 2) / (n - 1) : 0
  return Object.fromEntries(lanes.value.map((l, i) => [l, n === 1 ? width.value / 2 : pad + span * i]))
})
const bodyH = computed(() => rows.value.length * ROW + 12)

function tone(p: WirePacket): string {
  if ((p.reasonCode ?? 0) >= 0x80 || p.error) return 'var(--danger)'
  switch (p.type) {
    case 'PUBLISH': return `var(--qos${p.qos ?? 0})`
    case 'PUBACK': return 'var(--qos1)'
    case 'PUBREC': case 'PUBREL': case 'PUBCOMP': return 'var(--qos2)'
    case 'SUBSCRIBE': case 'SUBACK': case 'UNSUBSCRIBE': case 'UNSUBACK': return 'var(--accent)'
    case 'PINGREQ': case 'PINGRESP': return 'var(--text-3)'
    default: return 'var(--text-2)'
  }
}
function label(p: WirePacket): string {
  const max = Math.max(18, Math.floor((width.value / Math.max(2, lanes.value.length - 0.4)) / 7.2))
  return p.summary.length > max ? p.summary.slice(0, max - 1) + '…' : p.summary
}

watch(() => rows.value.length, async () => {
  if (!props.autoScroll) return
  await nextTick()
  if (wrap.value) wrap.value.scrollTop = wrap.value.scrollHeight
})
</script>

<template>
  <div ref="box" class="seq-box">
    <div v-if="rows.length === 0" ref="wrap" class="empty">还没有报文。连接或发布一条消息，这里会按时间顺序画出真实收发的每个 MQTT 报文。</div>
    <template v-else>
      <svg class="seq-head" :width="width" :height="HEAD" :viewBox="`0 0 ${width} ${HEAD}`" aria-hidden="true">
        <g v-for="l in lanes" :key="l">
          <rect :x="laneX[l] - 46" y="4" width="92" height="22" rx="5" :class="['lane-box', { broker: l === BROKER }]" />
          <text :x="laneX[l]" y="19" text-anchor="middle" :class="['lane-label', { broker: l === BROKER }]">
            {{ l.length > 11 ? l.slice(0, 10) + '…' : l }}
          </text>
        </g>
      </svg>
      <div ref="wrap" class="seq" :style="{ maxHeight: height - HEAD + 'px' }">
        <svg :width="width" :height="bodyH" :viewBox="`0 0 ${width} ${bodyH}`" role="img" aria-label="MQTT 报文时序图">
          <defs>
            <marker id="seq-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill="context-stroke" />
            </marker>
          </defs>
          <line v-for="l in lanes" :key="l" :x1="laneX[l]" :x2="laneX[l]" y1="0" :y2="bodyH" class="lifeline" />
          <g v-for="(p, i) in rows" :key="p.seq" class="msg" :class="{ sel: p.seq === selected }" tabindex="0" role="button"
            :aria-label="`${p.dir === 'out' ? p.client + ' 发往 EMQX' : 'EMQX 发往 ' + p.client}：${p.summary}`"
            @click="emit('select', p)" @keydown.enter="emit('select', p)">
            <rect x="0" :y="i * ROW" :width="width" :height="ROW" class="hit" />
            <text x="4" :y="i * ROW + 21" class="ts">{{ fmtTime(p.ts, true).slice(3) }}</text>
            <line :x1="p.dir === 'out' ? laneX[p.client] : laneX[BROKER]" :x2="p.dir === 'out' ? laneX[BROKER] : laneX[p.client]"
              :y1="i * ROW + 23" :y2="i * ROW + 23" :stroke="tone(p)" stroke-width="1.6"
              :stroke-dasharray="p.dup ? '5 3' : undefined" marker-end="url(#seq-arrow)" />
            <text :x="(laneX[p.client] + laneX[BROKER]) / 2" :y="i * ROW + 17" text-anchor="middle" class="msg-label" :fill="tone(p)">
              {{ label(p) }}
            </text>
          </g>
        </svg>
      </div>
    </template>
  </div>
</template>

<style scoped>
.seq-box {
  width: 100%;
  min-width: 0;
  overflow: hidden;
}
.seq {
  overflow-y: auto;
  overflow-x: hidden;
}
.seq-head {
  border-bottom: 1px solid var(--border);
}
svg {
  display: block;
}
.lifeline {
  stroke: var(--border-strong);
  stroke-dasharray: 3 4;
}
.lane-box {
  fill: var(--surface-2);
  stroke: var(--border-strong);
}
.lane-box.broker {
  fill: var(--accent-soft);
  stroke: var(--accent);
}
.lane-label {
  font-size: 11.5px;
  fill: var(--text);
  font-weight: 600;
}
.lane-label.broker {
  fill: var(--accent);
}
.msg {
  cursor: pointer;
  outline: none;
}
.msg .hit {
  fill: transparent;
}
.msg:hover .hit,
.msg:focus-visible .hit {
  fill: var(--surface-2);
}
.msg.sel .hit {
  fill: var(--accent-soft);
}
.msg-label {
  font-family: var(--font-mono);
  font-size: 11px;
}
.ts {
  font-family: var(--font-mono);
  font-size: 9.5px;
  fill: var(--text-3);
}
</style>
