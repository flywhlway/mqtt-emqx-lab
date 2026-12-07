<script setup lang="ts">
// 订阅管理：新增订阅（过滤器实时校验）、已订阅列表（展示 SUBACK 的真实结果）、退订。
import { Plus, X } from 'lucide-vue-next'
import { computed, reactive } from 'vue'
import { validateFilter } from '@/lib/mqtt-codec'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'
import { client, connected, subs, subscribe, unsubscribe, type Qos } from './session'

const app = useApp()
const live = useLive()
const draft = reactive({ filter: 'lab/client/#', qos: 1 as Qos, nl: false, rap: false, rh: 0 as 0 | 1 | 2 })
const v5 = computed(() => (client.value?.version ?? 5) === 5)
const error = computed(() => (draft.filter ? validateFilter(draft.filter.trim()) : null))
const isShare = computed(() => draft.filter.startsWith('$share/'))

const presets = computed(() => {
  const tenant = app.meta?.tenant ?? '+'
  const veh = live.devices.find((d) => d.kind === 'veh')?.device_id
  return [
    { label: '全部上行', filter: 'iov/v1/+/+/+/up/#' },
    { label: veh ? `${veh.slice(-4)} 的遥测` : '某辆车的遥测', filter: `iov/v1/${tenant}/veh/${veh ?? '+'}/up/telemetry` },
    { label: '全部状态', filter: 'iov/v1/+/+/+/up/status' },
    { label: '$SYS 客户端事件', filter: '$SYS/brokers/+/clients/#' },
    { label: '共享订阅', filter: '$share/g1/iov/v1/+/veh/+/up/telemetry' },
  ]
})

function submit() {
  const filter = draft.filter.trim()
  if (!filter || validateFilter(filter)) return
  void subscribe({ filter, qos: draft.qos, nl: v5.value && draft.nl, rap: v5.value && draft.rap, rh: v5.value ? draft.rh : 0 })
}
const rcHex = (rc?: number) => (rc === undefined ? '' : `0x${rc.toString(16).toUpperCase().padStart(2, '0')}`)
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>订阅</h2>
      <span class="spacer" />
      <span class="faint xs">{{ subs.filter((s) => s.state === 'ok').length }} 条生效</span>
    </div>
    <form class="panel-body col" @submit.prevent="submit()">
      <div class="field">
        <label for="sub-filter">主题过滤器</label>
        <input id="sub-filter" v-model="draft.filter" :class="['input mono', { bad: !!error }]" autocomplete="off" spellcheck="false"
          :aria-invalid="!!error" aria-describedby="sub-hint" />
        <span id="sub-hint" :class="['hint', { err: !!error }]">
          {{ error ? `${error}。例如 a/+/c 或 a/#` : isShare ? '共享订阅：同一个组里的客户端轮流收消息，格式是 $share/{组名}/{过滤器}' : '+ 匹配一层，# 匹配剩余所有层（只能放最后）' }}
        </span>
      </div>
      <div class="row-wrap presets" aria-label="常用订阅预设">
        <button v-for="p in presets" :key="p.filter" type="button" class="chip" :title="p.filter" @click="draft.filter = p.filter">{{ p.label }}</button>
      </div>
      <div class="row-wrap opts">
        <div class="field">
          <span class="field-label" id="sub-qos">QoS</span>
          <div class="seg" role="group" aria-labelledby="sub-qos">
            <button v-for="q in [0, 1, 2]" :key="q" type="button" :aria-pressed="draft.qos === q" @click="draft.qos = q as Qos">{{ q }}</button>
          </div>
        </div>
        <div v-if="v5" class="field grow">
          <label for="sub-rh">Retain Handling</label>
          <select id="sub-rh" v-model.number="draft.rh" class="select">
            <option :value="0">0 · 订阅时就发保留消息</option>
            <option :value="1">1 · 只在新建订阅时发</option>
            <option :value="2">2 · 不发保留消息</option>
          </select>
        </div>
      </div>
      <div v-if="v5" class="row-wrap">
        <label class="check" title="自己发布的消息不再发回给自己"><input v-model="draft.nl" type="checkbox" />No Local</label>
        <label class="check" title="转发时保留发布者原来的 RETAIN 标志"><input v-model="draft.rap" type="checkbox" />Retain As Published</label>
      </div>
      <button class="btn" type="submit" :disabled="!connected || !!error || !draft.filter.trim()"><Plus aria-hidden="true" />订阅</button>
      <p v-if="!connected" class="faint xs">先建立连接，才能订阅。</p>
    </form>

    <ul v-if="subs.length" class="list">
      <li v-for="s in subs" :key="s.filter" class="item">
        <div class="main">
          <div class="mono small wrap-any">{{ s.filter }}</div>
          <div class="row-wrap meta">
            <span v-if="s.state === 'pending'" class="badge info">等待 SUBACK</span>
            <span v-else-if="s.state === 'ok'" :class="['badge', `qos${s.granted}`]">授予 QoS {{ s.granted }}</span>
            <span v-else class="badge danger">被拒绝 {{ rcHex(s.reasonCode) }} {{ s.reason }}</span>
            <span v-if="s.state === 'ok' && s.granted !== s.qos" class="faint xs">请求的是 QoS {{ s.qos }}</span>
            <span v-if="s.nl" class="badge">No Local</span>
            <span v-if="s.rap" class="badge">RAP</span>
            <span v-if="s.rh" class="badge">RH={{ s.rh }}</span>
            <span v-if="s.restored" class="badge info">会话恢复</span>
          </div>
        </div>
        <button class="btn btn-ghost btn-icon btn-sm" :aria-label="s.state === 'ok' ? `退订 ${s.filter}` : `移除 ${s.filter}`" :title="s.state === 'ok' ? '退订' : '移除'"
          @click="unsubscribe(s.filter)"><X aria-hidden="true" /></button>
      </li>
    </ul>
    <div v-else class="none faint small">还没有订阅。</div>
  </section>
</template>

<style scoped>
.input.bad {
  border-color: var(--danger);
}
.hint.err {
  color: var(--danger);
}
.chip {
  border: 1px solid var(--border-strong);
  background: var(--surface-2);
  color: var(--text-2);
  border-radius: 999px;
  padding: 2px 10px;
  min-height: 26px;
  font-size: var(--fs-xs);
  cursor: pointer;
}
.chip:hover {
  background: var(--surface-3);
  color: var(--text);
}
.opts {
  align-items: flex-end;
  gap: var(--sp-3);
}
.grow {
  flex: 1 1 150px;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--border);
}
.item {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-2);
  padding: 8px var(--sp-3) 8px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.item:last-child {
  border-bottom: none;
}
.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.meta {
  gap: 6px;
}
.none {
  padding: var(--sp-3) var(--sp-4);
  border-top: 1px solid var(--border);
}
@media (max-width: 720px) {
  .chip {
    min-height: 32px;
  }
}
</style>
