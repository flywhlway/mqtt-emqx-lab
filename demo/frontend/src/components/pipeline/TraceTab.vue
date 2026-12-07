<script setup lang="ts">
// 链路追踪：左边选设备和消息，右边看这条消息在每一跳的时间。设备与选中的消息都写在 URL 里。
import { Crosshair, RefreshCw } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TraceWaterfall from './TraceWaterfall.vue'
import { api } from '@/lib/api'
import { fmtBytes, fmtMs, fmtTime } from '@/lib/format'
import type { TraceRecent, TraceResult } from '@/lib/types'
import { useLive } from '@/stores/live'

const live = useLive()
const route = useRoute()
const router = useRouter()

// 只有车辆遥测被规则引擎写进 Kafka，所以只列车辆
const vehicles = computed(() => live.devices.filter((d) => d.kind === 'veh'))
const deviceId = computed(() => {
  const q = typeof route.query.dev === 'string' ? route.query.dev : ''
  return q || vehicles.value[0]?.device_id || ''
})
const traceId = computed(() => (typeof route.query.trace === 'string' ? route.query.trace : ''))
const replayOnly = ref(false)

const recent = shallowRef<TraceRecent[]>([])
const recentLoading = ref(false)
const recentError = ref('')
const trace = shallowRef<TraceResult | null>(null)
const traceLoading = ref(false)
const traceError = ref('')
let retry: number | undefined

const setQuery = (patch: Record<string, string | undefined>) => router.replace({ query: { ...route.query, ...patch } })
const seqOf = (id: string) => id.split('.').pop() ?? id

async function loadRecent(): Promise<TraceRecent[]> {
  const id = deviceId.value
  if (!id) return []
  recentLoading.value = true
  try {
    const r = await api.traceRecent({ device_id: id, limit: 30, replay: replayOnly.value || undefined })
    if (id !== deviceId.value) return []
    recent.value = r
    recentError.value = ''
    return r
  } catch (e) {
    recentError.value = e instanceof Error ? e.message : String(e)
    return []
  } finally {
    recentLoading.value = false
  }
}
async function loadTrace(auto = true) {
  const id = traceId.value
  window.clearTimeout(retry)
  if (!id) {
    trace.value = null
    return
  }
  traceLoading.value = true
  try {
    const r = await api.trace(id)
    if (id !== traceId.value) return
    trace.value = r
    traceError.value = ''
    // 刚发布的消息多半还没落库，过两秒自动再查一次
    if (auto && r.found && (!r.in_clickhouse || !r.in_flink_window)) retry = window.setTimeout(() => loadTrace(false), 2500)
  } catch (e) {
    if (id === traceId.value) traceError.value = e instanceof Error ? e.message : String(e)
  } finally {
    traceLoading.value = false
  }
}
async function traceLatest() {
  const r = await loadRecent()
  if (r.length) setQuery({ trace: r[0].trace_id })
}

watch([deviceId, replayOnly], () => {
  recent.value = []
  loadRecent()
}, { immediate: true })
watch(traceId, () => {
  trace.value = null
  loadTrace()
}, { immediate: true })
onBeforeUnmount(() => window.clearTimeout(retry))

function pickDevice(e: Event) {
  setQuery({ dev: (e.target as HTMLSelectElement).value, trace: undefined })
}
</script>

