<script setup lang="ts">
// 设备模拟器：每一行都是后端里一个真实的 MQTT 5 客户端。左边列表对照「设备侧发了多少」和「云端实际收到多少」，右边对选中设备动手。
import { Play, Plus, Square } from 'lucide-vue-next'
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ConfirmButton from '@/components/devices/ConfirmButton.vue'
import DeviceDetail from '@/components/devices/DeviceDetail.vue'
import DeviceList from '@/components/devices/DeviceList.vue'
import { api } from '@/lib/api'
import { KIND_LABEL, fmtNum } from '@/lib/format'
import type { DeviceKind } from '@/lib/types'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'

defineOptions({ name: 'DevicesView' })

const app = useApp()
const live = useLive()
const route = useRoute()
const router = useRouter()

// 选中的设备与详情标签都放在 URL 里，刷新或分享链接后还在原处
const selectedId = computed(() => (typeof route.query.id === 'string' ? route.query.id : ''))
const tab = computed(() => (typeof route.query.tab === 'string' ? route.query.tab : 'sample'))
const selected = computed(() => live.deviceById[selectedId.value])
function select(id: string) {
  router.replace({ query: id ? { ...route.query, id } : {} })
}
const setTab = (t: string) => router.replace({ query: { ...route.query, tab: t } })

// ---- 添加设备 ----
const form = reactive({ kind: 'veh' as DeviceKind, count: 1, interval_s: 1, qos: 1 as 0 | 1 })
const adding = ref(false)
async function add() {
  adding.value = true
  const r = await app.run(() => api.addDevices({
    kind: form.kind, count: Math.min(50, Math.max(1, Math.round(Number(form.count) || 1))), interval_s: Number(form.interval_s) || 1, qos: form.qos,
  }))
  adding.value = false
  if (r?.created?.length) {
    app.toast(`已添加 ${r.created.length} 台${KIND_LABEL[form.kind]}，正在连接 Broker`, 'ok')
    select(r.created[0].device_id)
  }
}
const startAll = () => app.run(() => api.startAll(), '已全部启动')
const stopAll = () => app.run(() => api.stopAll(), '已全部停止：每台设备先发布 offline 再断开')

const states = computed(() => live.fleet?.states ?? {})
const totals = computed(() => live.fleet?.totals ?? {})
/** 全车队在云端的实收汇总，用来和设备侧总数对照 */
const cloudTotals = computed(() => {
  const t = { unique: 0, duplicates: 0, missing: 0 }
  for (const s of live.shadows) {
    if (!s.recv) continue
    t.unique += s.recv.unique
    t.duplicates += s.recv.duplicates
    t.missing += s.recv.missing
  }
  return t
})
</script>

