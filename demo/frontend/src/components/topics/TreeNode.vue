<script setup lang="ts">
// 主题树的一个节点（递归）。
import { ChevronDown, ChevronRight, Dot } from 'lucide-vue-next'

export interface TNode {
  name: string
  path: string
  children: TNode[]
  /** 这个完整路径本身是一条有订阅者的过滤器 */
  route: boolean
  /** 这个完整路径上有保留消息 */
  retained: boolean
  /** 子树里的过滤器数 / 保留消息数 */
  routes: number
  retaineds: number
}
defineProps<{ node: TNode; depth: number; open: Set<string> }>()
const emit = defineEmits<{ toggle: [path: string] }>()
</script>

<template>
  <li>
    <div class="node" :style="{ paddingLeft: `${depth * 18 + 8}px` }">
      <button v-if="node.children.length" class="tw" :aria-expanded="open.has(node.path)" :aria-label="`${open.has(node.path) ? '收起' : '展开'} ${node.path}`"
        @click="emit('toggle', node.path)">
        <component :is="open.has(node.path) ? ChevronDown : ChevronRight" :size="14" aria-hidden="true" />
      </button>
      <span v-else class="tw leaf"><Dot :size="14" aria-hidden="true" /></span>
      <span :class="['name mono', { wild: node.name === '+' || node.name === '#', sys: node.name.startsWith('$') }]">{{ node.name || '（空层）' }}</span>
      <span v-if="node.route" class="badge accent" :title="`有客户端订阅了 ${node.path}`">订阅过滤器</span>
      <span v-if="node.retained" class="badge warn" :title="`${node.path} 上有保留消息`">保留消息</span>
      <span v-if="node.children.length" class="faint xs cnt">
        {{ node.routes ? `${node.routes} 条订阅` : '' }}{{ node.routes && node.retaineds ? ' · ' : '' }}{{ node.retaineds ? `${node.retaineds} 条保留` : '' }}
      </span>
    </div>
    <ul v-if="node.children.length && open.has(node.path)">
      <TreeNode v-for="c in node.children" :key="c.path" :node="c" :depth="depth + 1" :open="open" @toggle="emit('toggle', $event)" />
    </ul>
  </li>
</template>

<style scoped>
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
.node {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  min-height: 30px;
  padding-right: var(--sp-3);
  border-bottom: 1px solid var(--border);
}
.node:hover {
  background: var(--surface-2);
}
.tw {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: none;
  background: none;
  color: var(--text-2);
  cursor: pointer;
  border-radius: 4px;
  flex: none;
}
button.tw:hover {
  background: var(--surface-3);
  color: var(--text);
}
.leaf {
  cursor: default;
  color: var(--text-3);
}
.name {
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}
.name.wild {
  color: var(--accent);
  font-weight: 700;
}
.name.sys {
  color: var(--qos2);
}
.cnt {
  margin-left: auto;
}
@media (max-width: 720px) {
  .node {
    min-height: 38px;
  }
  .tw {
    width: 30px;
    height: 30px;
  }
}
</style>
