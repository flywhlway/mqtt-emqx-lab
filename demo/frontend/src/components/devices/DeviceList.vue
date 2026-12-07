<script setup lang="ts">
// 设备列表：桌面端表格、手机端卡片。核心是把「设备侧计数」和「云端实收」并排放，丢失与重复一眼可见。
import { Car, CircleCheck, CircleStop, LoaderCircle, PlugZap, RefreshCw, Thermometer } from 'lucide-vue-next'
import type { Component } from 'vue'
import { FAULT_LABEL, KIND_LABEL, STATE_LABEL, STATE_TONE, fmtNum } from '@/lib/format'
import type { DeviceSnapshot, Shadow } from '@/lib/types'

defineProps<{ devices: DeviceSnapshot[]; shadowById: Record<string, Shadow>; selectedId: string }>()
const emit = defineEmits<{ select: [id: string] }>()

const BUFFER_MAX = 900
const KIND_ICON: Record<string, Component> = { veh: Car, pile: PlugZap, sensor: Thermometer }
const STATE_ICON: Record<string, Component> = { online: CircleCheck, connecting: LoaderCircle, backoff: RefreshCw, stopped: CircleStop }

function stateText(d: DeviceSnapshot): string {
  if (d.state === 'backoff') return `第 ${d.attempt} 次重试 · ${d.retry_in_s.toFixed(1)} 秒后`
  return STATE_LABEL[d.state] ?? d.state
}
function sessionText(d: DeviceSnapshot): string {
  if (d.session_present === null) return '—'
  return d.session_present ? '会话已恢复' : '新会话'
}
function sessionTitle(d: DeviceSnapshot): string {
  if (d.session_present === null) return '还没收到 CONNACK'
  return d.session_present ? 'CONNACK 里 Session Present = 1：Broker 还留着这个 Client ID 的旧会话' : 'CONNACK 里 Session Present = 0：Broker 为它新建了会话'
}
/** 采集条数与云端去重后实收条数的差：在途、还在缓存里、或者已经丢了 */
function gap(d: DeviceSnapshot, s?: Shadow): number {
  return s?.recv ? Math.max(0, d.counters.produced - s.recv.unique) : 0
}
const bufPct = (d: DeviceSnapshot) => Math.min(100, (d.buffer_len / BUFFER_MAX) * 100)
const bufTone = (d: DeviceSnapshot) => (d.buffer_len >= BUFFER_MAX ? 'danger' : d.buffer_len > 0 ? 'warn' : '')
</script>

