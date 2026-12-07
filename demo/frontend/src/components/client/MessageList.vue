<script setup lang="ts">
// 收到的消息：最新的在最上面；只渲染最近 300 条，订阅全量上行时也不会卡。
import { Pause, Play, Trash2 } from 'lucide-vue-next'
import { computed, ref, shallowRef, watch } from 'vue'
import { fmtTime, prettyJson } from '@/lib/format'
import type { ReceivedMessage } from '@/lib/mqttx'
import { clearMessages, messages } from './session'

const RENDER_CAP = 300
const keyword = ref('')
const paused = ref(false)
const openSeq = ref<number | null>(null)
/** 暂停时冻结的快照 */
const frozen = shallowRef<ReceivedMessage[]>([])

watch(paused, (p) => {
  if (p) frozen.value = messages.value.slice()
})
const source = computed(() => (paused.value ? frozen.value : messages.value))
const filtered = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  const src = source.value
  const out: ReceivedMessage[] = []
  for (let i = src.length - 1; i >= 0 && out.length < RENDER_CAP; i--) {
    if (!k || src[i].topic.toLowerCase().includes(k)) out.push(src[i])
  }
  return out
})
const pendingWhilePaused = computed(() => {
  if (!paused.value) return 0
  const lastSeq = frozen.value.at(-1)?.seq ?? 0
  let n = 0
  for (let i = messages.value.length - 1; i >= 0 && messages.value[i].seq > lastSeq; i--) n++
  return n
})
function clear() {
  clearMessages()
  frozen.value = []
  openSeq.value = null
}
const preview = (m: ReceivedMessage) => (m.payload.length === 0 ? '（空载荷）' : m.text.length > 160 ? m.text.slice(0, 160) + '…' : m.text)
const propList = (m: ReceivedMessage) => Object.entries(m.properties ?? {}).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])
</script>

<template>
  <section class="panel msgs">
    <div class="panel-head">
      <h2>收到的消息</h2>
      <span class="badge mono">{{ messages.length }}</span>
      <span class="spacer" />
      <button class="btn btn-sm" :class="{ 'btn-warn': paused }" :aria-pressed="paused" @click="paused = !paused">
        <component :is="paused ? Play : Pause" aria-hidden="true" />{{ paused ? '继续' : '暂停' }}
      </button>
      <button class="btn btn-ghost btn-sm" :disabled="messages.length === 0" @click="clear()"><Trash2 aria-hidden="true" />清空</button>
    </div>
    <div class="bar">
      <div class="field">
        <label for="msg-filter">按主题关键字过滤</label>
        <input id="msg-filter" v-model="keyword" class="input mono" placeholder="例如 telemetry 或某个设备 ID" autocomplete="off" spellcheck="false" />
      </div>
      <p v-if="paused" class="xs warn-text">已暂停刷新，期间新到 {{ pendingWhilePaused }} 条；点「继续」后显示。</p>
      <p v-else-if="source.length > RENDER_CAP || keyword" class="faint xs">显示最近 {{ filtered.length }} 条{{ keyword ? '匹配的消息' : `（共缓存 ${messages.length} 条，最多 2000 条）` }}</p>
    </div>
    <div v-if="filtered.length === 0" class="empty">
      {{ messages.length === 0 ? '还没有收到消息。订阅一个主题，或让别的客户端向已订阅的主题发布。' : '没有主题包含这个关键字的消息，换个关键字试试。' }}
    </div>
    <ul v-else class="rows scroll-y">
      <li v-for="m in filtered" :key="m.seq" :class="['msg', { open: openSeq === m.seq }]">
        <button type="button" class="line" :aria-expanded="openSeq === m.seq" @click="openSeq = openSeq === m.seq ? null : m.seq">
          <span class="l1">
            <span :class="['badge', `qos${m.qos}`]">QoS {{ m.qos }}</span>
            <span v-if="m.retain" class="badge warn">RETAIN</span>
            <span v-if="m.dup" class="badge danger">DUP</span>
            <span class="mono small topic wrap-any">{{ m.topic }}</span>
          </span>
          <span class="l2 mono xs faint"><span class="ts">{{ fmtTime(m.ts, true) }}</span><span class="pv">{{ preview(m) }}</span></span>
        </button>
        <div v-if="openSeq === m.seq" class="detail">
          <dl class="kv">
            <dt>主题</dt><dd class="mono">{{ m.topic }}</dd>
            <dt>标志</dt><dd>QoS {{ m.qos }} · RETAIN={{ m.retain ? 1 : 0 }} · DUP={{ m.dup ? 1 : 0 }}<template v-if="m.packetId"> · 报文标识符 {{ m.packetId }}</template> · {{ m.payload.length }} 字节</dd>
            <template v-for="[k, v] in propList(m)" :key="k"><dt>{{ k }}</dt><dd class="mono">{{ v }}</dd></template>
          </dl>
          <pre class="code wrap">{{ m.payload.length ? prettyJson(m.text) : '（空载荷）' }}</pre>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.msgs {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.bar {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: var(--sp-3) var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.warn-text {
  color: var(--warn);
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 460px;
}
.msg {
  border-bottom: 1px solid var(--border);
}
.msg:last-child {
  border-bottom: none;
}
.line {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 7px var(--sp-4);
  border: none;
  background: none;
  text-align: left;
  cursor: pointer;
  color: inherit;
}
.line:hover,
.msg.open .line {
  background: var(--surface-2);
}
.l1 {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}
.l1 .badge {
  flex: none;
}
.l2 {
  display: flex;
  gap: 8px;
  min-width: 0;
}
.ts {
  flex: none;
}
.pv {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.detail {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-2) var(--sp-4) var(--sp-3);
  background: var(--surface-2);
}
.detail .code {
  max-height: 260px;
  overflow: auto;
}
</style>
