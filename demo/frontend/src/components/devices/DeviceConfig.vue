<script setup lang="ts">
// 连接参数编辑：上报间隔与 QoS 立即生效；keepalive / clean_start / session_expiry 写在 CONNECT 报文里，要下次重连才生效。
import { Save } from 'lucide-vue-next'
import { computed, reactive, ref, watch } from 'vue'
import { api } from '@/lib/api'
import type { DeviceConfig, DeviceSnapshot } from '@/lib/types'
import { useApp } from '@/stores/app'

const props = defineProps<{ device: DeviceSnapshot }>()
const app = useApp()
const form = reactive({ interval_s: 1, qos: 1 as 0 | 1, keepalive: 20, clean_start: false, session_expiry_s: 3600 })
const saving = ref(false)

function reset() {
  const c = props.device.config
  Object.assign(form, { interval_s: c.interval_s, qos: c.qos, keepalive: c.keepalive, clean_start: c.clean_start, session_expiry_s: c.session_expiry_s })
}
// 只在换设备时回填，避免每秒快照把正在编辑的值冲掉
watch(() => props.device.device_id, reset, { immediate: true })

const changed = computed(() => {
  const c = props.device.config
  const out: Partial<Pick<DeviceConfig, 'interval_s' | 'qos' | 'keepalive' | 'clean_start' | 'session_expiry_s'>> = {}
  if (Number(form.interval_s) !== c.interval_s) out.interval_s = Number(form.interval_s)
  if (form.qos !== c.qos) out.qos = form.qos
  if (Number(form.keepalive) !== c.keepalive) out.keepalive = Number(form.keepalive)
  if (form.clean_start !== c.clean_start) out.clean_start = form.clean_start
  if (Number(form.session_expiry_s) !== c.session_expiry_s) out.session_expiry_s = Number(form.session_expiry_s)
  return out
})
const dirty = computed(() => Object.keys(changed.value).length > 0)
const needsReconnect = computed(() => 'keepalive' in changed.value || 'clean_start' in changed.value || 'session_expiry_s' in changed.value)

async function save() {
  saving.value = true
  const body = changed.value
  const r = await app.run(() => api.patchDevice(props.device.device_id, body),
    needsReconnect.value ? '已保存。连接类参数要等下次重连才生效，可用「掐线」触发一次重连' : '已保存，立即生效')
  saving.value = false
  if (r) Object.assign(form, { interval_s: r.config.interval_s, qos: r.config.qos, keepalive: r.config.keepalive, clean_start: r.config.clean_start, session_expiry_s: r.config.session_expiry_s })
}
</script>

<template>
  <form class="col" @submit.prevent="save">
    <div class="group">
      <div class="group-title">发布参数 <span class="badge ok">立即生效</span></div>
      <div class="grid cols-2f">
        <div class="field">
          <label :for="`iv-${device.device_id}`">上报间隔（秒）</label>
          <input :id="`iv-${device.device_id}`" v-model.number="form.interval_s" class="input mono" type="number" min="0.2" max="60" step="0.1" />
          <span class="hint">0.2 ～ 60，越小上行速率越高</span>
        </div>
        <div class="field">
          <span class="field-label">遥测 QoS</span>
          <div class="seg" role="group" aria-label="遥测 QoS">
            <button type="button" :aria-pressed="form.qos === 0" @click="form.qos = 0">QoS 0</button>
            <button type="button" :aria-pressed="form.qos === 1" @click="form.qos = 1">QoS 1</button>
          </div>
          <span class="hint">{{ form.qos === 0 ? '发出即忘，不等 PUBACK；断网期间的数据直接丢' : '等 PUBACK，超时进离线缓存，恢复后补传' }}</span>
        </div>
      </div>
    </div>
    <div class="group">
      <div class="group-title">CONNECT 参数 <span class="badge warn">下次重连生效</span></div>
      <div class="grid cols-2f">
        <div class="field">
          <label :for="`ka-${device.device_id}`">Keep Alive（秒）</label>
          <input :id="`ka-${device.device_id}`" v-model.number="form.keepalive" class="input mono" type="number" min="5" max="600" step="1" />
          <span class="hint">Broker 在 1.5 倍时长内没收到任何报文就判定掉线并发遗嘱</span>
        </div>
        <div class="field">
          <label :for="`se-${device.device_id}`">Session Expiry（秒）</label>
          <input :id="`se-${device.device_id}`" v-model.number="form.session_expiry_s" class="input mono" type="number" min="0" max="86400" step="1" />
          <span class="hint">断开后 Broker 保留会话（订阅、离线消息）多久；0 表示断开即清</span>
        </div>
      </div>
      <label class="check"><input v-model="form.clean_start" type="checkbox" />Clean Start：重连时丢弃旧会话，从头开始</label>
    </div>
    <div class="row">
      <button class="btn btn-primary" type="submit" :disabled="!dirty || saving"><Save aria-hidden="true" />保存参数</button>
      <button class="btn btn-ghost" type="button" :disabled="!dirty" @click="reset">还原</button>
      <span v-if="needsReconnect" class="xs muted">本次修改含连接类参数，保存后需重连</span>
    </div>
  </form>
</template>

<style scoped>
.group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
.group-title {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  font-size: var(--fs-sm);
  font-weight: 600;
}
.cols-2f {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
@media (max-width: 420px) {
  .cols-2f {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
