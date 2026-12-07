<script setup lang="ts">
// 通配符匹配器：输入一个过滤器，对照 EMQX 里真实存在的主题逐条判断是否匹配，并说明原因。
import { Check, Plus, X } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { topicMatches, validateFilter } from '@/lib/mqtt-codec'
import { useLive } from '@/stores/live'
import { explainMatch, hasWildcard, useEmqxTopics, usePolling } from './data'

const live = useLive()
const { routes, retained, loaded, error, reload } = useEmqxTopics()
usePolling(reload, 10000)

const filter = ref('iov/v1/+/veh/+/up/status')
const manual = ref<string[]>([])
const draft = ref('')
const onlyMatched = ref(false)
const PRESETS = ['iov/v1/+/+/+/up/#', 'iov/v1/+/veh/+/up/status', 'iov/v1/+/pile/#', '#', '$SYS/#', '$share/g1/iov/v1/+/veh/+/up/status', 'iov/#/status', 'iov/v1/veh+/up']

const filterError = computed(() => validateFilter(filter.value.trim()))
const draftError = computed(() => {
  const t = draft.value.trim()
  if (!t) return ''
  if (hasWildcard(t)) return '这里要填具体的主题名，不能含通配符'
  return ''
})
const skipped = computed(() => routes.value.filter(hasWildcard).length)
const candidates = computed(() => {
  const seen = new Set<string>()
  const out: Array<{ topic: string; source: string }> = []
  const push = (topic: string, source: string) => {
    if (seen.has(topic)) return
    seen.add(topic)
    out.push({ topic, source })
  }
  for (const r of retained.value) push(r.topic, '保留消息')
  for (const t of routes.value) if (!hasWildcard(t)) push(t, '路由表')
  // 在线车辆实际在发的遥测主题（设备列表来自实时通道）
  for (const d of live.devices.slice(0, 4)) push(`iov/v1/${d.tenant}/${d.kind}/${d.device_id}/up/telemetry`, '在线设备')
  for (const t of manual.value) push(t, '手动添加')
  return out
})
const rows = computed(() => {
  const f = filter.value.trim()
  const valid = !filterError.value
  return candidates.value.map((c) => {
    const ok = valid && topicMatches(f, c.topic)
    return { ...c, ok, why: valid ? explainMatch(f, c.topic) : '' }
  })
})
// 匹配的排在前面（同组内保持原顺序）
const shown = computed(() => (onlyMatched.value ? rows.value.filter((r) => r.ok) : [...rows.value.filter((r) => r.ok), ...rows.value.filter((r) => !r.ok)]))
const matched = computed(() => rows.value.filter((r) => r.ok).length)

function add() {
  const t = draft.value.trim()
  if (!t || draftError.value) return
  if (!manual.value.includes(t)) manual.value = [...manual.value, t]
  draft.value = ''
}
</script>