<template>
  <div>
    <!-- 桌面：表格 -->
    <div class="table-wrap only-wide">
      <table class="table dev-table">
        <thead>
          <tr>
            <th>设备</th>
            <th>连接状态</th>
            <th class="grp grp-dev">设备侧发布</th>
            <th class="grp grp-cloud">云端实收（按序号去重）</th>
            <th>离线缓存</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="d in devices" :key="d.device_id" :class="{ selected: d.device_id === selectedId }" tabindex="0"
            :aria-selected="d.device_id === selectedId" @click="emit('select', d.device_id)" @keydown.enter="emit('select', d.device_id)">
            <td>
              <div class="row">
                <component :is="KIND_ICON[d.kind]" :size="16" class="kind-ic" :aria-label="KIND_LABEL[d.kind]" />
                <div class="name-col">
                  <div class="dev-name truncate">{{ d.name }}</div>
                  <div class="mono xs faint">{{ d.device_id }}</div>
                </div>
              </div>
            </td>
            <td>
              <span :class="['badge', STATE_TONE[d.state]]"><component :is="STATE_ICON[d.state]" :size="12" aria-hidden="true" />{{ stateText(d) }}</span>
              <div class="xs muted sub">
                <span :class="['mono', `q${d.config.qos}`]">QoS {{ d.config.qos }}</span> · <span class="mono">{{ d.config.interval_s }}s</span>
                · <span class="mono" :title="sessionTitle(d)">SP={{ d.session_present === null ? '?' : d.session_present ? 1 : 0 }}</span>
              </div>
              <div v-if="Object.keys(d.faults).length" class="row-wrap faults">
                <span v-for="(left, f) in d.faults" :key="f" class="badge warn">{{ FAULT_LABEL[f] ?? f }} <span class="mono">{{ Math.ceil(left) }}s</span></span>
              </div>
            </td>
            <td class="grp grp-dev">
              <div class="cnts">
                <span class="cnt"><b class="mono">{{ fmtNum(d.counters.produced) }}</b><i>采集</i></span>
                <span class="cnt"><b class="mono">{{ fmtNum(d.counters.sent) }}</b><i>已发</i></span>
                <span class="cnt"><b class="mono">{{ fmtNum(d.counters.acked) }}</b><i>已确认</i></span>
              </div>
            </td>
            <td class="grp grp-cloud">
              <div v-if="shadowById[d.device_id]?.recv" class="cnts">
                <span class="cnt"><b class="mono">{{ fmtNum(shadowById[d.device_id].recv!.unique) }}</b><i>实收</i></span>
                <span :class="['cnt', { warn: shadowById[d.device_id].recv!.duplicates > 0 }]"><b class="mono">{{ fmtNum(shadowById[d.device_id].recv!.duplicates) }}</b><i>重复</i></span>
                <span :class="['cnt', { danger: shadowById[d.device_id].recv!.missing > 0 }]"><b class="mono">{{ fmtNum(shadowById[d.device_id].recv!.missing) }}</b><i>缺失</i></span>
                <span class="cnt"><b class="mono">{{ fmtNum(shadowById[d.device_id].recv!.replayed) }}</b><i>补传</i></span>
              </div>
              <span v-else class="xs faint">云端还没收到遥测</span>
              <div v-if="gap(d, shadowById[d.device_id]) > 1" class="xs gap-note">比采集少 <span class="mono">{{ gap(d, shadowById[d.device_id]) }}</span> 条：在途、缓存中或已丢</div>
            </td>
            <td>
              <div class="buf" :title="`缓存里还有 ${d.buffer_len} 条等待补传`">
                <div class="buf-bar"><i :class="bufTone(d)" :style="{ width: bufPct(d) + '%' }" /></div>
                <span class="mono xs">{{ d.buffer_len }}<span class="faint">/{{ BUFFER_MAX }}</span></span>
              </div>
              <div class="xs muted sub">入缓存 <span class="mono">{{ d.counters.buffered }}</span> · 补传 <span class="mono">{{ d.counters.replayed }}</span> · 丢弃 <span :class="['mono', { 'txt-danger': d.counters.dropped > 0 }]">{{ d.counters.dropped }}</span></div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 手机：卡片 -->
    <div class="cards only-narrow">
      <button v-for="d in devices" :key="d.device_id" type="button" :class="['card', { selected: d.device_id === selectedId }]" @click="emit('select', d.device_id)">
        <div class="row">
          <component :is="KIND_ICON[d.kind]" :size="16" class="kind-ic" :aria-label="KIND_LABEL[d.kind]" />
          <div class="name-col">
            <div class="dev-name truncate">{{ d.name }}</div>
            <div class="mono xs faint truncate">{{ d.device_id }}</div>
          </div>
          <span class="spacer" />
          <span :class="['badge', STATE_TONE[d.state]]"><component :is="STATE_ICON[d.state]" :size="12" aria-hidden="true" />{{ stateText(d) }}</span>
        </div>
        <div class="xs muted">
          <span class="mono">QoS {{ d.config.qos }}</span> · <span class="mono">{{ d.config.interval_s }}s</span> · {{ sessionText(d) }}
        </div>
        <div class="pair">
          <div class="side side-dev">
            <div class="side-title">设备侧</div>
            <div class="cnts">
              <span class="cnt"><b class="mono">{{ fmtNum(d.counters.produced) }}</b><i>采集</i></span>
              <span class="cnt"><b class="mono">{{ fmtNum(d.counters.sent) }}</b><i>已发</i></span>
              <span class="cnt"><b class="mono">{{ fmtNum(d.counters.acked) }}</b><i>已确认</i></span>
            </div>
          </div>
          <div class="side side-cloud">
            <div class="side-title">云端实收</div>
            <div v-if="shadowById[d.device_id]?.recv" class="cnts">
              <span class="cnt"><b class="mono">{{ fmtNum(shadowById[d.device_id].recv!.unique) }}</b><i>去重</i></span>
              <span :class="['cnt', { warn: shadowById[d.device_id].recv!.duplicates > 0 }]"><b class="mono">{{ fmtNum(shadowById[d.device_id].recv!.duplicates) }}</b><i>重复</i></span>
              <span :class="['cnt', { danger: shadowById[d.device_id].recv!.missing > 0 }]"><b class="mono">{{ fmtNum(shadowById[d.device_id].recv!.missing) }}</b><i>缺失</i></span>
            </div>
            <span v-else class="xs faint">还没收到</span>
          </div>
        </div>
        <div class="buf">
          <span class="xs muted">离线缓存</span>
          <div class="buf-bar"><i :class="bufTone(d)" :style="{ width: bufPct(d) + '%' }" /></div>
          <span class="mono xs">{{ d.buffer_len }}/{{ BUFFER_MAX }}</span>
        </div>
        <div class="xs muted">入缓存 <span class="mono">{{ d.counters.buffered }}</span> · 已补传 <span class="mono">{{ d.counters.replayed }}</span> · 溢出丢弃 <span class="mono">{{ d.counters.dropped }}</span></div>
        <div v-if="Object.keys(d.faults).length" class="row-wrap">
          <span v-for="(left, f) in d.faults" :key="f" class="badge warn">{{ FAULT_LABEL[f] ?? f }} <span class="mono">{{ Math.ceil(left) }}s</span></span>
        </div>
      </button>
    </div>
  </div>
