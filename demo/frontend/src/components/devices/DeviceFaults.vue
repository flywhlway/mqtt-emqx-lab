<script setup lang="ts">
// 故障注入：数据类改的是车端采样值，网络类由故障注入代理在传输层制造。每个故障都写明它在链路上造成什么。
import { Eraser } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import ConfirmButton from './ConfirmButton.vue'
import { api } from '@/lib/api'
import { FAULT_LABEL } from '@/lib/format'
import type { DeviceSnapshot } from '@/lib/types'
import { useApp } from '@/stores/app'

const props = defineProps<{ device: DeviceSnapshot }>()
const app = useApp()
const duration = ref(30)
const delayMs = ref(800)
const dtc = ref('')
const busy = ref('')

interface FaultDef {
  fault: string
  effect: string
  timed: boolean
}
const DATA_FAULTS: FaultDef[] = [
  { fault: 'overheat', timed: true, effect: '电池温度升到 55℃ 以上。EMQX 规则引擎逐条判断阈值，几乎立刻产生告警。' },
  { fault: 'overspeed', timed: true, effect: '车速拉到约 138 km/h 并保持。Flink 按 10 秒窗口统计，窗口关闭后才出告警。' },
  { fault: 'low_soc', timed: true, effect: '电量压到 10% 以下，触发规则引擎的低电量告警。' },
  { fault: 'dtc', timed: false, effect: '上报一条故障码事件（带冻结帧），经规则引擎写入 Kafka 的 iov.events.dtc。' },
]
const NET_FAULTS: FaultDef[] = [
  { fault: 'tunnel', timed: true, effect: '上下行全部丢弃，像进了隧道。设备心跳超时后进入退避重连，期间数据进离线缓存，恢复后补传。' },
  { fault: 'weak', timed: true, effect: '每个报文都晚一段时间才到。PUBACK 变慢，端到端延迟上升，但不丢数据。' },
  { fault: 'ack_loss', timed: true, effect: '只丢下行：消息其实到了 Broker，但 PUBACK 回不来。设备超时重发，云端会看到重复。' },
]
const isVeh = computed(() => props.device.kind === 'veh')
const active = computed(() => Object.entries(props.device.faults))
const dtcCatalog = computed(() => app.meta?.dtc_catalog ?? [])

async function inject(fault: string) {
  busy.value = fault
  const r = await app.run(() => api.injectFault(props.device.device_id, {
    fault, duration_s: Number(duration.value) || 30, delay_ms: Number(delayMs.value) || 0, dtc: fault === 'dtc' ? dtc.value || undefined : undefined,
  }))
  busy.value = ''
  if (!r) return
  if (fault === 'cut') app.toast(`已掐断 ${r.links_cut ?? 0} 条 TCP 连接。Broker 会代发遗嘱，设备按退避策略自动重连`, 'warn')
  else if (fault === 'dtc') app.toast(`已上报故障码 ${r.dtc?.dtc ?? r.dtc ?? ''}`, 'ok')
  else app.toast(`已注入「${FAULT_LABEL[fault] ?? fault}」，持续 ${duration.value} 秒；可随时点「清除故障」撤销`, 'ok')
}
async function clear() {
  await app.run(() => api.clearFaults(props.device.device_id), '已清除该设备的全部故障与网络策略')
}
</script>

<template>
  <div class="col">
    <div class="row-wrap">
      <div class="field dur">
        <label :for="`dur-${device.device_id}`">持续秒数</label>
        <input :id="`dur-${device.device_id}`" v-model.number="duration" class="input mono" type="number" min="1" max="600" />
      </div>
      <span class="spacer" />
      <div v-if="active.length" class="row-wrap">
        <span v-for="[f, left] in active" :key="f" class="badge warn">{{ FAULT_LABEL[f] ?? f }} 剩 <span class="mono">{{ Math.ceil(left) }}s</span></span>
      </div>
      <button class="btn btn-sm" type="button" :disabled="!active.length" @click="clear"><Eraser aria-hidden="true" />清除故障</button>
    </div>

    <section class="group">
      <h4 class="group-title">数据类 <span class="xs muted">改车端采样值，网络是通的</span></h4>
      <p v-if="!isVeh" class="note">数据类故障只对车辆有效，充电桩和传感器可以试下面的网络类故障。</p>
      <div v-for="f in DATA_FAULTS" :key="f.fault" class="fault">
        <div class="fault-main">
          <div class="fault-name">{{ FAULT_LABEL[f.fault] }} <code class="inline">{{ f.fault }}</code></div>
          <p class="xs muted">{{ f.effect }}</p>
          <select v-if="f.fault === 'dtc'" v-model="dtc" class="select mono dtc" aria-label="选择故障码" :disabled="!isVeh">
            <option value="">随机一个故障码</option>
            <option v-for="c in dtcCatalog" :key="c.dtc" :value="c.dtc">{{ c.dtc }} · {{ c.ecu }} · {{ c.description }}</option>
          </select>
        </div>
        <button class="btn btn-sm btn-warn" type="button" :disabled="!isVeh || busy === f.fault" @click="inject(f.fault)">{{ f.timed ? '注入' : '上报' }}</button>
      </div>
    </section>

    <section class="group">
      <h4 class="group-title">网络类 <span class="xs muted">由故障注入代理在 TCP 层制造</span></h4>
      <div class="fault">
        <div class="fault-main">
          <div class="fault-name">{{ FAULT_LABEL.cut }} <code class="inline">cut</code></div>
          <p class="xs muted">直接掐断这台设备的 TCP 连接，没有 DISCONNECT 报文。Broker 发布它的遗嘱消息（离线状态），设备随后退避重连。</p>
        </div>
        <ConfirmButton label="掐线" confirm-label="确认掐线" tone="danger" small :disabled="busy === 'cut'" @confirm="inject('cut')" />
      </div>
      <div v-for="f in NET_FAULTS" :key="f.fault" class="fault">
        <div class="fault-main">
          <div class="fault-name">{{ FAULT_LABEL[f.fault] }} <code class="inline">{{ f.fault }}</code></div>
          <p class="xs muted">{{ f.effect }}</p>
          <div v-if="f.fault === 'weak'" class="row delay">
            <label class="xs muted" :for="`dl-${device.device_id}`">时延</label>
            <input :id="`dl-${device.device_id}`" v-model.number="delayMs" class="input mono" type="number" min="0" max="10000" step="100" />
            <span class="xs faint">毫秒</span>
          </div>
        </div>
        <button class="btn btn-sm btn-warn" type="button" :disabled="busy === f.fault" @click="inject(f.fault)">注入</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.dur {
  width: 110px;
}
.group {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.group-title {
  margin: 0;
  padding: 7px 10px;
  font-size: var(--fs-sm);
  font-weight: 600;
  background: var(--surface-2);
  border-bottom: 1px solid var(--border);
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
}
.group-title .muted {
  font-weight: 400;
  margin-left: 6px;
}
.group .note {
  margin: 8px 10px 0;
}
.fault {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-3);
  padding: 9px 10px;
  border-bottom: 1px solid var(--border);
}
.fault:last-child {
  border-bottom: none;
}
.fault-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.fault-name {
  font-size: var(--fs-sm);
  font-weight: 600;
}
.dtc {
  margin-top: 3px;
}
.delay {
  margin-top: 3px;
}
.delay .input {
  width: 110px;
}
</style>
