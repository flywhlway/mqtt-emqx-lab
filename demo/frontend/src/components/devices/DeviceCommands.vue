<script setup lang="ts">
// 远程指令与 OTA：云端业务服务带「响应主题 + 关联数据 + 消息过期时间」发布到 down/cmd，车端执行后回到 up/reply。
import { Check, Send } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '@/lib/api'
import { fmtMs, fmtTime } from '@/lib/format'
import type { CommandRecord, DeviceSnapshot, Shadow } from '@/lib/types'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'

const props = defineProps<{ device: DeviceSnapshot; shadow?: Shadow }>()
const app = useApp()
const live = useLive()
const expiry = ref(30)
const otaVersion = ref('2.5.0')
const otaSize = ref(120)
const history = ref<CommandRecord[]>([])
const loading = ref(true)
const sending = ref('')

const types = computed(() => app.meta?.command_types[props.device.kind] ?? [])
const plain = computed(() => types.value.filter((t) => t.type !== 'ota_start'))
const hasOta = computed(() => types.value.some((t) => t.type === 'ota_start'))
const labelOf = (type: string) => types.value.find((t) => t.type === type)?.label ?? type

const STATE: Record<string, { label: string; tone: string; hint: string }> = {
  sending: { label: '发送中', tone: 'info', hint: '正在发布到 Broker' },
  sent: { label: '已发出', tone: 'info', hint: 'Broker 已收下。设备离线时由持久会话代存，等它上线' },
  ok: { label: '成功', tone: 'ok', hint: '车端执行成功并已应答' },
  rejected: { label: '被拒', tone: 'warn', hint: '车端收到了，但拒绝执行' },
  expired: { label: '过期', tone: 'danger', hint: '过期时间内没收到应答，Broker 不再投递这条指令' },
}

let seq = 0
async function load() {
  const id = props.device.device_id
  const my = ++seq
  try {
    const r = await api.commands(id, 30)
    if (my === seq) history.value = r
  } catch {
    /* 下一次事件到来时会再取 */
  } finally {
    if (my === seq) loading.value = false
  }
}
watch(() => props.device.device_id, () => {
  history.value = []
  loading.value = true
  load()
}, { immediate: true })
// 指令的每个阶段（发出、车端收到、应答、过期）后端都会推一条 cmd 事件，收到就重新取列表
const off = live.on('cmd', (e: any) => e.device_id === props.device.device_id && load())
onBeforeUnmount(off)

async function send(type: string, params?: Record<string, unknown>) {
  sending.value = type
  const r = await app.run(() => api.sendCommand({ device_id: props.device.device_id, type, params, expiry_s: Number(expiry.value) || 30 }))
  sending.value = ''
  if (r) {
    app.toast(`指令「${labelOf(type)}」已交给 Broker，等待车端应答`, 'info')
    load()
  }
}

// ---- OTA 进度（云端从 up/ota 主题实际收到的）----
const OTA_STAGES = [
  { key: 'downloading', label: '下载' },
  { key: 'verifying', label: '校验' },
  { key: 'installing', label: '安装' },
  { key: 'success', label: '完成' },
]
const ota = computed(() => props.shadow?.ota ?? null)
const otaIdx = computed(() => OTA_STAGES.findIndex((s) => s.key === ota.value?.stage))
const otaRunning = computed(() => !!ota.value && !['success', 'failed'].includes(ota.value.stage))
</script>

