<script setup lang="ts">
// 发布面板：主题、载荷（JSON 校验与格式化）、QoS、保留、MQTT 5.0 属性；结果来自真实的 PUBACK / PUBREC。
import { AlertTriangle, Braces, Check, ChevronDown, ChevronRight, Loader, Plus, Send, X } from 'lucide-vue-next'
import { computed, reactive, ref } from 'vue'
import { fmtMs, fmtTime } from '@/lib/format'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'
import { client, connected, publish, pubResults, type Qos } from './session'

const app = useApp()
const live = useLive()
const draft = reactive({
  topic: 'lab/client/hello',
  payload: '{\n  "msg": "你好，MQTT"\n}',
  qos: 1 as Qos,
  retain: false,
  expiry: 0,
  responseTopic: '',
  correlation: '',
  contentType: '',
  userProps: [] as Array<{ k: string; v: string }>,
})
const propsOpen = ref(false)
const v5 = computed(() => (client.value?.version ?? 5) === 5)

const json = computed(() => {
  const t = draft.payload.trim()
  if (!t) return { kind: 'empty' as const, text: '空载荷（配合 RETAIN 可清除该主题的保留消息）' }
  if (!/^[[{"]/.test(t)) return { kind: 'text' as const, text: '纯文本载荷' }
  try {
    JSON.parse(t)
    return { kind: 'ok' as const, text: 'JSON 合法' }
  } catch (e) {
    return { kind: 'bad' as const, text: `JSON 语法有误：${e instanceof Error ? e.message : e}。改正后可点「格式化」，也可以按纯文本原样发布。` }
  }
})
const topicError = computed(() => {
  const t = draft.topic
  if (!t.trim()) return '主题不能为空'
  if (/[+#]/.test(t)) return '发布用的主题名不能含通配符 + 或 #'
  return ''
})
const bytes = computed(() => new TextEncoder().encode(draft.payload).length)
const propCount = computed(() => (draft.expiry > 0 ? 1 : 0) + (draft.responseTopic ? 1 : 0) + (draft.correlation ? 1 : 0) + (draft.contentType ? 1 : 0) + draft.userProps.filter((u) => u.k).length)

function format() {
  try {
    draft.payload = JSON.stringify(JSON.parse(draft.payload), null, 2)
  } catch {
    app.toast('载荷不是合法 JSON，无法格式化', 'warn')
  }
}
function resetProps() {
  Object.assign(draft, { expiry: 0, responseTopic: '', correlation: '', contentType: '', userProps: [] })
}
const templates = computed(() => {
  const tenant = app.meta?.tenant ?? 'demo'
  const veh = live.devices.find((d) => d.kind === 'veh' && d.state === 'online')?.device_id ?? live.devices.find((d) => d.kind === 'veh')?.device_id ?? 'LSVLAB00000000001'
  return [
    {
      label: '遥测样例',
      apply: () => {
        resetProps()
        Object.assign(draft, {
          topic: 'lab/client/telemetry', qos: 1, retain: false,
          payload: JSON.stringify({ ts: Date.now(), seq: 1, speed: 62.4, soc: 78.5, battery_temp: 31.2, motor_rpm: 5120, lat: 31.2304, lon: 121.4737, power: 'driving' }, null, 2),
          contentType: 'application/json',
        })
      },
    },
    {
      label: '下行指令（寻车）',
      apply: () => {
        resetProps()
        const cmdId = Math.random().toString(16).slice(2, 14)
        Object.assign(draft, {
          topic: `iov/v1/${tenant}/veh/${veh}/down/cmd`, qos: 1, retain: false,
          payload: JSON.stringify({ cmd_id: cmdId, type: 'find_car', params: {}, ts: Date.now() }, null, 2),
          expiry: 30, responseTopic: `iov/v1/${tenant}/veh/${veh}/up/reply`, correlation: cmdId,
          userProps: [{ k: 'issuer', v: 'web-client' }],
        })
        propsOpen.value = true
      },
    },
    {
      label: '保留的状态消息',
      apply: () => {
        resetProps()
        Object.assign(draft, { topic: 'lab/client/status', qos: 1, retain: true, payload: JSON.stringify({ online: true, reason: 'connected', ts: Date.now() }, null, 2) })
      },
    },
  ]
})

function submit() {
  if (topicError.value || !connected.value) return
  publish({
    topic: draft.topic.trim(), payload: draft.payload, qos: draft.qos, retain: draft.retain,
    expiry: draft.expiry, responseTopic: draft.responseTopic, correlation: draft.correlation, contentType: draft.contentType, userProps: draft.userProps,
  })
}
const rcHex = (rc?: number) => (rc === undefined ? '' : `0x${rc.toString(16).toUpperCase().padStart(2, '0')}`)
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>发布</h2>
      <span class="spacer" />
      <div class="row-wrap tpl" aria-label="载荷模板">
        <button v-for="t in templates" :key="t.label" type="button" class="btn btn-ghost btn-sm" @click="t.apply()">{{ t.label }}</button>
      </div>
    </div>
    <form class="panel-body col" @submit.prevent="submit()">
      <div class="field">
        <label for="pub-topic">主题</label>
        <input id="pub-topic" v-model="draft.topic" :class="['input mono', { bad: !!topicError }]" autocomplete="off" spellcheck="false" :aria-invalid="!!topicError" />
        <span v-if="topicError" class="hint err">{{ topicError }}</span>
      </div>
      <div class="field">
        <div class="row">
          <label for="pub-payload">载荷</label>
          <span class="spacer" />
          <span class="faint xs mono">{{ bytes }} 字节</span>
          <button type="button" class="btn btn-ghost btn-sm" :disabled="json.kind !== 'ok'" @click="format()"><Braces aria-hidden="true" />格式化</button>
        </div>
        <textarea id="pub-payload" v-model="draft.payload" class="textarea" rows="5" spellcheck="false" />
        <span :class="['hint', { err: json.kind === 'bad', good: json.kind === 'ok' }]">{{ json.text }}</span>
      </div>
      <div class="row-wrap opts">
        <div class="field">
          <span class="field-label" id="pub-qos">QoS</span>
          <div class="seg" role="group" aria-labelledby="pub-qos">
            <button v-for="q in [0, 1, 2]" :key="q" type="button" :aria-pressed="draft.qos === q" @click="draft.qos = q as Qos">{{ q }}</button>
          </div>
        </div>
        <label class="check"><input v-model="draft.retain" type="checkbox" />保留（RETAIN）</label>
        <span class="spacer" />
        <button class="btn btn-primary" type="submit" :disabled="!connected || !!topicError"><Send aria-hidden="true" />发布</button>
      </div>

      <div v-if="v5" class="v5">
        <button type="button" class="toggle" :aria-expanded="propsOpen" @click="propsOpen = !propsOpen">
          <component :is="propsOpen ? ChevronDown : ChevronRight" :size="14" aria-hidden="true" />MQTT 5.0 属性
          <span v-if="propCount" class="badge accent">已设 {{ propCount }} 项</span>
        </button>
        <div v-if="propsOpen" class="col v5-body">
          <div class="grid two">
            <div class="field"><label for="pub-exp">消息过期间隔（秒，0 为不过期）</label><input id="pub-exp" v-model.number="draft.expiry" class="input mono" type="number" min="0" inputmode="numeric" /></div>
            <div class="field"><label for="pub-ct">内容类型</label><input id="pub-ct" v-model="draft.contentType" class="input mono" placeholder="application/json" autocomplete="off" /></div>
            <div class="field"><label for="pub-rt">响应主题</label><input id="pub-rt" v-model="draft.responseTopic" class="input mono" autocomplete="off" spellcheck="false" /></div>
            <div class="field"><label for="pub-cd">关联数据</label><input id="pub-cd" v-model="draft.correlation" class="input mono" autocomplete="off" spellcheck="false" /></div>
          </div>
          <div class="field">
            <span class="field-label">用户属性</span>
            <div v-for="(u, i) in draft.userProps" :key="i" class="row up">
              <input v-model="u.k" class="input mono" :aria-label="`第 ${i + 1} 个用户属性的名称`" placeholder="名称" autocomplete="off" />
              <input v-model="u.v" class="input mono" :aria-label="`第 ${i + 1} 个用户属性的值`" placeholder="值" autocomplete="off" />
              <button type="button" class="btn btn-ghost btn-icon btn-sm" :aria-label="`删除第 ${i + 1} 个用户属性`" @click="draft.userProps.splice(i, 1)"><X aria-hidden="true" /></button>
            </div>
            <button type="button" class="btn btn-sm add" @click="draft.userProps.push({ k: '', v: '' })"><Plus aria-hidden="true" />添加用户属性</button>
          </div>
        </div>
      </div>
      <p v-if="!connected" class="faint xs">先建立连接，才能发布。</p>
    </form>

    <ul v-if="pubResults.length" class="results" aria-live="polite">
      <li v-for="r in pubResults" :key="r.id" class="res">
        <component :is="r.state === 'ok' ? Check : r.state === 'pending' ? Loader : AlertTriangle" :size="14" aria-hidden="true" :class="['ico', r.state]" />
        <span class="mono xs faint">{{ fmtTime(r.ts) }}</span>
        <span :class="['badge', `qos${r.qos}`]">QoS {{ r.qos }}</span>
        <span class="mono xs truncate topic" :title="r.topic">{{ r.topic }}</span>
        <span v-if="r.state === 'pending'" class="xs info">{{ r.qos === 0 ? '发送中' : '等待确认…（PUBACK 没回来就会一直等）' }}</span>
        <span v-else-if="r.state === 'ok'" class="xs ok">
          {{ r.qos === 0 ? '已写出，无确认' : `确认走完 ${fmtMs(r.ms)}` }}<template v-if="r.reasonCode">，原因码 {{ rcHex(r.reasonCode) }} {{ r.reason }}</template>
        </span>
        <span v-else class="xs danger">被拒绝 {{ rcHex(r.reasonCode) }} {{ r.reason }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.input.bad {
  border-color: var(--danger);
}
.hint.err {
  color: var(--danger);
}
.hint.good {
  color: var(--ok);
}
.tpl {
  gap: 2px;
  justify-content: flex-end;
}
.panel-head {
  flex-wrap: wrap;
}
.opts {
  align-items: flex-end;
  gap: var(--sp-3);
}
.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
@media (max-width: 560px) {
  .two {
    grid-template-columns: minmax(0, 1fr);
  }
}
.v5 {
  border-top: 1px dashed var(--border);
  padding-top: var(--sp-2);
}
.toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  border: none;
  background: none;
  padding: 0;
  cursor: pointer;
  color: var(--text-2);
  font-size: var(--fs-sm);
  font-weight: 550;
}
.toggle:hover {
  color: var(--text);
}
.v5-body {
  margin-top: var(--sp-2);
}
.up {
  margin-bottom: 4px;
}
.add {
  align-self: flex-start;
}
.results {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--border);
}
.res {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding: 6px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.res:last-child {
  border-bottom: none;
}
.topic {
  max-width: 220px;
}
.ico.ok, .ok {
  color: var(--ok);
}
.ico.pending, .info {
  color: var(--info);
}
.ico.rejected, .danger {
  color: var(--danger);
}
</style>
