<script setup lang="ts">
// 规则引擎标签页：左边是现有规则，右边是「写 SQL → 试跑 → 存成规则」的小工作台，下面是连接器与动作。
import { RefreshCw } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import Integrations from './Integrations.vue'
import RuleLab from './RuleLab.vue'
import RuleList from './RuleList.vue'
import { api } from '@/lib/api'
import type { RuleInfo } from '@/lib/types'

const rules = shallowRef<RuleInfo[]>([])
const loading = ref(true)
const error = ref('')
const lab = ref<InstanceType<typeof RuleLab>>()
let timer: number | undefined

async function load() {
  try {
    rules.value = await api.rules()
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}
onMounted(() => {
  load()
  timer = window.setInterval(load, 5000) // 指标每 5 秒刷新一次
})
onBeforeUnmount(() => window.clearInterval(timer))

function useSql(sql: string) {
  lab.value?.loadSql(sql)
}
</script>

<template>
  <div class="rules-layout">
    <section class="panel">
      <div class="panel-head">
        <h2>规则</h2>
        <span class="xs muted">{{ rules.length }} 条，指标每 5 秒刷新</span>
        <span class="spacer" />
        <button class="btn btn-sm btn-ghost btn-icon" type="button" aria-label="立即刷新规则" @click="load"><RefreshCw aria-hidden="true" /></button>
      </div>
      <div v-if="loading" class="empty">正在读取规则…</div>
      <div v-else-if="error && !rules.length" class="panel-body"><div class="note danger">读取规则失败：{{ error }}</div></div>
      <div v-else-if="!rules.length" class="empty">EMQX 里还没有规则。</div>
      <RuleList v-else :rules="rules" @changed="load" @use-sql="useSql" />
    </section>
    <div class="right">
      <RuleLab ref="lab" @created="load" />
      <Integrations />
    </div>
  </div>
</template>

<style scoped>
.rules-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  gap: var(--sp-4);
  align-items: start;
}
.right {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  min-width: 0;
}
@media (max-width: 1180px) {
  .rules-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .rules-layout,
  .right {
    gap: var(--sp-3);
  }
}
</style>