</template>

<style scoped>
.only-narrow {
  display: none;
}
.dev-table td,
.dev-table th {
  padding-left: 8px;
  padding-right: 8px;
}
.dev-table td:first-child,
.dev-table th:first-child {
  padding-left: 12px;
}
.dev-table tbody tr {
  cursor: pointer;
}
.dev-table tbody tr:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.kind-ic {
  color: var(--text-3);
  flex: none;
}
.name-col {
  min-width: 0;
}
.dev-name {
  font-weight: 600;
  font-size: var(--fs-sm);
  max-width: 150px;
}
.sub {
  margin-top: 3px;
  white-space: nowrap;
}
.faults {
  margin-top: 4px;
  gap: 4px;
}
.q0 {
  color: var(--qos0);
}
.q1 {
  color: var(--qos1);
}
/* 两组对照列各用一条顶边色标出方向：设备侧是上行色，云端是信息色 */
th.grp-dev {
  box-shadow: inset 0 2px 0 var(--up);
}
th.grp-cloud {
  box-shadow: inset 0 2px 0 var(--info);
}
td.grp-dev {
  border-left: 1px solid var(--border);
}
td.grp-cloud {
  border-left: 1px dashed var(--border-strong);
  border-right: 1px solid var(--border);
}
.cnts {
  display: flex;
  gap: 10px;
}
.cnt {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
  min-width: 30px;
}
.cnt b {
  font-weight: 600;
  font-size: var(--fs-sm);
}
.cnt i {
  font-style: normal;
  font-size: var(--fs-xs);
  color: var(--text-3);
  white-space: nowrap;
}
.cnt.warn b {
  color: var(--warn);
}
.cnt.danger b {
  color: var(--danger);
}
.gap-note {
  margin-top: 3px;
  color: var(--warn);
  white-space: nowrap;
}
.txt-danger {
  color: var(--danger);
  font-weight: 600;
}
.buf {
  display: flex;
  align-items: center;
  gap: 8px;
}
.buf-bar {
  flex: 1;
  min-width: 48px;
  height: 6px;
  border-radius: 3px;
  background: var(--surface-3);
  overflow: hidden;
}
.buf-bar i {
  display: block;
  height: 100%;
  background: var(--text-3);
  transition: width var(--dur);
}
.buf-bar i.warn {
  background: var(--warn);
}
.buf-bar i.danger {
  background: var(--danger);
}
.cards {
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-2);
}
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  text-align: left;
  padding: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  min-width: 0;
}
.card.selected {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
}
.side {
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  border-top: 2px solid var(--up);
  min-width: 0;
}
.side-cloud {
  border-top-color: var(--info);
}
.side-title {
  font-size: var(--fs-xs);
  color: var(--text-3);
  margin-bottom: 2px;
}
.side .cnts {
  gap: 8px;
}
@media (max-width: 720px) {
  .only-wide {
    display: none;
  }
  .only-narrow {
    display: flex;
  }
}
</style>
