<script setup lang="ts">
// 架构拓扑：整套系统画在一张图上。边上的数字是真实速率，节点颜色和文字是真实健康状态。
// 选中的节点、讲解模式和步骤都在 URL 里，方便把某一步的链接发给别人。
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TopoDetail from '@/components/topology/TopoDetail.vue'
import TopoGraph from '@/components/topology/TopoGraph.vue'
import TopoTour from '@/components/topology/TopoTour.vue'
import { NODES, TOURS, VIEW } from '@/components/topology/model'
import { useTopo } from '@/components/topology/useTopo'

defineOptions({ name: 'TopologyView' })

const route = useRoute()
const router = useRouter()
const { nodes, edges, metrics } = useTopo()

const selected = computed(() => {
  const q = typeof route.query.node === 'string' ? route.query.node : ''
  return NODES.some((n) => n.id === q) ? q : 'emqx'
})
const selectedDef = computed(() => NODES.find((n) => n.id === selected.value)!)
const tour = computed(() => TOURS.find((t) => t.key === route.query.tour) ?? null)
const step = computed(() => {
  const n = Number(route.query.step ?? 1) - 1
  return tour.value ? Math.min(tour.value.steps.length - 1, Math.max(0, Number.isFinite(n) ? n : 0)) : 0
})
const focusNodes = computed(() => (tour.value ? new Set(tour.value.steps[step.value].nodes) : null))
const focusEdges = computed(() => (tour.value ? new Set(tour.value.steps[step.value].edges) : null))

const patch = (q: Record<string, string | undefined>) => router.replace({ query: { ...route.query, ...q } })
const select = (id: string) => patch({ node: id })
const setTour = (key: string) => patch({ tour: key || undefined, step: key ? '1' : undefined })
const setStep = (n: number) => patch({ step: String(n + 1) })

// 窄屏上拓扑图要横向滚动；讲解换步时把高亮的节点滚到可见范围内
const scroller = ref<HTMLDivElement>()
watch([() => tour.value?.key, step], async () => {
  await nextTick()
  const el = scroller.value
  if (!el || !focusNodes.value || el.scrollWidth <= el.clientWidth) return
  const lit = NODES.filter((n) => focusNodes.value!.has(n.id))
  if (!lit.length) return
  const scale = el.scrollWidth / VIEW.w
  const left = Math.min(...lit.map((n) => n.x)) * scale
  const right = Math.max(...lit.map((n) => n.x + n.w)) * scale
  // 高亮范围比屏幕窄就居中，否则对齐左边
  const target = right - left <= el.clientWidth ? (left + right) / 2 - el.clientWidth / 2 : left - 12
  el.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
}, { immediate: true })
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div class="seg" role="group" aria-label="查看方式">
        <button type="button" :aria-pressed="!tour" @click="setTour('')">自由查看</button>
        <button v-for="t in TOURS" :key="t.key" type="button" :aria-pressed="tour?.key === t.key" @click="setTour(t.key)">{{ t.label }}</button>
      </div>
      <p class="lead">点任意节点看它负责什么；选一条「之旅」则按步骤高亮消息经过的节点和边。边上的数字是此刻的真实速率。</p>
    </div>

    <div class="layout">
      <section class="panel graph-panel">
        <div class="legend xs">
          <span><i class="ln up" />上行：设备 → 云</span>
          <span><i class="ln down" />下行：云 → 设备</span>
          <span><i class="ln query" />查询与推送</span>
          <span class="sep" />
          <span><svg viewBox="-6 -6 12 12" class="g ok"><circle r="4" /></svg>正常</span>
          <span><svg viewBox="-6 -6 12 12" class="g warn"><path d="M0,-5 L5,4 L-5,4 z" /></svg>注意</span>
          <span><svg viewBox="-6 -6 12 12" class="g danger"><rect x="-4" y="-4" width="8" height="8" /></svg>异常</span>
          <span class="muted hint">边上的数字单位是条/秒；小点流得越快速率越高，停住表示当前没有消息</span>
        </div>
        <p class="swipe xs muted">图比屏幕宽，可以左右滑动查看。</p>
        <div ref="scroller" class="scroll" tabindex="0" role="region" aria-label="拓扑图，可横向滚动">
          <TopoGraph :nodes="nodes" :edges="edges" :selected="selected" :focus-nodes="focusNodes" :focus-edges="focusEdges" @select="select" />
        </div>
        <TopoTour v-if="tour" :tour="tour" :step="step" @update:step="setStep" />
        <p v-else class="foot xs muted">
          设备、故障注入代理、云端业务服务、后端 API 在同一个后端进程里；EMQX、Kafka、Flink、ClickHouse 各是一个容器。琥珀色的三段是下行指令路径，平时空闲，在设备页下发指令时才会流动。
        </p>
      </section>
      <TopoDetail :detail="selectedDef.detail" :state="nodes[selectedDef.id]" :metrics="metrics(selectedDef.detail)" />
    </div>
  </div>
</template>

<style scoped>
.page-head {
  align-items: center;
}
.lead {
  flex: 1 1 320px;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 310px;
  gap: var(--sp-4);
  align-items: start;
}
.graph-panel {
  overflow: hidden;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  padding: 9px var(--sp-4);
  border-bottom: 1px solid var(--border);
  color: var(--text-2);
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.legend .hint {
  white-space: normal;
}
.legend .sep {
  width: 1px;
  height: 12px;
  background: var(--border-strong);
}
.ln {
  width: 18px;
  height: 0;
  border-top: 2px solid var(--up);
}
.ln.down {
  border-top-color: var(--down);
}
.ln.query {
  border-top-color: var(--text-3);
}
.g {
  width: 12px;
  height: 12px;
}
.g.ok {
  fill: var(--ok);
}
.g.warn {
  fill: var(--warn);
}
.g.danger {
  fill: var(--danger);
}
.scroll {
  overflow-x: auto;
  padding: var(--sp-2);
}
.scroll :deep(svg) {
  min-width: 780px;
}
.swipe {
  display: none;
  padding: 6px var(--sp-3) 0;
}
.foot {
  padding: 9px var(--sp-4) 11px;
  border-top: 1px solid var(--border);
}
@media (max-width: 1180px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .layout {
    gap: var(--sp-3);
  }
  .legend,
  .foot {
    padding-left: var(--sp-3);
    padding-right: var(--sp-3);
  }
  .legend .sep {
    display: none;
  }
}
@media (max-width: 860px) {
  .swipe {
    display: block;
  }
}
</style>
