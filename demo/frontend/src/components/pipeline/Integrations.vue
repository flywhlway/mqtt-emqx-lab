<script setup lang="ts">
// 连接器与动作：连接器管「连到哪」，动作管「怎么写」。规则命中后调用动作，动作经连接器把数据送出去。
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import { fmtNum } from '@/lib/format'

type Data = Awaited<ReturnType<typeof api.integrations>>
const data = shallowRef<Data | null>(null)
const error = ref('')
let timer: number | undefined

async function load() {
  try {
    data.value = await api.integrations()
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}
onMounted(() => {
  load()
  timer = window.setInterval(load, 6000)
})
onBeforeUnmount(() => window.clearInterval(timer))

const TYPE: Record<string, string> = { kafka_producer: 'Kafka 生产者', http: 'HTTP Webhook' }
const ok = (status: string) => status === 'connected'
const target = (a: any) => a.parameters?.topic ?? a.parameters?.path ?? a.parameters?.url ?? ''
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>连接器与动作</h2>
      <span class="xs muted">规则命中后经它们把数据送出 EMQX</span>
    </div>
    <div v-if="!data && !error" class="empty">正在读取连接器…</div>
    <div v-else-if="!data" class="panel-body"><div class="note danger">读取失败：{{ error }}</div></div>
    <template v-else>
      <ul class="conns">
        <li v-for="c in data.connectors" :key="c.name">
          <span :class="['badge', ok(c.status) ? 'ok' : 'danger']">{{ ok(c.status) ? '已连接' : c.status }}</span>
          <div class="main">
            <div class="small"><b class="mono">{{ c.name }}</b> <span class="muted">{{ TYPE[c.type] ?? c.type }}</span></div>
            <div class="xs muted wrap-any">{{ c.description }} · <span class="mono">{{ c.target }}</span></div>
          </div>
        </li>
      </ul>
      <div class="table-wrap acts">
        <table class="table">
          <thead><tr><th>动作（连接器 → 目标）</th><th>状态</th><th class="num">成功</th><th class="num">失败</th><th class="num" title="还在缓冲队列里没发出去的条数">排队</th></tr></thead>
          <tbody>
            <tr v-for="a in data.actions" :key="a.name">
              <td>
                <span class="mono small">{{ a.name }}</span> <span class="xs muted">{{ a.description }}</span>
                <div class="xs muted wrap-any"><span class="mono">{{ a.connector }}</span><template v-if="target(a)"> → <span class="mono">{{ target(a) }}</span></template></div>
              </td>
              <td><span :class="['badge', ok(a.status) ? 'ok' : 'danger']">{{ ok(a.status) ? '正常' : a.status }}</span></td>
              <td class="num mono">{{ fmtNum(a.metrics?.success) }}</td>
              <td :class="['num mono', { bad: (a.metrics?.failed ?? 0) > 0 }]">{{ fmtNum(a.metrics?.failed) }}</td>
              <td class="num mono">{{ fmtNum(a.metrics?.queuing) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<style scoped>
.conns {
  list-style: none;
  margin: 0;
  padding: 0;
}
.conns li {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-2);
  padding: 8px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.main {
  min-width: 0;
}
.bad {
  color: var(--danger);
  font-weight: 600;
}
</style>
