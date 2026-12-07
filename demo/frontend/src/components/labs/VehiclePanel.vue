<script setup lang="ts">
// 车端实验的右侧面板：选车、该车的实时状态、离线缓存曲线、状态时间线。数据全部来自后端实时通道。
import { computed, watchEffect } from 'vue'
import { FAULT_LABEL, fmtTime, STATE_LABEL, STATE_TONE } from '@/lib/format'
import type { LabRun } from '@/labs/runner'
import { useLive } from '@/stores/live'

const props = defineProps<{ run: LabRun }>()
const live = useLive()
const vehicles = computed(() => live.devices.filter((d) => d.kind === 'veh'))
const vid = computed({ get: () => props.run.vehicle.value, set: (v: string) => (props.run.vehicle.value = v) })
const started = computed(() => props.run.started)
// 默认选一辆在线、没有故障、且运行最久的车（同一批启动的取最后一辆），避开别人临时加进来做测试的设备
watchEffect(() => {
  const list = vehicles.value
  if (list.length === 0) return
  if (vid.value && (started.value || list.some((d) => d.device_id === vid.value))) return
  const ok = list.filter((d) => d.state === 'online' && Object.keys(d.faults).length === 0)
  const pool = ok.length ? ok : list
  const oldest = Math.min(...pool.map((d) => d.connected_at || Infinity))
  const batch = pool.filter((d) => (d.connected_at || Infinity) <= oldest + 5000)
  vid.value = (batch.at(-1) ?? pool.at(-1))!.device_id
})
const dev = computed(() => live.deviceById[vid.value])
const shadow = computed(() => live.shadowById[vid.value])
const faults = computed(() => Object.entries(dev.value?.faults ?? {}))
const timeline = computed(() => props.run.timeline.value.slice().reverse())
const samples = computed(() => props.run.samples.value)

// 离线缓存曲线（最近 120 秒，每秒一个采样）
const W = 600
const H = 70
const chart = computed(() => {
  const s = samples.value
  if (s.length < 2) return null
  const max = Math.max(4, ...s.map((x) => x.buffer))
  const step = W / Math.max(1, s.length - 1)
  const pts = s.map((x, i) => `${(i * step).toFixed(1)},${(H - 4 - (x.buffer / max) * (H - 12)).toFixed(1)}`)
  const bands = s.map((x, i) => ({ x: i * step - step / 2, w: step, state: x.state }))
  return { line: pts.join(' '), area: `0,${H} ${pts.join(' ')} ${W},${H}`, max, bands }
})
</script>

<template>
  <section class="panel">
    <div class="panel-head"><h2>车辆状态</h2><span class="faint xs">模拟器快照 + 云端影子，每秒刷新</span></div>
    <div class="panel-body col">
      <div class="field">
        <label for="lab-veh">实验用车</label>
        <select id="lab-veh" v-model="vid" class="select mono" :disabled="started">
          <option v-for="d in vehicles" :key="d.device_id" :value="d.device_id">{{ d.device_id }} · {{ d.name }} · {{ STATE_LABEL[d.state] ?? d.state }}</option>
        </select>
        <span class="hint">{{ started ? '实验进行中不能换车；点「重置实验」后可以重新选。' : '这个实验会让这辆车短暂断网，选一辆当前在线的。' }}</span>
      </div>
      <div v-if="!dev" class="empty">还没有收到这辆车的实时数据。</div>
      <template v-else>
        <div class="stats">
          <div class="st"><span class="k">车端状态</span><span :class="['badge', STATE_TONE[dev.state]]"><i :class="['dot', STATE_TONE[dev.state]]" />{{ STATE_LABEL[dev.state] ?? dev.state }}</span></div>
          <div class="st"><span class="k">云端看到</span><span :class="['badge', shadow?.online ? 'ok' : 'danger']">{{ shadow?.online ? '在线' : '离线' }}</span></div>
          <div class="st"><span class="k">重试次数</span><b class="mono">{{ dev.attempt }}</b></div>
          <div class="st"><span class="k">本次退避</span><b class="mono">{{ dev.retry_in_s }} 秒</b></div>
          <div class="st"><span class="k">离线缓存</span><b class="mono">{{ dev.buffer_len }} 条</b></div>
          <div class="st"><span class="k">累计补传</span><b class="mono">{{ dev.counters.replayed }} 条</b></div>
          <div class="st"><span class="k">Session Present</span><b class="mono">{{ dev.session_present === null ? '—' : dev.session_present ? 1 : 0 }}</b></div>
          <div class="st"><span class="k">连接次数</span><b class="mono">{{ dev.counters.connects }}</b></div>
        </div>
        <div v-if="faults.length" class="row-wrap">
          <span v-for="[f, left] in faults" :key="f" class="badge warn">{{ FAULT_LABEL[f] ?? f }} · 剩 {{ Math.ceil(left) }} 秒</span>
        </div>
        <p v-if="dev.last_error" class="faint xs">最近一次错误：{{ dev.last_error }}</p>

        <div class="chart">
          <div class="row"><span class="label">离线缓存条数</span><span class="spacer" /><span class="faint xs mono">峰值刻度 {{ chart?.max ?? 0 }}</span></div>
          <svg v-if="chart" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" role="img" aria-label="离线缓存条数随时间变化">
            <rect v-for="(b, i) in chart.bands" :key="i" :x="b.x" y="0" :width="b.w" :height="H" :class="['band', b.state]" />
            <polygon :points="chart.area" class="area" />
            <polyline :points="chart.line" class="line" />
          </svg>
          <div v-else class="faint xs">执行第一步后开始记录。</div>
          <div class="row-wrap legend xs faint"><span class="row"><i class="sw online" />在线</span><span class="row"><i class="sw connecting" />连接中</span><span class="row"><i class="sw backoff" />退避重连</span></div>
        </div>
      </template>
    </div>
    <div class="tl-head label">状态时间线（新的在上）</div>
    <ol v-if="timeline.length" class="tl">
      <li v-for="(t, i) in timeline" :key="i" :class="t.tone">
        <span class="mono xs faint">{{ fmtTime(t.ts, true) }}</span>
        <i :class="['dot', t.tone]" aria-hidden="true" />
        <span class="small">{{ t.text }}</span>
      </li>
    </ol>
    <div v-else class="empty">执行步骤后，这辆车的状态变化、云端收到的上下线消息和指令流转会按时间记在这里。</div>
  </section>
</template>

<style scoped>
.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--sp-2);
}
.st {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  min-width: 0;
}
.st .k {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.st b {
  font-size: var(--fs-md);
}
.chart {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.chart svg {
  width: 100%;
  height: 70px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
}
.band {
  fill: transparent;
}
.band.backoff {
  fill: var(--warn-soft);
}
.band.connecting {
  fill: var(--info-soft);
}
.area {
  fill: var(--accent-soft);
}
.line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.6;
  vector-effect: non-scaling-stroke;
}
.legend {
  gap: var(--sp-3);
}
.sw {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  display: inline-block;
  border: 1px solid var(--border-strong);
}
.sw.online {
  background: var(--bg);
}
.sw.connecting {
  background: var(--info-soft);
}
.sw.backoff {
  background: var(--warn-soft);
}
.tl-head {
  padding: 8px var(--sp-4);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
}
.tl {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 360px;
  overflow-y: auto;
}
.tl li {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr);
  align-items: baseline;
  gap: 8px;
  padding: 6px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.tl li:last-child {
  border-bottom: none;
}
.tl .dot {
  align-self: center;
}
@media (max-width: 720px) {
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
