<script setup lang="ts">
// 主题树：把 EMQX 路由表（有订阅者的过滤器）和保留消息的主题合并成一棵可展开的树。
import { ChevronsDownUp, ChevronsUpDown, RefreshCw } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useEmqxTopics, usePolling } from './data'
import TreeNode, { type TNode } from './TreeNode.vue'

const { routes, retained, loaded, error, reload } = useEmqxTopics()
usePolling(reload, 5000)
const keyword = ref('')
const open = ref(new Set<string>())
let initialized = false

const tree = computed(() => {
  const root: TNode = { name: '', path: '', children: [], route: false, retained: false, routes: 0, retaineds: 0 }
  const k = keyword.value.trim().toLowerCase()
  const insert = (topic: string, kind: 'route' | 'retained') => {
    if (k && !topic.toLowerCase().includes(k)) return
    let cur = root
    const parts = topic.split('/')
    parts.forEach((name, i) => {
      const path = parts.slice(0, i + 1).join('/')
      let next = cur.children.find((c) => c.name === name)
      if (!next) {
        next = { name, path, children: [], route: false, retained: false, routes: 0, retaineds: 0 }
        cur.children.push(next)
      }
      if (kind === 'route') next.routes++
      else next.retaineds++
      cur = next
    })
    cur[kind] = true
  }
  routes.value.forEach((t) => insert(t, 'route'))
  retained.value.forEach((r) => insert(r.topic, 'retained'))
  const sort = (n: TNode) => {
    n.children.sort((a, b) => a.name.localeCompare(b.name))
    n.children.forEach(sort)
  }
  sort(root)
  return root
})
function allPaths(n: TNode, maxDepth = Infinity, depth = 0, out: string[] = []): string[] {
  for (const c of n.children) {
    if (c.children.length && depth < maxDepth) {
      out.push(c.path)
      allPaths(c, maxDepth, depth + 1, out)
    }
  }
  return out
}
// 首次拿到数据时默认展开前三层；搜索时全部展开
watch([loaded, tree], () => {
  if (loaded.value && !initialized) {
    initialized = true
    open.value = new Set(allPaths(tree.value, 2))
  }
}, { immediate: true })
watch(keyword, (k) => {
  if (k.trim()) open.value = new Set(allPaths(tree.value))
})
function toggle(path: string) {
  const s = new Set(open.value)
  if (s.has(path)) s.delete(path)
  else s.add(path)
  open.value = s
}
const expandAll = () => (open.value = new Set(allPaths(tree.value)))
const collapseAll = () => (open.value = new Set())
</script>

<template>
  <section class="panel">
    <div class="panel-head wrap">
      <h2>主题树</h2>
      <span class="faint xs">{{ routes.length }} 条订阅过滤器 · {{ retained.length }} 条保留消息 · 每 5 秒刷新</span>
      <span class="spacer" />
      <button class="btn btn-ghost btn-sm" @click="expandAll()"><ChevronsUpDown aria-hidden="true" />全部展开</button>
      <button class="btn btn-ghost btn-sm" @click="collapseAll()"><ChevronsDownUp aria-hidden="true" />全部收起</button>
      <button class="btn btn-ghost btn-icon btn-sm" aria-label="立即刷新" title="立即刷新" @click="reload()"><RefreshCw aria-hidden="true" /></button>
    </div>
    <div class="bar">
      <div class="field">
        <label for="tt-search">按关键字筛选主题</label>
        <input id="tt-search" v-model="keyword" class="input mono" placeholder="例如 status 或某个设备 ID" autocomplete="off" spellcheck="false" />
      </div>
      <div class="row-wrap legend xs">
        <span class="row"><span class="badge accent">订阅过滤器</span>有客户端订阅了这个过滤器（EMQX 路由表）</span>
        <span class="row"><span class="badge warn">保留消息</span>这个主题上存着一条保留消息</span>
        <span class="row"><b class="mono wild">+ #</b>通配符层</span>
      </div>
    </div>
    <div v-if="error" class="note warn inset">{{ error }}</div>
    <div v-if="!loaded && !error" class="empty">正在读取 EMQX 的路由表和保留消息…</div>
    <div v-else-if="tree.children.length === 0" class="empty">{{ keyword ? '没有主题包含这个关键字。' : '目前没有任何订阅和保留消息。' }}</div>
    <ul v-else class="tree">
      <TreeNode v-for="c in tree.children" :key="c.path" :node="c" :depth="0" :open="open" @toggle="toggle" />
    </ul>
  </section>
</template>

<style scoped>
.wrap {
  flex-wrap: wrap;
}
.bar {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-3) var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.legend {
  gap: 6px var(--sp-4);
  color: var(--text-2);
}
.legend .row {
  gap: 6px;
}
.wild {
  color: var(--accent);
}
.inset {
  margin: var(--sp-3) var(--sp-4);
}
.tree {
  list-style: none;
  margin: 0;
  padding: 0;
}
.tree :deep(li:last-child > .node:only-child) {
  border-bottom: none;
}
</style>
