<script setup lang="ts">
// 事件时间线：设备侧事件（sim：状态变化、故障注入）与云端视角（status：经 MQTT 看到的上下线及原因）合并，新的在上。
import { Cloud, Cpu } from 'lucide-vue-next'
import { onBeforeUnmount, ref, watch } from 'vue'
import { api } from '@/lib/api'
import { FAULT_LABEL, STATE_LABEL, fmtTime } from '@/lib/format'
import { useLive } from '@/stores/live'

const props = defineProps<{ deviceId: string }>()
const live = useLive()

interface Item {
  key: string
  ts: number
  side: 'device' | 'cloud'
  tone: '' | 'ok' | 'warn' | 'danger' | 'info'
  text: string
  detail?: string
}
const items = ref<Item[]>([])
const loading = ref(true)
let n = 0

const STATUS_REASON: Record<string, string> = {
  connected: '收到 online 状态消息（设备上线后发布，保留消息）',
  shutdown: '收到 offline：设备主动下线，先发状态再断开',
  lost: '收到遗嘱消息：连接异常中断，Broker 代设备发布 offline',
}

function fromSim(e: any): Item {
  if (e.event === 'fault') {
    return { key: `s${n++}`, ts: e.ts, side: 'device', tone: 'warn', text: `注入故障：${FAULT_LABEL[e.fault] ?? e.fault}`, detail: e.duration_s ? `持续 ${e.duration_s} 秒` : undefined }
  }
  const tone = e.state === 'online' ? 'ok' : e.state === 'backoff' ? 'warn' : e.state === 'connecting' ? 'info' : ''
  let detail = ''
  if (e.state === 'backoff') detail = `第 ${e.attempt} 次重试，${Number(e.retry_in_s ?? 0).toFixed(1)} 秒后再连`
  else if (e.state === 'online' && e.session_present !== null && e.session_present !== undefined) detail = e.session_present ? 'Session Present = 1，Broker 还留着旧会话' : 'Session Present = 0，这是一个新会话'
  if (e.error) detail = detail ? `${detail}；${e.error}` : e.error
  return { key: `s${n++}`, ts: e.ts, side: 'device', tone, text: `状态变为「${STATE_LABEL[e.state] ?? e.state}」`, detail: detail || undefined }
}
function fromStatus(e: any): Item {
  return {
    key: `c${n++}`, ts: e.ts, side: 'cloud', tone: e.online ? 'ok' : e.reason === 'lost' ? 'danger' : '',
    text: e.online ? '云端看到：上线' : '云端看到：离线', detail: STATUS_REASON[e.reason] ?? (e.reason ? `原因：${e.reason}` : undefined),
  }
}
function push(it: Item) {
  items.value = [it, ...items.value].slice(0, 80)
}

let offSim: (() => void) | undefined
let offStatus: (() => void) | undefined
async function init() {
  const id = props.deviceId
  items.value = []
  loading.value = true
  offSim?.()
  offStatus?.()
  offSim = live.on('sim', (e: any) => e.device_id === props.deviceId && push(fromSim(e)))
  offStatus = live.on('status', (e: any) => e.device_id === props.deviceId && push(fromStatus(e)))
  try {
    // 首屏补上进入页面之前已经发生的事件
    const [sim, status] = await Promise.all([api.events('sim', 200), api.events('status', 200)])
    if (id !== props.deviceId) return
    const seen = new Set(items.value.map((i) => `${i.side}${i.ts}${i.text}`))
    const old = [...sim.filter((e) => e.device_id === id).map(fromSim), ...status.filter((e) => e.device_id === id).map(fromStatus)]
      .filter((i) => !seen.has(`${i.side}${i.ts}${i.text}`))
    items.value = [...items.value, ...old].sort((a, b) => b.ts - a.ts).slice(0, 80)
  } catch {
    /* 历史事件取不到不影响实时部分 */
  } finally {
    loading.value = false
  }
}
watch(() => props.deviceId, init, { immediate: true })
onBeforeUnmount(() => {
  offSim?.()
  offStatus?.()
})
</script>

<template>
  <div>
    <div v-if="!items.length" class="empty">{{ loading ? '正在读取事件…' : '还没有事件。试试「故障注入」里的掐线或进隧道。' }}</div>
    <ol v-else class="timeline">
      <li v-for="it in items" :key="it.key" :class="['item', it.side]">
        <span class="mono xs faint time">{{ fmtTime(it.ts, true) }}</span>
        <span :class="['side-tag', it.side]" :title="it.side === 'device' ? '设备侧（模拟器内部）' : '云端视角（经 MQTT 收到）'">
          <component :is="it.side === 'device' ? Cpu : Cloud" :size="12" aria-hidden="true" />{{ it.side === 'device' ? '设备' : '云端' }}
        </span>
        <div class="body">
          <span :class="['txt', it.tone]">{{ it.text }}</span>
          <div v-if="it.detail" class="xs muted wrap-any">{{ it.detail }}</div>
        </div>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}
.item {
  display: grid;
  grid-template-columns: 86px 52px minmax(0, 1fr);
  gap: 8px;
  align-items: baseline;
  padding: 6px 0;
  border-bottom: 1px solid var(--border);
  font-size: var(--fs-sm);
}
.item:last-child {
  border-bottom: none;
}
.side-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: var(--fs-xs);
  color: var(--up);
}
.side-tag.cloud {
  color: var(--info);
}
.txt.ok {
  color: var(--ok);
}
.txt.warn {
  color: var(--warn);
}
.txt.danger {
  color: var(--danger);
}
.txt.info {
  color: var(--info);
}
</style>
