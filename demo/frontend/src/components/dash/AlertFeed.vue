<script setup lang="ts">
// 告警流：两个来源并排看——规则引擎逐条判阈值（快），Flink 等窗口关闭才出结果（慢但能看持续性）。
import { OctagonAlert, TriangleAlert } from 'lucide-vue-next'
import { fmtTime } from '@/lib/format'
import type { AlertEvent } from '@/lib/types'
import { useLive } from '@/stores/live'

defineProps<{ alerts: AlertEvent[]; loading: boolean; fromHistory: boolean }>()
const live = useLive()
const SOURCE: Record<string, { label: string; tone: string; hint: string }> = {
  'emqx-rule': { label: '规则引擎 · 即时阈值', tone: 'accent', hint: 'EMQX 规则引擎对每条消息判断阈值，命中立刻产生' },
  flink: { label: 'Flink · 窗口计算', tone: 'qos2', hint: 'Flink 按 10 秒窗口聚合，窗口关闭后才输出' },
}
const nameOf = (id: string) => live.deviceById[id]?.name ?? ''
</script>

<template>
  <section class="panel feed">
    <div class="panel-head">
      <h2>告警流</h2>
      <span class="xs muted">{{ fromHistory ? '实时缓冲为空，先显示 ClickHouse 里的历史记录' : '新的在上' }}</span>
    </div>
    <div class="panel-body flush scroll-y body">
      <div v-if="loading" class="empty">正在读取告警…</div>
      <div v-else-if="!alerts.length" class="empty">
        还没有告警。
        <RouterLink to="/devices">去设备页给一辆车注入「电池过热」或「持续超速」</RouterLink>
      </div>
      <ul v-else class="list">
        <li v-for="a in alerts" :key="a.alert_id">
          <div class="row-wrap top">
            <span :class="['badge', a.severity === 'critical' ? 'danger' : 'warn']">
              <component :is="a.severity === 'critical' ? OctagonAlert : TriangleAlert" :size="12" aria-hidden="true" />{{ a.severity === 'critical' ? '严重' : '警告' }}
            </span>
            <span :class="['badge', SOURCE[a.source]?.tone]" :title="SOURCE[a.source]?.hint">{{ SOURCE[a.source]?.label ?? a.source }}</span>
            <span class="spacer" />
            <span class="mono xs faint">{{ fmtTime(a.alert_ts) }}</span>
          </div>
          <div class="small wrap-any">{{ a.message }}</div>
          <div class="xs muted wrap-any">
            <RouterLink :to="{ path: '/devices', query: { id: a.device_id } }">{{ nameOf(a.device_id) || a.device_id }}</RouterLink>
            <span v-if="nameOf(a.device_id)" class="mono dev-id">{{ a.device_id }}</span> · 规则 <span class="mono">{{ a.rule }}</span>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.body {
  max-height: 340px;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.list li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.list li:last-child {
  border-bottom: none;
}
.top {
  gap: 6px;
}
.dev-id {
  margin-left: 6px;
}
</style>
