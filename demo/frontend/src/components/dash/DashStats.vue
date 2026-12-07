<script setup lang="ts">
// 指标行：每个数字下面注明它取自链路的哪一跳。
import { computed } from 'vue'
import Sparkline from './Sparkline.vue'
import { usePipeline } from './usePipeline'
import { KIND_LABEL, fmtMs, fmtNum } from '@/lib/format'
import type { DeviceKind } from '@/lib/types'
import { useLive } from '@/stores/live'

defineProps<{ recentAlerts: number }>()
const live = useLive()
const pipeline = usePipeline()

const byKind = computed(() => {
  const out: Array<{ kind: DeviceKind; online: number; total: number }> = []
  for (const kind of ['veh', 'pile', 'sensor'] as DeviceKind[]) {
    const list = live.devices.filter((d) => d.kind === kind)
    if (list.length) out.push({ kind, online: list.filter((d) => d.state === 'online').length, total: list.length })
  }
  return out
})
const rateSeries = computed(() => live.history.slice(-90).map((p) => p.cloudIn))
const lat = computed(() => pipeline.value?.clickhouse.latency_1m)
const alertStat = computed(() => pipeline.value?.alerts)
const ready = computed(() => !!live.tick)
</script>

<template>
  <div class="stats">
    <div class="stat">
      <span class="stat-label">在线设备</span>
      <span class="stat-value">{{ ready ? live.fleet?.states.online ?? 0 : '—' }}<span class="unit">/ {{ live.fleet?.total ?? '—' }}</span></span>
      <span class="stat-sub">
        <template v-for="(k, i) in byKind" :key="k.kind">{{ i ? ' · ' : '' }}{{ KIND_LABEL[k.kind] }} <span class="mono">{{ k.online }}/{{ k.total }}</span></template>
        <template v-if="!byKind.length">模拟器里的设备状态</template>
      </span>
    </div>
    <div class="stat wide">
      <span class="stat-label">上行速率</span>
      <span class="rate-row">
        <span class="stat-value up">{{ ready ? fmtNum(live.cloud.rate_in, 1) : '—' }}<span class="unit">条/秒</span></span>
        <span class="spark-wrap"><Sparkline :values="rateSeries" /></span>
      </span>
      <span class="stat-sub">云端业务服务订阅到的消息，近 90 秒</span>
    </div>
    <div class="stat">
      <span class="stat-label">EMQX 连接 / 会话</span>
      <span class="stat-value">{{ fmtNum(live.emqx.live_connections) }}<span class="unit">/ {{ fmtNum(live.emqx.sessions ?? live.emqx.connections) }}</span></span>
      <span class="stat-sub">{{ live.emqx.error ? `EMQX 管理接口报错：${live.emqx.error}` : '在线连接数 / 会话数（含断开后保留的）' }}</span>
    </div>
    <div class="stat">
      <span class="stat-label">主题 / 订阅</span>
      <span class="stat-value">{{ fmtNum(live.emqx.topics) }}<span class="unit">/ {{ fmtNum(live.emqx.subscriptions) }}</span></span>
      <span class="stat-sub">Broker 路由表里的主题数与订阅数</span>
    </div>
    <div class="stat">
      <span class="stat-label">端到端 P95 延迟</span>
      <span class="stat-value">{{ lat?.e2e_p95 !== undefined ? fmtMs(lat.e2e_p95) : '—' }}</span>
      <span class="stat-sub">车端采集 → ClickHouse 落库<template v-if="lat?.n">，近 1 分钟 <span class="mono">{{ lat.n }}</span> 条</template></span>
    </div>
    <div class="stat">
      <span class="stat-label">离线缓存积压</span>
      <span :class="['stat-value', { warn: (live.fleet?.buffer_len ?? 0) > 0 }]">{{ ready ? fmtNum(live.fleet?.buffer_len) : '—' }}<span class="unit">条</span></span>
      <span class="stat-sub">设备侧断网时攒下、还没补传的</span>
    </div>
    <div class="stat">
      <span class="stat-label">最近告警</span>
      <span :class="['stat-value', { danger: recentAlerts > 0 }]">{{ recentAlerts }}<span class="unit">条 / 10 分钟</span></span>
      <span class="stat-sub">
        <template v-if="alertStat">本次运行累计 <span class="mono">{{ alertStat.total }}</span>，{{ alertStat.suppress_window_s }} 秒内同类去重 <span class="mono">{{ alertStat.suppressed }}</span></template>
        <template v-else>规则引擎阈值 + Flink 窗口</template>
      </span>
    </div>
  </div>
</template>

<style scoped>
.stats {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--sp-3);
}
.stat-value {
  white-space: nowrap;
}
.stat-value.up {
  color: var(--up);
}
.stat-value.warn {
  color: var(--warn);
}
.stat-value.danger {
  color: var(--danger);
}
.rate-row {
  display: flex;
  align-items: flex-end;
  gap: var(--sp-3);
}
.spark-wrap {
  flex: 1;
  min-width: 40px;
  color: var(--up);
  padding-bottom: 3px;
}
/* 七张卡排不满一行时，让带趋势线的那张占两格，正好凑成 4×2 或 2×4 */
@media (max-width: 1500px) {
  .stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .stat.wide {
    grid-column: span 2;
  }
}
@media (max-width: 900px) {
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--sp-2);
  }
  .stat-value {
    white-space: normal;
  }
}
</style>
