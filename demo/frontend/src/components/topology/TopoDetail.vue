<script setup lang="ts">
// 节点详情：负责什么、实时指标、配置要点、去哪里动手。
import { ArrowRight } from 'lucide-vue-next'
import { computed } from 'vue'
import { DOCS } from './model'
import type { Metric, NodeLive } from './useTopo'

const props = defineProps<{ detail: string; state?: NodeLive; metrics: Metric[] }>()
const doc = computed(() => DOCS[props.detail])
const TONE: Record<string, string> = { ok: 'ok', warn: 'warn', danger: 'danger', idle: '' }
</script>

<template>
  <section v-if="doc" class="panel" aria-live="polite">
    <div class="panel-head">
      <h2 class="truncate">{{ doc.title }}</h2>
      <span v-if="state" :class="['badge', TONE[state.status]]">{{ state.statusText }}</span>
    </div>
    <div class="panel-body col">
      <p class="small role">{{ doc.role }}</p>
      <div>
        <div class="label">实时指标</div>
        <dl class="kv m">
          <template v-for="m in metrics" :key="m.label"><dt class="wrap-any">{{ m.label }}</dt><dd class="mono">{{ m.value }}</dd></template>
        </dl>
      </div>
      <div>
        <div class="label">配置要点</div>
        <ul class="cfg">
          <li v-for="c in doc.config" :key="c" class="wrap-any">{{ c }}</li>
        </ul>
      </div>
      <div class="links">
        <RouterLink v-for="l in doc.links" :key="l.to + l.label" :to="l.to" class="btn link">{{ l.label }}<ArrowRight aria-hidden="true" /></RouterLink>
      </div>
    </div>
  </section>
  <section v-else class="panel"><div class="empty">点图上的任意一个节点，查看它在链路里负责什么。</div></section>
</template>

<style scoped>
.role {
  line-height: 1.7;
}
.label {
  margin-bottom: 4px;
}
.m {
  grid-template-columns: minmax(0, auto) minmax(0, 1fr);
}
.m dd {
  text-align: right;
}
.cfg {
  margin: 0;
  padding-left: 18px;
  font-size: var(--fs-sm);
  color: var(--text-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.links {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.link {
  justify-content: space-between;
  white-space: normal;
  text-align: left;
  padding-top: 6px;
  padding-bottom: 6px;
  height: auto;
}
.link:hover {
  text-decoration: none;
}
</style>
