<script setup lang="ts">
// 主题与订阅：主题规范、通配符匹配器，以及 EMQX 里当前的主题树、客户端、订阅和保留消息。
import { computed, onMounted, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ClientsTab from '@/components/topics/ClientsTab.vue'
import RetainedTab from '@/components/topics/RetainedTab.vue'
import SubsTab from '@/components/topics/SubsTab.vue'
import TopicMatcher from '@/components/topics/TopicMatcher.vue'
import TopicSpec from '@/components/topics/TopicSpec.vue'
import TopicTree from '@/components/topics/TopicTree.vue'
import { useApp } from '@/stores/app'

defineOptions({ name: 'TopicsView' })
const app = useApp()
const route = useRoute()
const router = useRouter()
onMounted(() => app.loadMeta().catch(() => undefined))

const TABS: Array<{ id: string; label: string; comp: Component; lead: string }> = [
  { id: 'spec', label: '主题规范', comp: TopicSpec, lead: '这套车联网主题是怎么分层的，每类主题用什么 QoS、要不要保留。' },
  { id: 'match', label: '通配符匹配', comp: TopicMatcher, lead: '写一个过滤器，看它到底能匹配到 EMQX 里的哪些主题。' },
  { id: 'tree', label: '主题树', comp: TopicTree, lead: 'EMQX 里此刻有订阅者的过滤器和存着保留消息的主题。' },
  { id: 'clients', label: '客户端', comp: ClientsTab, lead: 'EMQX 里的全部会话：在线的连接，以及断开但会话还没过期的客户端。' },
  { id: 'subs', label: '订阅', comp: SubsTab, lead: '谁订阅了什么，用的什么 QoS 和订阅选项。' },
  { id: 'retained', label: '保留消息', comp: RetainedTab, lead: '每个主题最多存一条，新订阅者一订阅就会收到。' },
]
// 标签状态写在 URL 的 tab 参数里，刷新或分享链接都能回到同一个标签
const tab = computed(() => {
  const q = route.query.tab
  return TABS.find((t) => t.id === q) ?? TABS[0]
})
function go(id: string) {
  void router.replace({ query: { ...route.query, tab: id } })
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div class="seg" role="tablist" aria-label="主题与订阅的分区">
        <button v-for="t in TABS" :key="t.id" role="tab" :aria-selected="tab.id === t.id" :aria-pressed="tab.id === t.id" @click="go(t.id)">{{ t.label }}</button>
      </div>
      <p class="lead">{{ tab.lead }}</p>
    </div>
    <component :is="tab.comp" />
  </div>
</template>

<style scoped>
.page-head {
  align-items: center;
}
.page-head .seg {
  flex: none;
}
@media (max-width: 720px) {
  .page-head .seg {
    width: 100%;
  }
}
</style>
