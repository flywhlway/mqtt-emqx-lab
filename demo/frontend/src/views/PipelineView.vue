<script setup lang="ts">
// 规则引擎与数据管道：四个标签页，当前标签写在 URL 的 tab 参数里。
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PipeOverview from '@/components/pipeline/PipeOverview.vue'
import QualityTab from '@/components/pipeline/QualityTab.vue'
import RulesTab from '@/components/pipeline/RulesTab.vue'
import TraceTab from '@/components/pipeline/TraceTab.vue'

defineOptions({ name: 'PipelineView' })

const route = useRoute()
const router = useRouter()
const TABS = [
  { key: 'overview', label: '管道总览', lead: '一条遥测从设备出发，依次经过 EMQX 规则引擎、Kafka、Flink，最后落到 ClickHouse。下面每个数字都是从对应组件的管理接口现取的。' },
  { key: 'rules', label: '规则引擎', lead: '规则引擎用 SQL 从消息里筛选、取字段，再交给动作（写 Kafka、重发布、调 Webhook）。可以先试跑 SQL，再存成规则。' },
  { key: 'trace', label: '链路追踪', lead: '挑一条遥测，看它在每一跳的时间戳：车端采集、Broker 收到、写入 Kafka、落库、进入 Flink 窗口。' },
  { key: 'quality', label: '数据质量', lead: '至少一次投递保证不丢，但会重复。这里对照原始行数与去重后的行数，以及补传和迟到的情况。' },
] as const
const tab = computed(() => {
  const q = route.query.tab
  return TABS.find((t) => t.key === q) ?? TABS[0]
})
const setTab = (key: string) => router.replace({ query: key === 'overview' ? {} : { tab: key } })
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div class="seg" role="tablist" aria-label="管道页面分区">
        <button v-for="t in TABS" :key="t.key" type="button" role="tab" :aria-selected="tab.key === t.key" :class="{ active: tab.key === t.key }" @click="setTab(t.key)">{{ t.label }}</button>
      </div>
      <p class="lead">{{ tab.lead }}</p>
    </div>
    <PipeOverview v-if="tab.key === 'overview'" />
    <RulesTab v-else-if="tab.key === 'rules'" />
    <TraceTab v-else-if="tab.key === 'trace'" />
    <QualityTab v-else />
  </div>
</template>

<style scoped>
.page-head {
  align-items: center;
}
.lead {
  flex: 1 1 320px;
}
</style>
