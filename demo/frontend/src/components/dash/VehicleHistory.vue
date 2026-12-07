<script setup lang="ts">
// 选中车辆的历史曲线：数据来自 ClickHouse 的 telemetry 表——也就是真正走完 设备→EMQX→Kafka→ClickHouse 的那些行。
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import EChart from '@/components/EChart.vue'
import { api } from '@/lib/api'
import { palette } from '@/lib/chart'
import { fmtMs } from '@/lib/format'
import { useApp } from '@/stores/app'

const props = defineProps<{ deviceId: string; name: string }>()
const app = useApp()
type Row = Awaited<ReturnType<typeof api.telemetryHistory>>[number]
const rows = shallowRef<Row[]>([])
const loading = ref(true)
const error = ref('')
let timer: number | undefined

async function load() {
  const id = props.deviceId
  if (!id) return
  try {
    const r = await api.telemetryHistory(id, 5)
    if (id !== props.deviceId) return
    rows.value = [...r].sort((a, b) => a.ts - b.ts)
    error.value = ''
  } catch (e) {
    if (id === props.deviceId) error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}
watch(() => props.deviceId, () => {
  rows.value = []
  loading.value = true
  window.clearInterval(timer)
  load()
  timer = window.setInterval(load, 3000)
}, { immediate: true })
onBeforeUnmount(() => window.clearInterval(timer))

const latency = computed(() => {
  const v = rows.value.filter((r) => !r.replay).map((r) => r.e2e_ms).sort((a, b) => a - b)
  if (!v.length) return null
  return { last: rows.value[rows.value.length - 1].e2e_ms, p95: v[Math.min(v.length - 1, Math.floor(v.length * 0.95))] }
})
const replayed = computed(() => rows.value.filter((r) => r.replay).length)

const option = computed(() => {
  void app.theme
  const p = palette()
  const line = (name: string, color: string, key: 'speed' | 'soc' | 'battery_temp') => ({
    name, type: 'line', showSymbol: false, lineStyle: { width: 1.5, color }, itemStyle: { color }, data: rows.value.map((r) => [r.ts, r[key]]),
  })
  return {
    animation: false,
    grid: { left: 40, right: 12, top: 34, bottom: 24 },
    legend: { left: 0, right: 'auto' },
    yAxis: { min: 0 },
    series: [line('车速 km/h', p.series[0], 'speed'), line('SOC %', p.series[1], 'soc'), line('电池温度 ℃', p.series[4], 'battery_temp')],
  }
})
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2 class="truncate">{{ name || '车辆' }} 历史曲线</h2>
      <span class="badge info">来自 ClickHouse</span>
    </div>
    <div class="panel-body">
      <div v-if="!deviceId" class="empty">在态势图上选一辆车。</div>
      <div v-else-if="loading" class="empty">正在查询 ClickHouse…</div>
      <div v-else-if="error && !rows.length" class="note danger">查询失败：{{ error }}</div>
      <div v-else-if="rows.length < 2" class="empty">ClickHouse 里最近 5 分钟还没有这辆车的数据。数据要先经 EMQX 规则引擎写入 Kafka 再落库。</div>
      <EChart v-else :option="option" :height="220" :aria-label="`${name} 最近 5 分钟的车速、SOC、电池温度`" />
      <p class="xs muted">
        最近 5 分钟、<span class="mono">{{ rows.length }}</span> 行，每 3 秒重新查询。这些行已走完 设备 → EMQX → Kafka → ClickHouse。
        <template v-if="latency">
          这辆车的端到端延迟：最新 <b class="mono">{{ fmtMs(latency.last) }}</b>，P95 <b class="mono">{{ fmtMs(latency.p95) }}</b>。
        </template>
        <template v-if="replayed">其中 <span class="mono">{{ replayed }}</span> 行是断网恢复后补传的（不计入延迟）。</template>
      </p>
    </div>
  </section>
</template>
