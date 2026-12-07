<script setup lang="ts">
// 两步确认按钮：第一次点击进入确认态，4 秒内再点一次才真正执行；不点会自动恢复原状。
import { onBeforeUnmount, ref } from 'vue'

const props = withDefaults(defineProps<{
  label: string
  confirmLabel?: string
  tone?: 'danger' | 'warn'
  small?: boolean
  disabled?: boolean
  title?: string
}>(), { tone: 'danger' })
const emit = defineEmits<{ confirm: [] }>()
const armed = ref(false)
let timer: number | undefined

function cancel() {
  armed.value = false
  window.clearTimeout(timer)
}
function click() {
  if (!armed.value) {
    armed.value = true
    timer = window.setTimeout(() => (armed.value = false), 4000)
    return
  }
  cancel()
  emit('confirm')
}
onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<template>
  <span class="confirm">
    <button type="button" :class="['btn', armed ? `btn-${props.tone}` : '', { 'btn-sm': small }]" :disabled="disabled" :title="title" @click="click">
      <slot />{{ armed ? (confirmLabel ?? `确认${label}`) : label }}
    </button>
    <button v-if="armed" type="button" :class="['btn btn-ghost', { 'btn-sm': small }]" @click="cancel">取消</button>
  </span>
</template>

<style scoped>
.confirm {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
</style>
