<script setup lang="ts">
// CAN 帧：车端把原始帧批量上报到 up/can，云端订阅者按 DBC 解出信号。每 3 秒取一次云端最近收到的那一批。
import { onBeforeUnmount, ref, watch } from 'vue'
import { api } from '@/lib/api'
import { fmtBytes, fmtTime } from '@/lib/format'
import { useApp } from '@/stores/app'

const props = defineProps<{ deviceId: string }>()
const app = useApp()
type CanBatch = Awaited<ReturnType<typeof api.canFrames>>
const batch = ref<CanBatch | null>(null)
const error = ref('')
const loading = ref(true)
let timer: number | undefined

async function load() {
  const id = props.deviceId
  try {
    const r = await api.canFrames(id)
    if (id !== props.deviceId) return
    batch.value = r
    error.value = ''
  } catch (e) {
    if (id === props.deviceId) error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}
watch(() => props.deviceId, () => {
  batch.value = null
  loading.value = true
  window.clearInterval(timer)
  load()
  timer = window.setInterval(load, 3000)
}, { immediate: true })
onBeforeUnmount(() => window.clearInterval(timer))

/** 把 16 位十六进制串按字节分组显示 */
const hexBytes = (d: string) => d.match(/.{1,2}/g)?.join(' ') ?? d
function frameName(id: string): string {
  const n = Number.parseInt(id, 16)
  return app.meta?.dbc.find((m) => m.id === n)?.name ?? ''
}
function unitOf(id: string, signal: string): string {
  const n = Number.parseInt(id, 16)
  return app.meta?.dbc.find((m) => m.id === n)?.signals.find((s) => s.name === signal)?.unit ?? ''
}
</script>

<template>
  <div class="col">
    <div v-if="loading" class="empty">正在读取云端最近收到的 CAN 帧…</div>
    <div v-else-if="error && !batch" class="note warn">云端还没有这台车的 CAN 帧：{{ error }}</div>
    <div v-else-if="!batch?.frames?.length" class="empty">云端还没收到这台车的 CAN 帧。车辆在线时每隔几秒上报一批。</div>
    <template v-else>
      <div class="xs muted wrap-any">
        最近一批：<span class="mono">{{ fmtTime(batch.ts, true) }}</span> · {{ batch.frames.length }} 帧 · <span class="mono">{{ fmtBytes(batch.bytes) }}</span>
        · 主题 <span class="mono">{{ batch.topic }}</span>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>帧 ID</th><th>数据（8 字节，十六进制）</th><th>按 DBC 解出的信号</th></tr></thead>
          <tbody>
            <tr v-for="f in batch.frames" :key="f.id">
              <td><span class="mono">{{ f.id }}</span><div class="xs faint">{{ frameName(f.id) }}</div></td>
              <td class="mono hex">{{ hexBytes(f.d) }}</td>
              <td>
                <div v-for="(v, k) in f.signals" :key="k" class="sig"><span class="muted">{{ k }}</span> <b class="mono">{{ v }}</b> <span class="xs faint">{{ unitOf(f.id, String(k)) }}</span></div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="xs muted">信号值 = 原始值 × 系数 + 偏移，字节位置与系数来自 DBC 定义。CAN 帧用 QoS 0 上报：量大、单帧价值低，丢几帧可以接受。</p>
    </template>
  </div>
</template>

<style scoped>
.hex {
  white-space: nowrap;
  letter-spacing: 0.02em;
}
.sig {
  white-space: nowrap;
  font-size: var(--fs-sm);
}
</style>
