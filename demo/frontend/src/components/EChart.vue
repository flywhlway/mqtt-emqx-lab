<script setup lang="ts">
// ECharts 的 Vue 封装：自动跟随容器尺寸与主题切换。option 会与 baseOption 浅合并。
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { baseOption, echarts, type EChartsOption } from '@/lib/chart'
import { useApp } from '@/stores/app'

const props = withDefaults(defineProps<{ option: EChartsOption; height?: number | string; merge?: boolean; ariaLabel?: string }>(), {
  height: 220, merge: true,
})
const el = ref<HTMLDivElement>()
const app = useApp()
let chart: echarts.ECharts | null = null
let ro: ResizeObserver | null = null

function render(notMerge = false) {
  if (!chart) return
  const base = props.merge ? baseOption() : {}
  const opt = props.option as Record<string, any>
  const merged: Record<string, any> = { ...base, ...opt }
  if (props.merge) {
    for (const k of ['grid', 'tooltip', 'legend'] as const) {
      if (opt[k] && !Array.isArray(opt[k])) merged[k] = { ...(base as any)[k], ...opt[k] }
    }
    for (const k of ['xAxis', 'yAxis'] as const) {
      const b = (base as any)[k]
      if (Array.isArray(opt[k])) merged[k] = opt[k].map((a: any) => ({ ...b, ...a, axisLabel: { ...b.axisLabel, ...a.axisLabel } }))
      else if (opt[k]) merged[k] = { ...b, ...opt[k], axisLabel: { ...b.axisLabel, ...opt[k].axisLabel } }
    }
  }
  chart.setOption(merged, { notMerge, lazyUpdate: true })
}

onMounted(() => {
  chart = echarts.init(el.value!)
  render(true)
  ro = new ResizeObserver(() => chart?.resize())
  ro.observe(el.value!)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  chart?.dispose()
  chart = null
})
watch(() => props.option, () => render(false), { deep: false })
watch(() => app.theme, () => requestAnimationFrame(() => render(true)))
defineExpose({ getChart: () => chart })
</script>

<template>
  <div ref="el" class="echart" role="img" :aria-label="ariaLabel ?? '图表'"
    :style="{ height: typeof height === 'number' ? height + 'px' : height }" />
</template>

<style scoped>
.echart {
  width: 100%;
  min-width: 0;
}
</style>
