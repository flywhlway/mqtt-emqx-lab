<script setup lang="ts">
// 迷你趋势线：纯 SVG，颜色跟随 currentColor。
import { computed } from 'vue'

const props = withDefaults(defineProps<{ values: number[]; width?: number; height?: number }>(), { width: 120, height: 28 })
const path = computed(() => {
  const v = props.values
  if (v.length < 2) return ''
  const max = Math.max(...v, 1)
  const step = props.width / (v.length - 1)
  return v.map((y, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(props.height - 2 - (y / max) * (props.height - 4)).toFixed(1)}`).join('')
})
</script>

<template>
  <svg class="spark" :viewBox="`0 0 ${width} ${height}`" preserveAspectRatio="none" aria-hidden="true">
    <path v-if="path" :d="path" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
  </svg>
</template>

<style scoped>
.spark {
  display: block;
  width: 100%;
  height: 28px;
}
</style>