<template>
  <div class="trace-layout">
    <section class="panel">
      <div class="panel-head">
        <h2>最近发布的遥测</h2>
        <span class="spacer" />
        <button class="btn btn-sm btn-ghost btn-icon" type="button" aria-label="刷新列表" :disabled="recentLoading" @click="loadRecent()"><RefreshCw aria-hidden="true" /></button>
      </div>
      <div class="panel-body ctl">
        <div class="field">
          <label for="tr-dev">车辆</label>
          <select id="tr-dev" class="select" :value="deviceId" @change="pickDevice">
            <option v-for="d in vehicles" :key="d.device_id" :value="d.device_id">{{ d.name }} · {{ d.device_id }}</option>
          </select>
        </div>
        <div class="row-wrap">
          <label class="check"><input v-model="replayOnly" type="checkbox" />只看补传的</label>
          <span class="spacer" />
          <button class="btn btn-primary btn-sm" type="button" :disabled="!deviceId || recentLoading" @click="traceLatest"><Crosshair aria-hidden="true" />追踪最新一条</button>
        </div>
      </div>
      <div v-if="recentError" class="panel-body"><div class="note danger">读取失败：{{ recentError }}</div></div>
      <div v-else-if="!recent.length" class="empty">
        {{ recentLoading ? '正在读取…' : replayOnly ? '这辆车最近没有补传的消息。给它注入一次「进隧道」，恢复后再来看。' : '这辆车最近没有发布记录。确认它在线。' }}
      </div>
      <div v-else class="table-wrap list">
        <table class="table">
          <thead><tr><th>发布时间</th><th class="num">序号</th><th>QoS</th><th class="num">大小</th><th class="num" title="从发布到收到 PUBACK">确认耗时</th></tr></thead>
          <tbody>
            <tr v-for="t in recent" :key="t.trace_id" :class="{ selected: t.trace_id === traceId }" tabindex="0" @click="setQuery({ trace: t.trace_id })" @keydown.enter="setQuery({ trace: t.trace_id })">
              <td class="mono small">{{ fmtTime(t.publish_ts, true) }}<span v-if="t.replay" class="badge warn rp">补传</span></td>
              <td class="num mono">{{ seqOf(t.trace_id) }}</td>
              <td><span :class="['badge', `qos${t.qos}`]">QoS {{ t.qos }}</span></td>
              <td class="num mono">{{ fmtBytes(t.bytes) }}</td>
              <td class="num mono">{{ t.ack_ts ? fmtMs(t.ack_ts - t.publish_ts) : '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2>这条消息走过的每一跳</h2>
        <span class="spacer" />
        <button v-if="traceId" class="btn btn-sm" type="button" :disabled="traceLoading" @click="loadTrace()"><RefreshCw aria-hidden="true" />重新查询</button>
      </div>
      <div v-if="!traceId" class="empty">在左边点一条消息，或者直接点「追踪最新一条」。</div>
      <div v-else-if="traceLoading && !trace" class="empty">正在各个组件里查这条消息…</div>
      <div v-else-if="traceError && !trace" class="panel-body"><div class="note danger">查询失败：{{ traceError }}</div></div>
      <div v-else-if="trace" class="panel-body col">
        <div class="row-wrap">
          <span class="mono small wrap-any">{{ trace.trace_id }}</span>
          <span class="spacer" />
          <span class="small muted">最后一跳距采集 <b class="mono total">{{ fmtMs(trace.total_ms) }}</b></span>
        </div>
        <div v-if="!trace.found" class="note warn">没找到这条消息的发布记录。模拟器只保留每台设备最近一批，可能已被新的顶掉——回左边刷新列表重选一条。</div>
        <template v-else>
          <div v-if="!trace.in_clickhouse" class="note warn">这条消息还没在 ClickHouse 里查到。刚发布的消息要等 Kafka 引擎表攒一批才落库，通常不到 1 秒；稍后点「重新查询」。</div>
          <div v-else-if="!trace.in_flink_window" class="note">已落库，但它所在的 10 秒窗口还没输出结果。窗口要等水位线越过窗口结束时间才关闭，过几秒再查；补传的迟到数据则不会进窗口。</div>
          <TraceWaterfall :trace="trace" />
          <p class="xs muted">时间戳分别来自：车端采集与发布（模拟器记录）、EMQX 收到（规则引擎的 publish_received_at）、Kafka 位点、ClickHouse 落库时间、Flink 窗口输出时间。各组件时钟在同一台机器上，可以直接相减。</p>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.trace-layout {
  display: grid;
  grid-template-columns: minmax(0, 420px) minmax(0, 1fr);
  gap: var(--sp-4);
  align-items: start;
}
.ctl {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  border-bottom: 1px solid var(--border);
}
.list {
  max-height: 520px;
  overflow-y: auto;
}
.list tbody tr {
  cursor: pointer;
}
.list td {
  white-space: nowrap;
}
.rp {
  margin-left: 6px;
}
.total {
  color: var(--text);
  font-size: var(--fs-md);
}
@media (max-width: 1180px) {
  .trace-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .list {
    max-height: 260px;
  }
}
@media (max-width: 720px) {
  .trace-layout {
    gap: var(--sp-3);
  }
}
</style>