<template>
  <div class="grid layout">
    <section class="panel">
      <div class="panel-head"><h2>过滤器</h2></div>
      <div class="panel-body col">
        <div class="field">
          <label for="tm-filter">主题过滤器</label>
          <input id="tm-filter" v-model="filter" :class="['input mono', { bad: !!filterError }]" autocomplete="off" spellcheck="false" :aria-invalid="!!filterError" />
          <span v-if="filterError" class="hint err">写法不合法：{{ filterError }}。EMQX 会拒绝这样的订阅。</span>
          <span v-else class="hint">合法。匹配到 {{ matched }} / {{ rows.length }} 个主题</span>
        </div>
        <div class="row-wrap" aria-label="过滤器示例">
          <button v-for="p in PRESETS" :key="p" type="button" :class="['chip mono', { on: p === filter }]" @click="filter = p">{{ p }}</button>
        </div>
        <form class="field" @submit.prevent="add()">
          <label for="tm-add">添加一个主题来试</label>
          <div class="row">
            <input id="tm-add" v-model="draft" class="input mono" placeholder="例如 iov/v1/demo/veh/V001/up/dtc" autocomplete="off" spellcheck="false" />
            <button class="btn" type="submit" :disabled="!draft.trim() || !!draftError"><Plus aria-hidden="true" />添加</button>
          </div>
          <span v-if="draftError" class="hint err">{{ draftError }}</span>
        </form>
      </div>
      <div class="rules">
        <h3 class="label">匹配规则</h3>
        <dl>
          <dt class="mono">+</dt><dd>单层通配符，正好匹配一层，必须独占这一层。<code class="inline">a/+/c</code> 匹配 <code class="inline">a/b/c</code>，不匹配 <code class="inline">a/b/x/c</code>。</dd>
          <dt class="mono">#</dt><dd>多层通配符，匹配剩余的零层或多层，只能放在最后。<code class="inline">a/#</code> 也匹配 <code class="inline">a</code> 本身。</dd>
          <dt class="mono">$share</dt><dd>共享订阅前缀 <code class="inline">$share/{组名}/</code>，匹配时先去掉它，再按普通过滤器算；同组订阅者分摊消息。</dd>
          <dt class="mono">$ 开头</dt><dd>以 $ 开头的主题（如 <code class="inline">$SYS/…</code>）是系统主题，开头的 <code class="inline">#</code> 或 <code class="inline">+</code> 不会匹配到它，必须显式写出 <code class="inline">$SYS/#</code>。</dd>
        </dl>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2>对照主题</h2>
        <span class="faint xs">取自 EMQX 的保留消息和路由表</span>
        <span class="spacer" />
        <label class="check"><input v-model="onlyMatched" type="checkbox" />只看匹配的</label>
      </div>
      <div v-if="error" class="note warn inset">{{ error }}</div>
      <div v-if="!loaded && !error" class="empty">正在读取 EMQX 的主题…</div>
      <div v-else-if="shown.length === 0" class="empty">{{ onlyMatched ? '当前过滤器没有匹配到任何主题。' : '还没有可对照的主题，可以在左侧手动添加。' }}</div>
      <ul v-else class="rows">
        <li v-for="r in shown" :key="r.topic" :class="{ ok: r.ok }">
          <span :class="['mark', r.ok ? 'yes' : 'no']"><component :is="r.ok ? Check : X" :size="13" aria-hidden="true" />{{ r.ok ? '匹配' : '不匹配' }}</span>
          <div class="t">
            <span class="mono small wrap-any">{{ r.topic }}</span>
            <span class="faint xs">{{ r.why }}</span>
          </div>
          <span class="badge src">{{ r.source }}</span>
        </li>
      </ul>
      <p v-if="skipped" class="foot faint xs">路由表里另有 {{ skipped }} 条带通配符的订阅过滤器（不是具体主题名），没有列入对照；可以到「主题树」里看。</p>
    </section>
  </div>
</template>

<style scoped>
.layout {
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: var(--sp-4);
  align-items: start;
}
.input.bad {
  border-color: var(--danger);
}
.hint.err {
  color: var(--danger);
}
.chip {
  border: 1px solid var(--border-strong);
  background: var(--surface-2);
  color: var(--text-2);
  border-radius: 999px;
  padding: 2px 10px;
  min-height: 26px;
  font-size: var(--fs-xs);
  cursor: pointer;
}
.chip:hover,
.chip.on {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent);
}
.rules {
  border-top: 1px solid var(--border);
  padding: var(--sp-3) var(--sp-4) var(--sp-4);
}
.rules dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 8px 12px;
  margin: var(--sp-2) 0 0;
  font-size: var(--fs-sm);
}
.rules dt {
  color: var(--accent);
  font-weight: 600;
}
.rules dd {
  margin: 0;
  color: var(--text-2);
}
.inset {
  margin: var(--sp-3) var(--sp-4) 0;
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 640px;
  overflow-y: auto;
}
.rows li {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-3);
  padding: 7px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.rows li:last-child {
  border-bottom: none;
}
.rows li.ok {
  background: var(--ok-soft);
}
.mark {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  width: 62px;
  font-size: var(--fs-xs);
  font-weight: 600;
  padding-top: 2px;
}
.mark.yes {
  color: var(--ok);
}
.mark.no {
  color: var(--text-3);
}
.t {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
.src {
  flex: none;
}
.foot {
  padding: var(--sp-2) var(--sp-4) var(--sp-3);
  border-top: 1px solid var(--border);
}
@media (max-width: 1023px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sp-3);
  }
}
@media (max-width: 720px) {
  .chip {
    min-height: 32px;
  }
  .src {
    display: none;
  }
}
</style>
