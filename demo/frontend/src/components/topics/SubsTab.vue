<script setup lang="ts">
// 订阅列表：EMQX 里当前所有订阅（客户端、过滤器、QoS、订阅选项）。
import { computed, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import { usePolling } from './data'

const rows = shallowRef<any[]>([])
const total = ref(0)
const loaded = ref(false)
const error = ref('')
const keyword = ref('')

async function load() {
  try {
    const r = await api.emqxSubscriptions({ limit: 500 })
    rows.value = r.data
    total.value = r.meta?.count ?? r.data.length
    error.value = ''
    loaded.value = true
  } catch (e) {
    error.value = `读取订阅列表失败：${e instanceof Error ? e.message : String(e)}。稍后会自动重试。`
  }
}
usePolling(load, 5000)
const shown = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  const list = k ? rows.value.filter((s) => `${s.clientid} ${s.topic}`.toLowerCase().includes(k)) : rows.value
  return list.slice().sort((a, b) => String(a.clientid).localeCompare(String(b.clientid)) || String(a.topic).localeCompare(String(b.topic)))
})
const RH = ['订阅时发送', '仅新订阅时发送', '不发送']
</script>

<template>
  <section class="panel">
    <div class="panel-head"><h2>订阅</h2><span class="faint xs">共 {{ total }} 条 · 每 5 秒刷新</span></div>
    <div class="bar">
      <div class="field">
        <label for="st-search">按 Client ID 或主题过滤器筛选</label>
        <input id="st-search" v-model="keyword" class="input mono" placeholder="例如 $share 或 down" autocomplete="off" spellcheck="false" />
      </div>
    </div>
    <div v-if="error" class="note warn inset">{{ error }}</div>
    <div v-if="!loaded && !error" class="empty">正在读取订阅列表…</div>
    <div v-else-if="shown.length === 0" class="empty">{{ keyword ? '没有符合条件的订阅。' : '目前没有任何订阅。' }}</div>
    <div v-else class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>客户端</th><th>主题过滤器</th><th>QoS</th>
            <th title="No Local：不把自己发布的消息发回给自己">nl</th>
            <th title="Retain As Published：转发时保留原始 RETAIN 标志">rap</th>
            <th title="Retain Handling：订阅时如何处理保留消息">rh</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in shown" :key="s.clientid + '|' + s.topic">
            <td class="mono small">{{ s.clientid }}</td>
            <td class="mono small topic">
              <span v-if="String(s.topic).startsWith('$share/')" class="badge accent">共享</span>{{ s.topic }}
            </td>
            <td><span :class="['badge', `qos${s.qos}`]">QoS {{ s.qos }}</span></td>
            <td class="mono small">{{ s.nl }}</td>
            <td class="mono small">{{ s.rap }}</td>
            <td class="small"><span class="mono">{{ s.rh }}</span> <span class="faint xs">{{ RH[s.rh] ?? '' }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.bar {
  padding: var(--sp-3) var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.inset {
  margin: var(--sp-3) var(--sp-4);
}
.topic {
  min-width: 260px;
  overflow-wrap: anywhere;
}
.topic .badge {
  margin-right: 6px;
}
td {
  white-space: nowrap;
}
td.topic {
  white-space: normal;
}
</style>