<template>
  <div class="col">
    <div v-if="!types.length" class="empty">这类设备不接受远程指令。</div>
    <template v-else>
      <div class="row-wrap send-row">
        <div class="field exp">
          <label :for="`exp-${device.device_id}`">过期秒数</label>
          <input :id="`exp-${device.device_id}`" v-model.number="expiry" class="input mono" type="number" min="1" max="3600" />
        </div>
        <div class="row-wrap btns">
          <button v-for="t in plain" :key="t.type" class="btn btn-sm cmd-btn" type="button" :disabled="sending === t.type" @click="send(t.type)">
            <Send aria-hidden="true" />{{ t.label }}
          </button>
        </div>
      </div>
      <p class="xs muted">过期秒数写进 PUBLISH 的 Message Expiry Interval。设备离线时指令留在会话队列里，超过这个时间 Broker 就丢弃它，避免车辆上线后执行一条早已过时的指令。</p>

      <section v-if="hasOta" class="ota">
        <div class="row-wrap">
          <b class="small">OTA 升级</b>
          <span class="xs muted">当前固件 <span class="mono">{{ device.sample?.fw ?? '—' }}</span></span>
          <span class="row"><label class="xs muted" :for="`ov-${device.device_id}`">目标版本</label>
            <input :id="`ov-${device.device_id}`" v-model="otaVersion" class="input mono ota-in" /></span>
          <span class="row"><label class="xs muted" :for="`os-${device.device_id}`">包大小 MB</label>
            <input :id="`os-${device.device_id}`" v-model.number="otaSize" class="input mono ota-in" type="number" min="1" /></span>
          <button class="btn btn-sm btn-primary" type="button" :disabled="otaRunning || sending === 'ota_start'"
            @click="send('ota_start', { version: otaVersion, size_mb: Number(otaSize) || 120 })">下发升级</button>
        </div>
        <div v-if="ota" class="ota-run">
          <div class="xs muted">
            任务 <span class="mono">{{ ota.task_id }}</span> · <span class="mono">{{ ota.from }} → {{ ota.version }}</span> · 最近上报 <span class="mono">{{ fmtTime(ota.ts) }}</span>
          </div>
          <ol class="stages">
            <li v-for="(s, i) in OTA_STAGES" :key="s.key" :class="{ done: i < otaIdx || ota.stage === 'success', now: i === otaIdx && ota.stage !== 'success' }">
              <span class="step-ic"><Check v-if="i < otaIdx || ota.stage === 'success'" :size="12" aria-hidden="true" /><template v-else>{{ i + 1 }}</template></span>{{ s.label }}
            </li>
          </ol>
          <div class="bar" role="progressbar" :aria-valuenow="ota.progress" aria-valuemin="0" aria-valuemax="100" aria-label="下载进度">
            <i :style="{ width: ota.progress + '%' }" />
          </div>
          <div class="xs muted">下载进度 <span class="mono">{{ ota.progress }}%</span>。断线时暂停，恢复后从原进度续传；安装阶段车辆驻车。</div>
        </div>
        <div v-else class="xs faint">云端还没收到这台车的 OTA 进度上报。</div>
      </section>

      <section>
        <div class="row hist-head"><b class="small">指令历史</b><span class="xs muted">状态随应答实时更新</span></div>
        <div v-if="loading" class="empty">正在读取指令历史…</div>
        <div v-else-if="!history.length" class="empty">还没给这台设备发过指令。</div>
        <ul v-else class="hist">
          <li v-for="c in history" :key="c.cmd_id">
            <div class="row">
              <b class="small">{{ labelOf(c.cmd_type) }}</b>
              <span :class="['badge', STATE[c.state]?.tone]" :title="STATE[c.state]?.hint">{{ STATE[c.state]?.label ?? c.state }}</span>
              <span class="spacer" />
              <span v-if="c.latency_ms !== null" class="mono xs" title="从发布到收到应答的耗时">{{ fmtMs(c.latency_ms) }}</span>
              <span class="mono xs faint">{{ fmtTime(c.created_ts) }}</span>
            </div>
            <div class="xs muted wrap-any">
              <template v-if="c.reply">车端回复：{{ c.reply.detail }}<span class="faint">（执行 {{ fmtMs(c.reply.exec_ms) }}）</span></template>
              <template v-else>{{ STATE[c.state]?.hint }}</template>
              <span class="faint"> · 过期 {{ c.expiry_s }} 秒</span>
            </div>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.send-row {
  align-items: flex-end;
}
.exp {
  width: 96px;
}
.btns {
  flex: 1;
  min-width: 0;
}
.cmd-btn svg {
  color: var(--down);
}
.ota {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.ota-in {
  width: 68px;
  min-height: 28px;
  padding: 2px 8px;
}
.ota-run {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.stages {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  font-size: var(--fs-sm);
  color: var(--text-3);
}
.stages li {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.step-ic {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1px solid var(--border-strong);
  font-family: var(--font-mono);
  font-size: 10.5px;
}
.stages li.done {
  color: var(--ok);
}
.stages li.done .step-ic {
  border-color: var(--ok);
  background: var(--ok-soft);
}
.stages li.now {
  color: var(--text);
  font-weight: 600;
}
.stages li.now .step-ic {
  border-color: var(--down);
  color: var(--down);
}
.bar {
  height: 8px;
  border-radius: 4px;
  background: var(--surface-3);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--down);
  transition: width var(--dur);
}
.hist-head {
  margin-bottom: 4px;
}
.hist {
  list-style: none;
  margin: 0;
  padding: 0;
}
.hist li {
  padding: 7px 0;
  border-bottom: 1px solid var(--border);
}
.hist li:last-child {
  border-bottom: none;
}
</style>