<template>
  <div class="page">
    <div class="page-head">
      <p class="lead">
        每台设备都是后端里一个真实的 MQTT 5 客户端，经故障注入代理连到 EMQX。列表把设备侧的计数和云端订阅者实际收到的条数并排放，丢失与重复直接看得见。
      </p>
    </div>

    <section class="panel">
      <form class="toolbar" @submit.prevent="add">
        <div class="field f-kind">
          <label for="add-kind">类型</label>
          <select id="add-kind" v-model="form.kind" class="select">
            <option value="veh">车辆</option>
            <option value="pile">充电桩</option>
            <option value="sensor">传感器</option>
          </select>
        </div>
        <div class="field f-num">
          <label for="add-count">数量</label>
          <input id="add-count" v-model.number="form.count" class="input mono" type="number" min="1" max="50" />
        </div>
        <div class="field f-num">
          <label for="add-iv">上报间隔（秒）</label>
          <input id="add-iv" v-model.number="form.interval_s" class="input mono" type="number" min="0.2" max="60" step="0.1" />
        </div>
        <div class="field">
          <span class="field-label">遥测 QoS</span>
          <div class="seg" role="group" aria-label="遥测 QoS">
            <button type="button" :aria-pressed="form.qos === 0" @click="form.qos = 0">QoS 0</button>
            <button type="button" :aria-pressed="form.qos === 1" @click="form.qos = 1">QoS 1</button>
          </div>
        </div>
        <button class="btn btn-primary" type="submit" :disabled="adding"><Plus aria-hidden="true" />添加设备</button>
        <span class="spacer" />
        <button class="btn" type="button" @click="startAll"><Play aria-hidden="true" />全部启动</button>
        <ConfirmButton label="全部停止" :confirm-label="`确认停止 ${live.fleet?.total ?? 0} 台`" tone="warn" @confirm="stopAll"><Square aria-hidden="true" /></ConfirmButton>
      </form>
      <div class="summary">
        <span><span class="muted">设备</span> <b class="mono">{{ live.fleet?.total ?? '—' }}</b></span>
        <span><i class="dot ok" /> 在线 <b class="mono">{{ states.online ?? 0 }}</b></span>
        <span v-if="states.backoff"><i class="dot warn" /> 退避重连 <b class="mono">{{ states.backoff }}</b></span>
        <span v-if="states.connecting"><i class="dot info" /> 连接中 <b class="mono">{{ states.connecting }}</b></span>
        <span v-if="states.stopped"><i class="dot" /> 已停止 <b class="mono">{{ states.stopped }}</b></span>
        <span class="sep" />
        <span><span class="muted">设备侧采集</span> <b class="mono">{{ fmtNum(totals.produced) }}</b></span>
        <span><span class="muted">云端去重实收</span> <b class="mono">{{ fmtNum(cloudTotals.unique) }}</b></span>
        <span :class="{ 'c-warn': cloudTotals.duplicates > 0 }"><span class="muted">重复</span> <b class="mono">{{ fmtNum(cloudTotals.duplicates) }}</b></span>
        <span :class="{ 'c-danger': cloudTotals.missing > 0 }"><span class="muted">缺失</span> <b class="mono">{{ fmtNum(cloudTotals.missing) }}</b></span>
        <span><span class="muted">离线缓存积压</span> <b class="mono">{{ fmtNum(live.fleet?.buffer_len) }}</b></span>
      </div>
    </section>

    <div :class="['layout', { 'has-detail': !!selected }]">
      <section class="panel list">
        <div v-if="!live.tick" class="empty">{{ live.connected ? '正在等待第一帧实时快照…' : '实时通道未连接，正在重连…' }}</div>
        <div v-else-if="!live.devices.length" class="empty">还没有设备。用上面的表单添加一台车辆试试。</div>
        <DeviceList v-else :devices="live.devices" :shadow-by-id="live.shadowById" :selected-id="selectedId" @select="select" />
        <p v-if="live.devices.length" class="legend xs muted">
          点一行打开详情：实时采样、故障注入、远程指令。「采集」是遥测样本数，「已发」是交给 Broker 的全部发布次数（含 CAN 帧、状态、应答，以及补传和重发），「已确认」是收到 PUBACK 的次数；SP 是 CONNACK 里的 Session Present。
          「去重实收」是云端按序号去重后的遥测条数，应当追上「采集」；追不上的部分要么还在离线缓存里，要么已经丢了。
        </p>
      </section>

      <div v-if="selected" class="detail-mask" @click="select('')" />
      <aside v-if="selected" class="detail-wrap">
        <DeviceDetail :device="selected" :shadow="live.shadowById[selected.device_id]" :tab="tab" @update:tab="setTab" @close="select('')" @removed="select('')" />
      </aside>
      <aside v-else-if="selectedId && live.tick" class="detail-wrap">
        <div class="panel"><div class="empty">设备 <span class="mono">{{ selectedId }}</span> 不存在，可能已被删除。<button class="btn btn-sm" type="button" @click="select('')">返回列表</button></div></div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--sp-3);
  padding: var(--sp-3) var(--sp-4);
}
.f-kind {
  width: 112px;
}
.f-num {
  width: 104px;
}
.summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 18px;
  padding: 8px var(--sp-4);
  border-top: 1px solid var(--border);
  font-size: var(--fs-sm);
}
.summary > span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.summary .sep {
  width: 1px;
  height: 14px;
  background: var(--border-strong);
}
.c-warn b {
  color: var(--warn);
}
.c-danger b {
  color: var(--danger);
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sp-4);
  align-items: start;
}
.layout.has-detail {
  grid-template-columns: minmax(0, 1fr) 424px;
}
.list {
  overflow: hidden;
}
.legend {
  padding: 8px var(--sp-4) 10px;
  border-top: 1px solid var(--border);
  max-width: 110ch;
}
.detail-wrap {
  position: sticky;
  top: calc(var(--topbar-h) + var(--sp-3));
  max-height: calc(100dvh - var(--topbar-h) - var(--sp-5));
  overflow-y: auto;
  border-radius: var(--radius);
}
.detail-mask {
  display: none;
}
/* 中等宽度：详情改成右侧滑出层，列表保持全宽 */
@media (max-width: 1279px) {
  .layout,
  .layout.has-detail {
    grid-template-columns: minmax(0, 1fr);
  }
  .detail-mask {
    display: block;
    position: fixed;
    inset: var(--topbar-h) 0 0 0;
    z-index: 24;
    background: var(--overlay);
  }
  .detail-wrap {
    position: fixed;
    top: var(--topbar-h);
    right: 0;
    bottom: 0;
    z-index: 25;
    width: min(480px, 100vw);
    max-height: none;
    border-radius: 0;
    background: var(--surface);
    border-left: 1px solid var(--border-strong);
    overscroll-behavior: contain;
  }
  .detail-wrap :deep(.panel) {
    border: none;
    border-radius: 0;
  }
}
/* 手机：详情占满顶栏与底部标签栏之间 */
@media (max-width: 1023px) {
  .detail-wrap {
    top: calc(var(--topbar-h) + env(safe-area-inset-top, 0px));
    bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px));
  }
}
@media (max-width: 720px) {
  .toolbar {
    padding: var(--sp-3);
  }
  .toolbar .spacer {
    display: none;
  }
  .f-kind,
  .f-num {
    width: auto;
    flex: 1 1 96px;
  }
  .summary {
    padding: 8px var(--sp-3);
    gap: 4px 14px;
  }
  .summary .sep {
    display: none;
  }
  .legend {
    padding: 8px var(--sp-3);
  }
}
</style>
