<script setup lang="ts">
// 设备详情：头部是启停与删除，中间按标签切换操作区，底部事件时间线常驻——注入故障后直接往下看反应。
import { Play, Square, Trash2, X } from 'lucide-vue-next'
import { computed } from 'vue'
import ConfirmButton from './ConfirmButton.vue'
import DeviceCan from './DeviceCan.vue'
import DeviceCommands from './DeviceCommands.vue'
import DeviceConfig from './DeviceConfig.vue'
import DeviceFaults from './DeviceFaults.vue'
import DeviceSample from './DeviceSample.vue'
import DeviceTimeline from './DeviceTimeline.vue'
import { api } from '@/lib/api'
import { KIND_LABEL, STATE_LABEL, STATE_TONE, fmtAgo } from '@/lib/format'
import type { DeviceSnapshot, Shadow } from '@/lib/types'
import { useApp } from '@/stores/app'

const props = defineProps<{ device: DeviceSnapshot; shadow?: Shadow; tab: string }>()
const emit = defineEmits<{ close: []; 'update:tab': [tab: string]; removed: [] }>()
const app = useApp()

const tabs = computed(() => [
  { key: 'sample', label: '实时采样' },
  { key: 'faults', label: '故障注入' },
  { key: 'cmd', label: '指令与 OTA' },
  { key: 'config', label: '连接参数' },
  ...(props.device.kind === 'veh' ? [{ key: 'can', label: 'CAN 帧' }] : []),
])
const active = computed(() => (tabs.value.some((t) => t.key === props.tab) ? props.tab : 'sample'))
const cloudText = computed(() => {
  const s = props.shadow
  if (!s || s.online === null) return '云端：未知'
  return s.online ? '云端：在线' : '云端：离线'
})

const start = () => app.run(() => api.startDevice(props.device.device_id), '已启动，正在连接 Broker')
const stop = () => app.run(() => api.stopDevice(props.device.device_id), '已停止：设备先发布 offline 状态再正常断开')
async function remove() {
  const r = await app.run(() => api.removeDevice(props.device.device_id), `已删除 ${props.device.name}`)
  if (r !== undefined) emit('removed')
}
</script>

<template>
  <section class="panel detail" :aria-label="`${device.name} 详情`">
    <header class="head">
      <div class="head-main">
        <div class="row">
          <h2 class="truncate">{{ device.name }}</h2>
          <span :class="['badge', STATE_TONE[device.state]]">{{ STATE_LABEL[device.state] }}</span>
          <span :class="['badge', shadow?.online ? 'ok' : shadow?.online === false ? 'danger' : '']" title="云端订阅者从 up/status 主题看到的状态">{{ cloudText }}</span>
        </div>
        <div class="xs muted wrap-any">
          <span class="mono">{{ device.device_id }}</span> · {{ KIND_LABEL[device.kind] }} · 租户 <span class="mono">{{ device.tenant }}</span>
          <template v-if="device.state === 'online' && device.connected_at"> · {{ fmtAgo(device.connected_at) }}连上</template>
        </div>
        <div v-if="device.last_error && device.state !== 'online'" class="xs err wrap-any">最近错误：{{ device.last_error }}</div>
      </div>
      <button class="btn btn-ghost btn-icon" type="button" aria-label="关闭详情" @click="emit('close')"><X aria-hidden="true" /></button>
    </header>
    <div class="actions row-wrap">
      <button v-if="device.state === 'stopped'" class="btn btn-sm btn-primary" type="button" @click="start"><Play aria-hidden="true" />启动</button>
      <button v-else class="btn btn-sm" type="button" @click="stop"><Square aria-hidden="true" />停止</button>
      <span class="spacer" />
      <ConfirmButton label="删除设备" confirm-label="确认删除，不可恢复" small @confirm="remove"><Trash2 aria-hidden="true" /></ConfirmButton>
    </div>

    <div class="tabs">
      <div class="seg" role="tablist" aria-label="设备详情分区">
        <button v-for="t in tabs" :key="t.key" type="button" role="tab" :aria-selected="active === t.key" :class="{ active: active === t.key }" @click="emit('update:tab', t.key)">{{ t.label }}</button>
      </div>
    </div>
    <div class="tab-body">
      <DeviceSample v-if="active === 'sample'" :device="device" :shadow="shadow" />
      <DeviceFaults v-else-if="active === 'faults'" :device="device" />
      <DeviceCommands v-else-if="active === 'cmd'" :device="device" :shadow="shadow" />
      <DeviceConfig v-else-if="active === 'config'" :device="device" />
      <DeviceCan v-else-if="active === 'can'" :device-id="device.device_id" />
    </div>

    <div class="tl">
      <div class="tl-head"><h3>事件时间线</h3><span class="xs muted">设备侧状态变化与云端看到的上下线，新的在上</span></div>
      <DeviceTimeline :device-id="device.device_id" />
    </div>
  </section>
</template>

<style scoped>
.detail {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.head {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-2);
  padding: 12px 8px 8px var(--sp-4);
}
.head-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.head h2 {
  font-size: var(--fs-lg);
  font-weight: 650;
}
.err {
  color: var(--danger);
}
.actions {
  padding: 0 var(--sp-4) 10px;
  border-bottom: 1px solid var(--border);
}
.tabs {
  padding: 10px var(--sp-4) 0;
}
.tab-body {
  padding: var(--sp-3) var(--sp-4) var(--sp-4);
}
.tl {
  border-top: 1px solid var(--border);
  padding: 10px var(--sp-4) var(--sp-3);
}
.tl-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin-bottom: 4px;
}
.tl-head h3 {
  font-size: var(--fs-md);
  font-weight: 600;
}
</style>
