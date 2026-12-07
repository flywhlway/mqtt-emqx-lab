<script setup lang="ts">
// 保留消息：列表 → 点开看载荷（接口返回 base64，这里解码）→ 删除（两步确认）。
import { Trash2, X } from 'lucide-vue-next'
import { computed, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import { fmtAgo, prettyJson } from '@/lib/format'
import { hex, looksLikeText } from '@/lib/mqtt-codec'
import { useApp } from '@/stores/app'
import { decodeBase64, useEmqxTopics, usePolling } from './data'

const app = useApp()
const { retained, loaded, error, reload } = useEmqxTopics()
usePolling(reload, 5000)
const keyword = ref('')
const selected = ref('')
const detail = shallowRef<any | null>(null)
const detailError = ref('')
const confirming = ref(false)
const deleting = ref(false)

const shown = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  return k ? retained.value.filter((r) => r.topic.toLowerCase().includes(k)) : retained.value
})
const payload = computed(() => {
  if (!detail.value) return null
  const bytes = decodeBase64(detail.value.payload ?? '')
  const text = looksLikeText(bytes)
  return { size: bytes.length, text, body: bytes.length === 0 ? '（空载荷）' : text ? prettyJson(new TextDecoder().decode(bytes)) : hex(bytes.slice(0, 512)) }
})

async function open(topic: string) {
  selected.value = topic
  confirming.value = false
  detail.value = null
  detailError.value = ''
  try {
    const d = await api.emqxRetainedDetail(topic)
    if (selected.value === topic) detail.value = d
  } catch (e) {
    detailError.value = `读取这条保留消息失败：${e instanceof Error ? e.message : String(e)}。它可能刚被清除，列表会在几秒内刷新。`
  }
}
function close() {
  selected.value = ''
  detail.value = null
  confirming.value = false
}
async function remove() {
  deleting.value = true
  const topic = selected.value
  const ok = await app.run(() => api.emqxRetainedDelete(topic), `已删除 ${topic} 上的保留消息`)
  deleting.value = false
  if (ok !== undefined) {
    close()
    await reload()
  }
}
const ago = (iso: string) => fmtAgo(Date.parse(iso))
</script>

<template>
  <div :class="['grid layout', { split: !!selected }]">
    <section class="panel">
      <div class="panel-head"><h2>保留消息</h2><span class="faint xs">共 {{ retained.length }} 条 · 每 5 秒刷新</span></div>
      <div class="bar">
        <div class="field">
          <label for="rt-search">按主题筛选</label>
          <input id="rt-search" v-model="keyword" class="input mono" placeholder="例如 status" autocomplete="off" spellcheck="false" />
        </div>
      </div>
      <div v-if="error" class="note warn inset">{{ error }}</div>
      <div v-if="!loaded && !error" class="empty">正在读取保留消息…</div>
      <div v-else-if="shown.length === 0" class="empty">{{ keyword ? '没有主题包含这个关键字的保留消息。' : 'EMQX 里目前没有保留消息。' }}</div>
      <div v-else class="table-wrap">
        <table class="table">
          <thead><tr><th>主题</th><th>QoS</th><th>发布者</th><th>发布时间</th></tr></thead>
          <tbody>
            <tr v-for="r in shown" :key="r.topic" :class="{ selected: r.topic === selected }" tabindex="0" @click="open(r.topic)" @keydown.enter="open(r.topic)">
              <td class="mono small topic">{{ r.topic }}</td>
              <td><span :class="['badge', `qos${r.qos}`]">QoS {{ r.qos }}</span></td>
              <td class="mono small nw">{{ r.from_clientid }}</td>
              <td class="small nw" :title="r.publish_at">{{ ago(r.publish_at) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="selected" class="panel detail">
      <div class="panel-head">
        <h2>载荷</h2>
        <span class="spacer" />
        <button class="btn btn-ghost btn-icon btn-sm" aria-label="关闭详情" @click="close()"><X aria-hidden="true" /></button>
      </div>
      <div class="panel-body col">
        <div class="mono small wrap-any">{{ selected }}</div>
        <div v-if="detailError" class="note warn">{{ detailError }}</div>
        <div v-else-if="!detail" class="faint small">读取中…</div>
        <template v-else>
          <dl class="kv">
            <dt>QoS</dt><dd>{{ detail.qos }}</dd>
            <dt>发布者</dt><dd class="mono">{{ detail.from_clientid }}（{{ detail.from_username }}）</dd>
            <dt>发布时间</dt><dd class="mono">{{ detail.publish_at }}</dd>
            <dt>消息 ID</dt><dd class="mono xs">{{ detail.msgid }}</dd>
            <dt>载荷大小</dt><dd>{{ payload?.size }} 字节{{ payload && !payload.text ? '（二进制，以十六进制显示）' : '' }}</dd>
          </dl>
          <pre class="code wrap">{{ payload?.body }}</pre>
          <div v-if="!confirming" class="row-wrap">
            <button class="btn btn-danger" @click="confirming = true"><Trash2 aria-hidden="true" />删除这条保留消息</button>
          </div>
          <div v-else class="note danger confirm" role="alertdialog" aria-label="确认删除保留消息">
            <div>删除后，新订阅者不会再收到这个主题的保留消息；已在线的订阅者不受影响。此操作无法撤销。</div>
            <div class="row-wrap">
              <button class="btn btn-danger" :disabled="deleting" @click="remove()">{{ deleting ? '删除中…' : '确认删除' }}</button>
              <button class="btn" :disabled="deleting" @click="confirming = false">取消</button>
            </div>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.layout {
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sp-4);
  align-items: start;
}
.layout.split {
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
}
.bar {
  padding: var(--sp-3) var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.inset {
  margin: var(--sp-3) var(--sp-4);
}
tbody tr {
  cursor: pointer;
}
.topic {
  overflow-wrap: anywhere;
  min-width: 220px;
}
.nw {
  white-space: nowrap;
}
.detail {
  position: sticky;
  top: calc(var(--topbar-h) + var(--sp-3));
}
.code {
  max-height: 320px;
  overflow: auto;
}
.confirm {
  flex-direction: column;
}
@media (max-width: 1023px) {
  .layout.split {
    grid-template-columns: minmax(0, 1fr);
  }
  .detail {
    position: static;
    order: -1;
  }
}
</style>
