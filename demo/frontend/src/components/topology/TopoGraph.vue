<script setup lang="ts">
// 拓扑图本体：内联 SVG。节点可点击、可用键盘聚焦；边上的小点沿消息方向流动，速率越高流得越快，速率为 0 就停住。
import { computed } from 'vue'
import { EDGES, NODES, VIEW, type NodeDef } from './model'
import type { EdgeLive, NodeLive } from './useTopo'

const props = defineProps<{
  nodes: Record<string, NodeLive>
  edges: Record<string, EdgeLive>
  selected: string
  /** 分步讲解时要高亮的节点与边；null 表示不在讲解模式 */
  focusNodes: Set<string> | null
  focusEdges: Set<string> | null
}>()
const emit = defineEmits<{ select: [id: string] }>()

const groups = NODES.filter((n) => n.group)
const leaves = NODES.filter((n) => !n.group)
const STATUS_TEXT_MIN_W = 130

/** 小点走完一个间隔（14px）要多少秒。按速率的对数分档，免得数字每秒微小变化都让动画重启 */
function period(rate: number): number {
  if (rate <= 0) return 0
  const level = Math.round(Math.log2(rate + 1) * 2) / 2
  return +(14 / (16 + level * 13)).toFixed(3)
}
const edgeView = computed(() => EDGES.map((e) => {
  const live = props.edges[e.id] ?? { rate: 0, label: '' }
  const label = live.label
  // 估算标签宽度：等宽字符约 6.4px，中文约 10.6px
  const lw = [...label].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 11 : 6.7), 0) + 12
  return { ...e, rate: live.rate, label, lw, period: period(live.rate), dim: props.focusEdges ? !props.focusEdges.has(e.id) : false }
}))
const dimNode = (n: NodeDef) => (props.focusNodes ? !props.focusNodes.has(n.id) : false)
/** 容器：里面有任何一个子节点被高亮，容器就不变暗 */
function dimGroup(g: NodeDef): boolean {
  if (!props.focusNodes) return false
  if (props.focusNodes.has(g.id)) return false
  return !leaves.some((c) => props.focusNodes!.has(c.id) && c.x >= g.x && c.x + c.w <= g.x + g.w && c.y >= g.y && c.y + c.h <= g.y + g.h)
}
const state = (id: string): NodeLive => props.nodes[id] ?? { status: 'idle', statusText: '等待数据', lines: [] }
const clip = (s: string, w: number) => {
  const max = Math.floor((w - 16) / 6.4)
  let used = 0
  let out = ''
  for (const ch of s) {
    used += ch.charCodeAt(0) > 255 ? 1.7 : 1
    if (used > max) return out + '…'
    out += ch
  }
  return out
}
const aria = (n: NodeDef) => `${n.title}，${state(n.id).statusText}。按回车查看详情`
</script>

<template>
  <svg class="topo" :viewBox="`0 0 ${VIEW.w} ${VIEW.h}`" role="group" aria-label="系统架构拓扑图">
    <defs>
      <marker v-for="d in ['up', 'down', 'query']" :id="`topo-arr-${d}`" :key="d" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6.5" markerHeight="6.5" orient="auto">
        <path d="M0,0.6 L8,4 L0,7.4 z" :class="`mk-${d}`" />
      </marker>
    </defs>

    <!-- 容器：设备组、EMQX -->
    <g v-for="n in groups" :key="n.id" :class="['node group', state(n.id).status, { sel: selected === n.id, dim: dimGroup(n) }]"
      role="button" tabindex="0" :aria-label="aria(n)" :aria-pressed="selected === n.id"
      @click="emit('select', n.id)" @keydown.enter.prevent="emit('select', n.id)" @keydown.space.prevent="emit('select', n.id)">
      <rect class="box" :x="n.x" :y="n.y" :width="n.w" :height="n.h" rx="10" />
      <text class="title" :x="n.x + 12" :y="n.y + 21">{{ n.title }}</text>
      <text class="status" :x="n.x + n.w - 12" :y="n.y + 21" text-anchor="end">{{ state(n.id).statusText }}</text>
    </g>

    <!-- 边 -->
    <g v-for="e in edgeView" :key="e.id" :class="['edge', e.dir, { dim: e.dim }]" :style="{ '--p': e.period + 's' }">
      <path class="base" :d="e.d" :marker-end="`url(#topo-arr-${e.dir})`" />
      <path v-if="e.rate > 0" class="dots" :d="e.d" />
    </g>

    <!-- 节点 -->
    <g v-for="n in leaves" :key="n.id" :class="['node leaf', state(n.id).status, { sel: selected === n.id, dim: dimNode(n), lit: focusNodes?.has(n.id) }]"
      role="button" tabindex="0" :aria-label="aria(n)" :aria-pressed="selected === n.id"
      @click.stop="emit('select', n.id)" @keydown.enter.prevent.stop="emit('select', n.id)" @keydown.space.prevent.stop="emit('select', n.id)">
      <rect class="box" :x="n.x" :y="n.y" :width="n.w" :height="n.h" rx="7" />
      <text class="title" :x="n.x + 10" :y="n.y + 19">{{ n.title }}</text>
      <!-- 状态记号：形状各不相同（圆 / 三角 / 方 / 空心圆），不只靠颜色 -->
      <g class="glyph" :transform="`translate(${n.x + n.w - 12}, ${n.y + 15})`">
        <title>{{ state(n.id).statusText }}</title>
        <circle v-if="state(n.id).status === 'ok'" r="4" />
        <path v-else-if="state(n.id).status === 'warn'" d="M0,-5 L5,4 L-5,4 z" />
        <rect v-else-if="state(n.id).status === 'danger'" x="-4" y="-4" width="8" height="8" />
        <circle v-else class="hollow" r="3.5" />
      </g>
      <text v-if="n.w >= STATUS_TEXT_MIN_W" class="status" :x="n.x + n.w - 21" :y="n.y + 19" text-anchor="end">{{ state(n.id).statusText }}</text>
      <text v-for="(l, i) in state(n.id).lines" :key="i" class="ln" :x="n.x + 10" :y="n.y + 38 + i * 16">{{ clip(l, n.w) }}</text>
    </g>

    <!-- 边上的速率标签，画在最上层 -->
    <template v-for="e in edgeView" :key="`l-${e.id}`">
      <g v-if="e.lx !== undefined && e.label" :class="['elabel', e.dir, { dim: e.dim, still: e.rate <= 0 }]" :transform="`translate(${e.lx}, ${e.ly})`">
        <rect :x="-e.lw / 2" y="-9" :width="e.lw" height="18" rx="9" />
        <text text-anchor="middle" y="3.6">{{ e.label }}</text>
      </g>
    </template>
  </svg>
