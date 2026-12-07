<script setup lang="ts">
// MQTT 客户端工作台：浏览器经 WebSocket 直连 EMQX 的真实客户端。连接状态放在模块级，离开页面再回来连接不断。
import { computed, onMounted, ref } from 'vue'
import ConnectPanel from '@/components/client/ConnectPanel.vue'
import MessageList from '@/components/client/MessageList.vue'
import PacketPanel from '@/components/client/PacketPanel.vue'
import PublishPanel from '@/components/client/PublishPanel.vue'
import SubscribePanel from '@/components/client/SubscribePanel.vue'
import { client, messages, packets, state, subs } from '@/components/client/session'
import { useApp } from '@/stores/app'

defineOptions({ name: 'ClientView' })
const app = useApp()
const tab = ref<'conn' | 'io' | 'pkt'>('conn')
onMounted(() => app.loadMeta().catch(() => undefined))

const STATE_TEXT: Record<string, string> = { idle: '未连接', connecting: '连接中', connected: '已连接', reconnecting: '重连中', closed: '已断开', error: '连接出错' }
const STATE_TONE: Record<string, string> = { connecting: 'info', connected: 'ok', reconnecting: 'warn', error: 'danger' }
const okSubs = computed(() => subs.value.filter((s) => s.state === 'ok').length)
</script>

<template>
  <div class="page">
    <div class="page-head">
      <p class="lead">
        这里的客户端是真的：浏览器用 mqtt.js 经 WebSocket 连到 EMQX，右侧每个报文都从线上字节解析出来。
      </p>
      <span class="spacer" />
      <span :class="['badge', STATE_TONE[state] ?? '']"><i :class="['dot', STATE_TONE[state] ?? '']" />{{ STATE_TEXT[state] }}<template v-if="client && state === 'connected'"> · <span class="mono">{{ client.opts.clientId }}</span></template></span>
    </div>

    <div class="seg tabs" role="tablist" aria-label="工作台分区">
      <button role="tab" :aria-selected="tab === 'conn'" :aria-pressed="tab === 'conn'" @click="tab = 'conn'">连接<span class="cnt">{{ okSubs }} 订阅</span></button>
      <button role="tab" :aria-selected="tab === 'io'" :aria-pressed="tab === 'io'" @click="tab = 'io'">收发<span class="cnt">{{ messages.length }}</span></button>
      <button role="tab" :aria-selected="tab === 'pkt'" :aria-pressed="tab === 'pkt'" @click="tab = 'pkt'">报文<span class="cnt">{{ packets.length }}</span></button>
    </div>

    <div class="bench" :data-tab="tab">
      <div class="colx c-conn">
        <ConnectPanel />
        <SubscribePanel />
      </div>
      <div class="colx c-io">
        <PublishPanel />
        <MessageList />
      </div>
      <div class="colx c-pkt">
        <PacketPanel />
      </div>
    </div>
  </div>
</template>

<style scoped>
.bench {
  display: grid;
  grid-template-columns: 328px minmax(0, 1fr) minmax(0, 1.08fr);
  gap: var(--sp-4);
  align-items: start;
}
.colx {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  min-width: 0;
}
.tabs {
  display: none;
}
.cnt {
  margin-left: 6px;
  font-size: var(--fs-xs);
  color: var(--text-3);
  font-family: var(--font-mono);
}
/* 中等宽度：两栏，报文放到下面占满一行 */
@media (max-width: 1320px) {
  .bench {
    grid-template-columns: 328px minmax(0, 1fr);
  }
  .c-pkt {
    grid-column: 1 / -1;
  }
  .c-pkt :deep(.insp .body) {
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  }
}
/* 窄屏：三个分区用标签切换 */
@media (max-width: 900px) {
  .tabs {
    display: inline-flex;
    align-self: flex-start;
  }
  .bench {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sp-3);
  }
  .colx {
    display: none;
    gap: var(--sp-3);
  }
  .bench[data-tab='conn'] .c-conn,
  .bench[data-tab='io'] .c-io,
  .bench[data-tab='pkt'] .c-pkt {
    display: flex;
  }
  .c-pkt :deep(.insp .body) {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
