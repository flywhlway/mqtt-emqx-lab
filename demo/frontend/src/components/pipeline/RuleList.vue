<script setup lang="ts">
// 规则列表：ID、说明、SQL、动作、指标、启停、重置指标；自建规则可以删除。
import { FlaskConical, RotateCcw, Trash2 } from 'lucide-vue-next'
import ConfirmButton from '@/components/devices/ConfirmButton.vue'
import { api } from '@/lib/api'
import { fmtNum } from '@/lib/format'
import type { RuleInfo } from '@/lib/types'
import { useApp } from '@/stores/app'

defineProps<{ rules: RuleInfo[] }>()
const emit = defineEmits<{ changed: []; useSql: [sql: string] }>()
const app = useApp()

/** 展示哪些指标、叫什么。键名是 EMQX 规则指标里的原始键 */
const METRICS: Array<{ key: string; label: string; hint: string; bad?: boolean }> = [
  { key: 'matched', label: '命中', hint: 'matched：进入这条规则的消息或事件数（主题匹配上了 FROM）' },
  { key: 'passed', label: '通过', hint: 'passed：满足 WHERE 条件、产出了结果' },
  { key: 'failed.no_result', label: '被筛掉', hint: 'failed.no_result：WHERE 条件不满足，没有结果。属于正常筛选' },
  { key: 'failed.exception', label: 'SQL 异常', hint: 'failed.exception：SQL 执行时出错，例如对非 JSON 载荷取字段', bad: true },
  { key: 'actions.success', label: '动作成功', hint: 'actions.success：动作执行成功的次数' },
  { key: 'actions.failed', label: '动作失败', hint: 'actions.failed：动作执行失败，例如 Kafka 不可用', bad: true },
  { key: 'matched.rate', label: '条/秒', hint: 'matched.rate：当前命中速率' },
]
function actionText(a: RuleInfo['actions'][number]): { kind: string; target: string } {
  if (typeof a === 'string') {
    const [type, name] = a.split(':')
    return { kind: type === 'kafka_producer' ? '写 Kafka' : type === 'http' ? 'Webhook' : type, target: name ?? a }
  }
  return { kind: a.function === 'republish' ? '重发布' : a.function, target: a.args?.topic ?? '' }
}
async function toggle(r: RuleInfo) {
  const r2 = await app.run(() => api.enableRule(r.id, !r.enable), r.enable ? `已停用 ${r.id}` : `已启用 ${r.id}`)
  if (r2 !== undefined) emit('changed')
}
async function reset(r: RuleInfo) {
  const r2 = await app.run(() => api.resetRuleMetrics(r.id), `已重置 ${r.id} 的指标`)
  if (r2 !== undefined) emit('changed')
}
async function remove(r: RuleInfo) {
  const r2 = await app.run(() => api.deleteRule(r.id), `已删除规则 ${r.id}`)
  if (r2 !== undefined) emit('changed')
}
</script>

<template>
  <ul class="rules">
    <li v-for="r in rules" :key="r.id" :class="{ off: !r.enable }">
      <div class="head">
        <div class="title">
          <span class="mono id wrap-any">{{ r.id }}</span>
          <span :class="['badge', r.builtin ? '' : 'accent']">{{ r.builtin ? '内置' : '自建' }}</span>
        </div>
        <button type="button" role="switch" :aria-checked="r.enable" :aria-label="`${r.id} ${r.enable ? '已启用，点击停用' : '已停用，点击启用'}`" :class="['switch', { on: r.enable }]" @click="toggle(r)">
          <i /><span>{{ r.enable ? '启用' : '停用' }}</span>
        </button>
      </div>
      <p v-if="r.description" class="small muted">{{ r.description }}</p>
      <pre class="code sql">{{ r.sql }}</pre>
      <div class="row-wrap acts">
        <span class="xs faint">动作</span>
        <span v-for="(a, i) in r.actions" :key="i" class="badge info"><b>{{ actionText(a).kind }}</b><span class="mono">{{ actionText(a).target }}</span></span>
        <span v-if="!r.actions.length" class="xs muted">无</span>
      </div>
      <div class="metrics">
        <span v-for="m in METRICS" :key="m.key" :class="['metric', { bad: m.bad && (r.metrics[m.key] ?? 0) > 0 }]" :title="m.hint">
          <b class="mono">{{ fmtNum(r.metrics[m.key], m.key.endsWith('rate') ? 1 : 0) }}</b><i>{{ m.label }}</i>
        </span>
      </div>
      <div class="row-wrap ops">
        <button class="btn btn-sm btn-ghost" type="button" @click="emit('useSql', r.sql)"><FlaskConical aria-hidden="true" />拿这条 SQL 去试跑</button>
        <button class="btn btn-sm btn-ghost" type="button" @click="reset(r)"><RotateCcw aria-hidden="true" />重置指标</button>
        <span class="spacer" />
        <ConfirmButton v-if="!r.builtin" label="删除" confirm-label="确认删除这条规则" small @confirm="remove(r)"><Trash2 aria-hidden="true" /></ConfirmButton>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.rules {
  list-style: none;
  margin: 0;
  padding: 0;
}
.rules li {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px var(--sp-4);
  border-bottom: 1px solid var(--border);
  min-width: 0;
}
.rules li:last-child {
  border-bottom: none;
}
.head {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
}
.title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}
.id {
  font-weight: 600;
  font-size: var(--fs-sm);
}
li.off .sql,
li.off .metrics {
  opacity: 0.55;
}
.sql {
  padding: 7px 10px;
  max-height: 96px;
}
.acts {
  gap: 6px;
}
.acts .badge {
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
.metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
}
.metric {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.25;
  min-width: 44px;
}
.metric b {
  font-size: var(--fs-sm);
  font-weight: 600;
}
.metric i {
  font-style: normal;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.metric.bad b {
  color: var(--danger);
}
.ops {
  margin: 0 -6px;
}
/* 启停开关：位置 + 文字两种线索，不只靠颜色 */
.switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 8px 0 3px;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-weight: 600;
  cursor: pointer;
  flex: none;
}
.switch i {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--text-3);
  transition: transform var(--dur-fast);
  order: 0;
}
.switch.on {
  flex-direction: row-reverse;
  padding: 0 3px 0 8px;
  border-color: var(--ok);
  background: var(--ok-soft);
  color: var(--ok);
}
.switch.on i {
  background: var(--ok);
}
@media (max-width: 720px) {
  .rules li {
    padding: 12px var(--sp-3);
  }
  .switch {
    min-height: 34px;
  }
}
</style>
