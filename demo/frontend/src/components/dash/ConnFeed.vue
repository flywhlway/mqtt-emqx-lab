<script setup lang="ts">
// 连接事件流：两种视角合在一条时间线里。
// 「状态主题」是云端订阅 up/status 实时看到的（含遗嘱）；「EMQX 事件」是 Broker 的上下线事件经规则引擎 → Kafka → ClickHouse 落库后查回来的，带断开原因。
import { LogIn, LogOut } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import { DISCONNECT_REASON, fmtTime } from '@/lib/format'
import { useLive } from '@/stores/live'

const live = useLive()
interface Row {
  key: string
  ts: number
  id: string
  online: boolean
  source: 'status' | 'emqx'
  detail: string
}
const stored = shallowRef<Row[]>([])
const pushed = shallowRef<Row[]>([])
const loading = ref(true)
let timer: number | undefined
let n = 0

const STATUS_REASON: Record<string, string> = { connected: '设备发布 online', shutdown: '主动下线，先发 offline 再断开', lost: '遗嘱消息：连接异常中断' }

async function load() {
  try {
    const r = await api.connEvents({ limit: 20 })
    stored.value = r.map((e) => ({
      key: `e${e.ts}${e.clientid}${e.event}`, ts: e.ts, id: e.clientid, online: e.event === 'connected', source: 'emqx' as const,
      detail: e.event === 'connected'
        ? `MQTT v${e.proto_ver} · keepalive ${e.keepalive}s · clean_start ${e.clean_start}`
        : DISCONNECT_REASON[e.reason] ?? (e.reason || '原因未知'),
    }))
  } catch {
    /* ClickHouse 暂时查不到时保留已有内容 */
  } finally {
    loading.value = false
  }
}
let off: (() => void) | undefined
onMounted(() => {
  load()
  off = live.on('status', (e: any) => {
    pushed.value = [{ key: `s${n++}`, ts: e.ts, id: e.device_id, online: !!e.online, source: 'status' as const, detail: STATUS_REASON[e.reason] ?? e.reason }, ...pushed.value].slice(0, 30)
    // Broker 事件落库要几百毫秒，稍等再查一次，把带断开原因的那条补上
    window.clearTimeout(timer)
    timer = window.setTimeout(load, 2000)
  })
})
onBeforeUnmount(() => {
  off?.()
  window.clearTimeout(timer)
})
const rows = computed(() => [...pushed.value, ...stored.value].sort((a, b) => b.ts - a.ts).slice(0, 40))
const nameOf = (id: string) => live.deviceById[id]?.name ?? ''
</script>

<template>
  <section class="panel feed">
    <div class="panel-head">
      <h2>连接事件</h2>
      <span class="xs muted">上下线与断开原因，新的在上</span>
    </div>
    <div class="panel-body flush scroll-y body">
      <div v-if="loading && !rows.length" class="empty">正在读取连接事件…</div>
      <div v-else-if="!rows.length" class="empty">还没有连接事件。在设备页「掐线」一次就能看到。</div>
      <ul v-else class="list">
        <li v-for="r in rows" :key="r.key">
          <span class="mono xs faint">{{ fmtTime(r.ts) }}</span>
          <span :class="['ev', r.online ? 'on' : 'off']"><component :is="r.online ? LogIn : LogOut" :size="13" aria-hidden="true" />{{ r.online ? '上线' : '下线' }}</span>
          <div class="main">
            <div class="small truncate">{{ nameOf(r.id) || r.id }} <span v-if="nameOf(r.id)" class="mono xs faint">{{ r.id }}</span></div>
            <div class="xs muted wrap-any">{{ r.detail }}</div>
          </div>
          <span :class="['badge', r.source === 'status' ? 'accent' : '']" :title="r.source === 'status' ? '云端订阅 up/status 主题实时收到' : 'Broker 上下线事件，经规则引擎写入 Kafka 再落 ClickHouse'">
            {{ r.source === 'status' ? '状态主题' : 'EMQX 事件' }}
          </span>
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
  display: grid;
  grid-template-columns: 58px 52px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: start;
  padding: 7px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.list li:last-child {
  border-bottom: none;
}
.ev {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--ok);
}
.ev.off {
  color: var(--danger);
}
.main {
  min-width: 0;
}
@media (max-width: 480px) {
  .list li {
    grid-template-columns: 52px 48px minmax(0, 1fr);
    padding: 7px var(--sp-3);
  }
  .list li .badge {
    grid-column: 3;
    justify-self: start;
  }
}
</style>
