<script setup lang="ts">
// 客户端列表：EMQX 里的全部会话（在线和离线但会话未过期的），点开看详情与订阅，可踢下线（两步确认）。
import { UserX, X } from 'lucide-vue-next'
import { computed, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import { fmtBytes, fmtDuration, fmtNum } from '@/lib/format'
import { useApp } from '@/stores/app'
import { usePolling } from './data'

const app = useApp()
const rows = shallowRef<any[]>([])
const total = ref(0)
const loaded = ref(false)
const error = ref('')
const keyword = ref('')
const onlyOnline = ref(false)
const selected = ref('')
const detail = shallowRef<{ client: any; subscriptions: any[] } | null>(null)
const detailError = ref('')
const confirming = ref(false)
const kicking = ref(false)

async function load() {
  try {
    const r = await api.emqxClients({ limit: 500 })
    rows.value = r.data
    total.value = r.meta?.count ?? r.data.length
    error.value = ''
    loaded.value = true
    if (selected.value) {
      // 列表里已经没有它，说明会话结束了；不再去查详情（接口会返回 404）
      if (r.data.some((x) => x.clientid === selected.value)) void loadDetail(selected.value, true)
      else {
        detail.value = null
        detailError.value = '这个客户端的会话已经不在 EMQX 里了（断开且会话过期，或被踢下线）。'
      }
    }
  } catch (e) {
    error.value = `读取客户端列表失败：${e instanceof Error ? e.message : String(e)}。稍后会自动重试。`
  }
}
usePolling(load, 5000)

const shown = computed(() => {
  const k = keyword.value.trim().toLowerCase()
  return rows.value
    .filter((c) => (!onlyOnline.value || c.connected) && (!k || `${c.clientid} ${c.username ?? ''}`.toLowerCase().includes(k)))
    .slice()
    .sort((a, b) => Number(b.connected) - Number(a.connected) || String(a.clientid).localeCompare(String(b.clientid)))
})
const online = computed(() => rows.value.filter((c) => c.connected).length)

async function loadDetail(id: string, silent = false) {
  try {
    const d = await api.emqxClient(id)
    if (selected.value === id) {
      detail.value = d
      detailError.value = ''
    }
  } catch {
    if (selected.value !== id) return
    // 轮询时查不到，多半是会话已经结束（踢下线或过期）
    detail.value = null
    detailError.value = silent ? '这个客户端的会话已经不在 EMQX 里了（断开且会话过期，或被踢下线）。' : '读取详情失败：EMQX 里查不到这个 Client ID，它可能刚刚断开。'
  }
}
function open(id: string) {
  selected.value = id
  detail.value = null
  detailError.value = ''
  confirming.value = false
  void loadDetail(id)
}
function close() {
  selected.value = ''
  detail.value = null
  confirming.value = false
}
async function kick() {
  const id = selected.value
  kicking.value = true
  const ok = await app.run(() => api.emqxKick(id), `已把 ${id} 踢下线`)
  kicking.value = false
  confirming.value = false
  if (ok !== undefined) await load()
}
const proto = (c: any) => `${c.proto_name ?? 'MQTT'} ${c.proto_ver === 5 ? '5.0' : c.proto_ver === 4 ? '3.1.1' : c.proto_ver}`
const expiry = (c: any) => (c.expiry_interval ? fmtDuration(c.expiry_interval) : '断开即清除')
const c = computed(() => detail.value?.client)
</script>

<template>
  <div :class="['grid layout', { split: !!selected }]">
    <section class="panel">
      <div class="panel-head"><h2>客户端</h2><span class="faint xs">共 {{ total }} 个会话，{{ online }} 个在线 · 每 5 秒刷新</span></div>
      <div class="bar row-wrap">
        <div class="field grow">
          <label for="ct-search">按 Client ID 或用户名搜索</label>
          <input id="ct-search" v-model="keyword" class="input mono" placeholder="例如 LSVLAB 或 svc" autocomplete="off" spellcheck="false" />
        </div>
        <label class="check"><input v-model="onlyOnline" type="checkbox" />只看在线</label>
      </div>
      <div v-if="error" class="note warn inset">{{ error }}</div>
      <div v-if="!loaded && !error" class="empty">正在读取客户端列表…</div>
      <div v-else-if="shown.length === 0" class="empty">{{ keyword || onlyOnline ? '没有符合条件的客户端，换个关键字或取消「只看在线」。' : 'EMQX 里目前没有任何客户端。' }}</div>
      <div v-else class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Client ID</th><th>用户名</th><th>状态</th><th>协议</th><th class="num">Keep Alive</th><th>Clean Start</th><th>会话过期</th>
              <th class="num">订阅数</th><th class="num" title="mqueue_len：等待投递的消息数">排队</th><th class="num" title="inflight_cnt：已发出、等待确认的消息数">飞行窗口</th>
              <th class="num" title="recv_msg：EMQX 从它收到的消息数">收</th><th class="num" title="send_msg：EMQX 发给它的消息数">发</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in shown" :key="r.clientid" :class="{ selected: r.clientid === selected }" tabindex="0" @click="open(r.clientid)" @keydown.enter="open(r.clientid)">
              <td class="mono small">{{ r.clientid }}</td>
              <td class="mono small">{{ r.username ?? '—' }}</td>
              <td><span :class="['badge', r.connected ? 'ok' : '']"><i :class="['dot', r.connected ? 'ok' : '']" />{{ r.connected ? '在线' : '离线' }}</span></td>
              <td class="small">{{ proto(r) }}</td>
              <td class="num mono small">{{ r.keepalive }}s</td>
              <td class="mono small">{{ r.clean_start }}</td>
              <td class="small">{{ expiry(r) }}</td>
              <td class="num mono small">{{ r.subscriptions_cnt }}</td>
              <td :class="['num mono small', { hot: r.mqueue_len > 0 }]">{{ r.mqueue_len }}</td>
              <td :class="['num mono small', { hot: r.inflight_cnt > 0 }]">{{ r.inflight_cnt }}</td>
              <td class="num mono small">{{ fmtNum(r.recv_msg) }}</td>
              <td class="num mono small">{{ fmtNum(r.send_msg) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="selected" class="panel detail">
      <div class="panel-head">
        <h2>客户端详情</h2>
        <span class="spacer" />
        <button class="btn btn-ghost btn-icon btn-sm" aria-label="关闭详情" @click="close()"><X aria-hidden="true" /></button>
      </div>
      <div class="panel-body col">
        <div class="row-wrap"><strong class="mono wrap-any">{{ selected }}</strong><span v-if="c" :class="['badge', c.connected ? 'ok' : '']">{{ c.connected ? '在线' : '离线，会话保留中' }}</span></div>
        <div v-if="detailError" class="note warn">{{ detailError }}</div>
        <div v-else-if="!c" class="faint small">读取中…</div>
        <template v-else>
          <dl class="kv">
            <dt>用户名</dt><dd class="mono">{{ c.username ?? '—' }}</dd>
            <dt>来源地址</dt><dd class="mono">{{ c.ip_address }}:{{ c.port }}</dd>
            <dt>监听器</dt><dd class="mono">{{ c.listener }}</dd>
            <dt>协议</dt><dd>{{ proto(c) }} · Keep Alive {{ c.keepalive }} 秒 · Clean Start={{ c.clean_start }}</dd>
            <dt>会话过期</dt><dd>{{ expiry(c) }}</dd>
            <dt>连接时间</dt><dd class="mono xs">{{ c.connected_at }}</dd>
            <template v-if="c.disconnected_at"><dt>断开时间</dt><dd class="mono xs">{{ c.disconnected_at }}</dd></template>
            <dt>排队消息</dt><dd class="mono">{{ c.mqueue_len }} / {{ c.mqueue_max }}（已丢弃 {{ c.mqueue_dropped }}）</dd>
            <dt>飞行窗口</dt><dd class="mono">{{ c.inflight_cnt }} / {{ c.inflight_max }}</dd>
            <dt>等待 PUBREL</dt><dd class="mono">{{ c.awaiting_rel_cnt }} / {{ c.awaiting_rel_max }}</dd>
            <dt>收到的消息</dt><dd class="mono">{{ fmtNum(c.recv_msg) }}（QoS0 {{ c['recv_msg.qos0'] }} / QoS1 {{ c['recv_msg.qos1'] }} / QoS2 {{ c['recv_msg.qos2'] }}）</dd>
            <dt>发出的消息</dt><dd class="mono">{{ fmtNum(c.send_msg) }}（QoS0 {{ c['send_msg.qos0'] }} / QoS1 {{ c['send_msg.qos1'] }} / QoS2 {{ c['send_msg.qos2'] }}）</dd>
            <dt>投递时丢弃</dt><dd class="mono">{{ c['send_msg.dropped'] }}（其中过期 {{ c['send_msg.dropped.expired'] }}，队列满 {{ c['send_msg.dropped.queue_full'] }}）</dd>
            <dt>流量</dt><dd class="mono">收 {{ fmtBytes(c.recv_oct) }} / 发 {{ fmtBytes(c.send_oct) }}</dd>
          </dl>
          <div>
            <div class="label">它的订阅（{{ detail?.subscriptions.length }}）</div>
            <ul v-if="detail?.subscriptions.length" class="subs">
              <li v-for="s in detail.subscriptions" :key="s.topic">
                <span class="mono small wrap-any">{{ s.topic }}</span>
                <span :class="['badge', `qos${s.qos}`]">QoS {{ s.qos }}</span>
              </li>
            </ul>
            <p v-else class="faint small">没有订阅。</p>
          </div>
          <div v-if="!confirming" class="row-wrap">
            <button class="btn btn-danger" @click="confirming = true"><UserX aria-hidden="true" />踢下线</button>
          </div>
          <div v-else class="note danger confirm" role="alertdialog" aria-label="确认踢下线">
            <div>EMQX 会断开 <span class="mono">{{ selected }}</span> 并清除它的会话（订阅和排队消息一起丢弃）。会自动重连的客户端（如车辆模拟器）几秒后会重新出现。</div>
            <div class="row-wrap">
              <button class="btn btn-danger" :disabled="kicking" @click="kick()">{{ kicking ? '处理中…' : '确认踢下线' }}</button>
              <button class="btn" :disabled="kicking" @click="confirming = false">取消</button>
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
  grid-template-columns: minmax(0, 1fr) 400px;
}
.bar {
  padding: var(--sp-3) var(--sp-4);
  border-bottom: 1px solid var(--border);
  align-items: flex-end;
  gap: var(--sp-3);
}
.grow {
  flex: 1 1 220px;
}
.inset {
  margin: var(--sp-3) var(--sp-4);
}
tbody tr {
  cursor: pointer;
}
td {
  white-space: nowrap;
}
.hot {
  color: var(--warn);
  font-weight: 700;
}
.detail {
  position: sticky;
  top: calc(var(--topbar-h) + var(--sp-3));
  max-height: calc(100dvh - var(--topbar-h) - var(--sp-5));
  overflow-y: auto;
}
.kv {
  font-size: var(--fs-xs);
}
.subs {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.subs li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
  padding: 5px 10px;
  border-bottom: 1px solid var(--border);
}
.subs li:last-child {
  border-bottom: none;
}
.confirm {
  flex-direction: column;
}
@media (max-width: 1279px) {
  .layout.split {
    grid-template-columns: minmax(0, 1fr);
  }
  .detail {
    position: static;
    max-height: none;
    order: -1;
  }
}
</style>
