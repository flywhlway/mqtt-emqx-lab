<script setup lang="ts">
// 数据质量：ClickHouse 里按设备统计原始行、去重后行、重复、补传、迟到；外加 Flink 最新窗口、告警汇总、故障码事件。
import { RefreshCw } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import { fmtAgo, fmtMs, fmtNum, fmtTime } from '@/lib/format'
import { useLive } from '@/stores/live'

const live = useLive()
type Quality = Awaited<ReturnType<typeof api.quality>>
type Summary = Awaited<ReturnType<typeof api.alertsSummary>>
type Dtc = Awaited<ReturnType<typeof api.dtcEvents>>
const quality = shallowRef<Quality | null>(null)
const agg = shallowRef<any[] | null>(null)
const summary = shallowRef<Summary | null>(null)
const dtc = shallowRef<Dtc | null>(null)
const errors = ref<Record<string, string>>({})
const loading = ref(false)
let timer: number | undefined

async function load() {
  loading.value = true
  const jobs: Array<[string, () => Promise<void>]> = [
    ['quality', async () => { quality.value = await api.quality() }],
    ['agg', async () => { agg.value = await api.aggLatest() }],
    ['summary', async () => { summary.value = await api.alertsSummary() }],
    ['dtc', async () => { dtc.value = await api.dtcEvents(20) }],
  ]
  const errs: Record<string, string> = {}
  await Promise.all(jobs.map(async ([k, fn]) => {
    try {
      await fn()
    } catch (e) {
      errs[k] = e instanceof Error ? e.message : String(e)
    }
  }))
  errors.value = errs
  loading.value = false
}
onMounted(() => {
  load()
  timer = window.setInterval(load, 5000)
})
onBeforeUnmount(() => window.clearInterval(timer))

const nameOf = (id: string) => live.deviceById[id]?.name ?? id
const SOURCE: Record<string, string> = { 'emqx-rule': '规则引擎 · 即时阈值', flink: 'Flink · 窗口计算' }
function freeze(text: string): string {
  try {
    const f = JSON.parse(text)
    return `车速 ${f.speed} km/h · SOC ${f.soc}% · 电池 ${f.battery_temp}℃ · 里程 ${f.odometer} km`
  } catch {
    return text
  }
}
</script>