</template>

<style scoped>
.topo {
  display: block;
  width: 100%;
  height: auto;
  user-select: none;
}
.node {
  cursor: pointer;
  outline: none;
  transition: opacity var(--dur);
}
.box {
  fill: var(--surface-2);
  stroke: var(--border-strong);
  stroke-width: 1;
}
.group .box {
  fill: var(--surface);
  stroke: var(--border);
  stroke-dasharray: 4 3;
}
.node:hover .box {
  stroke: var(--text-3);
}
.node.danger .box {
  stroke: var(--danger);
  fill: var(--danger-soft);
}
.node.warn .box {
  stroke: var(--warn);
}
.node.sel .box,
.node:focus-visible .box {
  stroke: var(--accent);
  stroke-width: 2;
  stroke-dasharray: none;
}
.node.lit .box {
  fill: var(--accent-soft);
  stroke: var(--accent);
}
.node.dim,
.edge.dim,
.elabel.dim {
  opacity: 0.25;
}
.title {
  fill: var(--text);
  font-size: 13px;
  font-weight: 650;
}
.status {
  fill: var(--text-3);
  font-size: 10.5px;
}
.ok .status {
  fill: var(--ok);
}
.warn .status {
  fill: var(--warn);
}
.danger .status {
  fill: var(--danger);
}
.ln {
  fill: var(--text-2);
  font-size: 11.2px;
  font-variant-numeric: tabular-nums;
}
.glyph {
  fill: var(--text-3);
}
.ok .glyph {
  fill: var(--ok);
}
.warn .glyph {
  fill: var(--warn);
}
.danger .glyph {
  fill: var(--danger);
}
.glyph .hollow {
  fill: none;
  stroke: var(--text-3);
  stroke-width: 1.5;
}

/* 边：底线 + 流动的小点 */
.edge {
  --c: var(--up);
  transition: opacity var(--dur);
}
.edge.down {
  --c: var(--down);
}
.edge.query {
  --c: var(--text-3);
}
.base {
  fill: none;
  stroke: var(--c);
  stroke-width: 1.5;
  stroke-opacity: 0.45;
}
.dots {
  fill: none;
  stroke: var(--c);
  stroke-width: 4;
  stroke-linecap: round;
  stroke-dasharray: 0.1 13.9;
  animation: flow var(--p) linear infinite;
}
@keyframes flow {
  from {
    stroke-dashoffset: 14;
  }
  to {
    stroke-dashoffset: 0;
  }
}
.mk-up {
  fill: var(--up);
}
.mk-down {
  fill: var(--down);
}
.mk-query {
  fill: var(--text-3);
}
.elabel rect {
  fill: var(--bg);
  stroke: var(--border-strong);
  stroke-width: 1;
}
.elabel text {
  fill: var(--up);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
}
.elabel.down text {
  fill: var(--down);
}
.elabel.query text,
.elabel.still text {
  fill: var(--text-3);
}
/* 用户要求减少动效时：小点不动，只看数字 */
@media (prefers-reduced-motion: reduce) {
  .dots {
    animation: none;
  }
}
</style>
