<script setup lang="ts">
// 实时速率曲线：三条线分别取自链路上不同的位置。
import { computed } from 'vue'
import EChart from '@/components/EChart.vue'
import { palette } from '@/lib/chart'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'

const live = useLive()
const app = useApp()
const option = computed(() => {
  void app.theme // 切主题时重新取令牌色
  const p = palette()
  const h = live.history
  const line = (name: string, color: string, data: Array<[number, number]>, area = false) => ({
    name, type: 'line', showSymbol: false, data, lineStyle: { width: area ? 2 : 1.5, color }, itemStyle: { color },
    areaStyle: area ? { color, opacity: 0.1 } : undefined,
  })
  return {
    animation: false,
    grid: { left: 40, right: 12, top: 34, bottom: 24 },
    legend: { left: 0, right: 'auto' },
    yAxis: { minInterval: 1, min: 0 },
    series: [
      line('云端服务实收', p.up, h.map((x) => [x.ts, x.cloudIn]), true),
      line('EMQX 收到', p.series[1], h.map((x) => [x.ts, x.emqxIn])),
      line('EMQX 发出', p.down, h.map((x) => [x.ts, x.emqxOut])),
    ],
  }
})
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>实时速率</h2>
      <span class="xs muted">条/秒，最近 3 分钟</span>
    </div>
    <div class="panel-body">
      <div v-if="live.history.length < 2" class="empty">正在积累数据点，每秒一个…</div>
      <EChart v-else :option="option" :height="220" aria-label="实时速率曲线：云端服务实收、EMQX 收到、EMQX 发出" />
      <p class="xs muted">
        「云端服务实收」是业务服务 svc-backend 订阅上行主题后数到的条数；「EMQX 收到 / 发出」取自 Broker 管理接口，包含所有客户端的消息，所以通常更高。
      </p>
    </div>
  </section>
</template>