<template>
  <div class="col q">
    <section class="panel">
      <div class="panel-head">
        <h2>遥测明细表的重复、补传与迟到</h2>
        <span class="xs muted">最近 30 分钟，每 5 秒刷新</span>
        <span class="spacer" />
        <button class="btn btn-sm btn-ghost btn-icon" type="button" aria-label="立即刷新" :disabled="loading" @click="load"><RefreshCw aria-hidden="true" /></button>
      </div>
      <div class="panel-body">
        <div class="note">
          <div>
            QoS 1 是「至少一次」：PUBACK 丢了设备会重发，Kafka 生产者重试也可能多写，所以同一条遥测可能落库不止一次。
            ClickHouse 的 <code class="inline">iov.telemetry</code> 用 ReplacingMergeTree，按（设备、采集时间、序号）识别重复，后台合并时才真正删掉；
            合并之前直接查会看到重复行，查询加 <code class="inline">FINAL</code> 才是去重后的结果。下表「原始行」不带 FINAL，「去重后」带 FINAL。
          </div>
        </div>
      </div>
      <div v-if="errors.quality && !quality" class="panel-body"><div class="note danger">查询失败：{{ errors.quality }}</div></div>
      <div v-else-if="!quality" class="empty">正在查询 ClickHouse…</div>
      <div v-else-if="!quality.length" class="empty">最近 30 分钟 ClickHouse 里没有遥测。</div>
      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>设备</th><th class="num">原始行</th><th class="num">去重后</th><th class="num" title="原始行 − 去重后">重复</th><th class="num" title="replay=1：离线缓存恢复后补传的">补传行</th>
              <th class="num" title="采集到落库超过 5 秒">迟到超过 5 秒</th><th class="num">最大延迟</th><th class="num">序号范围</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in quality" :key="r.device_id">
              <td><RouterLink :to="{ path: '/devices', query: { id: r.device_id } }">{{ nameOf(r.device_id) }}</RouterLink><div class="mono xs faint">{{ r.device_id }}</div></td>
              <td class="num mono">{{ fmtNum(r.rows_raw) }}</td>
              <td class="num mono">{{ fmtNum(r.rows_unique) }}</td>
              <td :class="['num mono', { warnv: r.duplicates > 0 }]">{{ fmtNum(r.duplicates) }}</td>
              <td class="num mono">{{ fmtNum(r.replay_rows) }}</td>
              <td :class="['num mono', { warnv: r.late_over_5s > 0 }]">{{ fmtNum(r.late_over_5s) }}</td>
              <td class="num mono">{{ fmtMs(r.max_lag_ms) }}</td>
              <td class="num mono">{{ r.min_seq }} – {{ r.max_seq }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="foot xs muted">想看到重复：给一辆车注入「确认丢失」，PUBACK 回不来，设备会把同一条再发一遍。想看到补传和迟到：注入「进隧道」，恢复后离线缓存里的数据带着旧的采集时间补上来。</p>
    </section>

    <div class="grid cols-2 two">
      <section class="panel agg">
        <div class="panel-head"><h2>Flink 最新窗口输出</h2><span class="xs muted">每车每 10 秒一行，取自 iov.telemetry.agg10s</span></div>
        <div v-if="errors.agg && !agg" class="panel-body"><div class="note danger">读取失败：{{ errors.agg }}</div></div>
        <div v-else-if="!agg" class="empty">正在读取…</div>
        <div v-else-if="!agg.length" class="empty">还没有窗口输出。Flink 作业在跑且有车辆在线时，每 10 秒出一批。</div>
        <div v-else class="table-wrap">
          <table class="table">
            <thead><tr><th>车辆</th><th>窗口</th><th class="num">条数</th><th class="num">平均车速</th><th class="num">最高车速</th><th class="num">最高电池温</th><th class="num">最低 SOC</th></tr></thead>
            <tbody>
              <tr v-for="a in agg" :key="a.device_id + a.window_start">
                <td class="small nowrap">{{ nameOf(a.device_id) }}</td>
                <td class="mono small nowrap">{{ fmtTime(a.window_start) }} – {{ fmtTime(a.window_end) }}</td>
                <td class="num mono">{{ a.msg_count }}</td>
                <td class="num mono">{{ fmtNum(a.avg_speed, 1) }}</td>
                <td class="num mono">{{ fmtNum(a.max_speed, 1) }}</td>
                <td class="num mono">{{ fmtNum(a.max_battery_temp, 1) }}</td>
                <td class="num mono">{{ fmtNum(a.min_soc, 1) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div class="col side">
        <section class="panel">
          <div class="panel-head"><h2>告警汇总</h2><span class="xs muted">最近 30 分钟，按来源与规则</span></div>
          <div v-if="errors.summary && !summary" class="panel-body"><div class="note danger">查询失败：{{ errors.summary }}</div></div>
          <div v-else-if="!summary" class="empty">正在查询…</div>
          <div v-else-if="!summary.length" class="empty">最近 30 分钟没有告警。</div>
          <div v-else class="table-wrap">
            <table class="table">
              <thead><tr><th>来源</th><th>规则</th><th>级别</th><th class="num">次数</th><th class="num">涉及设备</th><th class="num">最近一次</th></tr></thead>
              <tbody>
                <tr v-for="s in summary" :key="s.source + s.rule + s.severity">
                  <td class="small">{{ SOURCE[s.source] ?? s.source }}</td>
                  <td class="mono small">{{ s.rule }}</td>
                  <td><span :class="['badge', s.severity === 'critical' ? 'danger' : 'warn']">{{ s.severity === 'critical' ? '严重' : '警告' }}</span></td>
                  <td class="num mono">{{ fmtNum(s.n) }}</td>
                  <td class="num mono">{{ s.devices }}</td>
                  <td class="num small nowrap">{{ fmtAgo(s.last_ts) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>故障码事件</h2><span class="xs muted">up/dtc → 规则引擎 → Kafka → ClickHouse</span></div>
          <div v-if="errors.dtc && !dtc" class="panel-body"><div class="note danger">查询失败：{{ errors.dtc }}</div></div>
          <div v-else-if="!dtc" class="empty">正在查询…</div>
          <div v-else-if="!dtc.length" class="empty">还没有故障码事件。在设备页的「故障注入」里上报一个。</div>
          <ul v-else class="dtc">
            <li v-for="d in dtc" :key="d.device_id + d.ts + d.dtc">
              <div class="row-wrap">
                <b class="mono">{{ d.dtc }}</b><span class="badge">{{ d.ecu }}</span><span class="small">{{ d.description }}</span>
                <span class="spacer" /><span class="mono xs faint">{{ fmtTime(d.ts) }}</span>
              </div>
              <div class="xs muted wrap-any">{{ nameOf(d.device_id) }} · 冻结帧：{{ freeze(d.freeze_frame) }}</div>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.q,
.two,
.side {
  gap: var(--sp-4);
}
.two {
  align-items: start;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
}
.agg .table th,
.agg .table td {
  padding-left: 8px;
  padding-right: 8px;
}
.agg .table th:first-child,
.agg .table td:first-child {
  padding-left: var(--sp-4);
}
.warnv {
  color: var(--warn);
  font-weight: 600;
}
.nowrap {
  white-space: nowrap;
}
.foot {
  padding: 8px var(--sp-4) 10px;
  border-top: 1px solid var(--border);
}
.dtc {
  list-style: none;
  margin: 0;
  padding: 0;
}
.dtc li {
  padding: 8px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.dtc li:last-child {
  border-bottom: none;
}
@media (max-width: 1180px) {
  .two {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .q,
  .two,
  .side {
    gap: var(--sp-3);
  }
  .foot,
  .dtc li {
    padding: 8px var(--sp-3);
  }
}
</style>
