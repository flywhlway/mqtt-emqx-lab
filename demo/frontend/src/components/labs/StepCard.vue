<script setup lang="ts">
// 单个实验步骤：说明（做什么 / 为什么）、执行按钮、自动校验结果与证据。
import { AlertTriangle, Check, Circle, Info, Loader, Play, X } from 'lucide-vue-next'
import { computed } from 'vue'
import { fmtMs } from '@/lib/format'
import type { StepState } from '@/labs/runner'
import type { LabStep } from '@/labs/types'

const props = defineProps<{ index: number; step: LabStep; state: StepState; current: boolean; disabled: boolean }>()
defineEmits<{ run: [] }>()

const STATUS: Record<string, [string, string]> = {
  idle: ['待执行', ''], running: ['执行中', 'info'], pass: ['通过', 'ok'], fail: ['未通过', 'danger'], error: ['执行出错', 'warn'],
}
const status = computed(() => STATUS[props.state.status])
</script>

<template>
  <article :class="['step', state.status, { current }]">
    <div class="rail" aria-hidden="true">
      <span class="num">
        <Check v-if="state.status === 'pass'" :size="14" />
        <X v-else-if="state.status === 'fail'" :size="14" />
        <AlertTriangle v-else-if="state.status === 'error'" :size="13" />
        <Loader v-else-if="state.status === 'running'" :size="14" class="spin" />
        <template v-else>{{ index + 1 }}</template>
      </span>
    </div>
    <div class="body">
      <div class="head">
        <h3>{{ index + 1 }}. {{ step.title }}</h3>
        <span class="spacer" />
        <span v-if="state.ms && state.status !== 'running'" class="faint xs mono">{{ fmtMs(state.ms) }}</span>
        <span :class="['badge', status[1]]">{{ status[0] }}</span>
      </div>
      <dl class="desc">
        <dt>做什么</dt><dd>{{ step.what }}</dd>
        <dt>为什么</dt><dd>{{ step.why }}</dd>
      </dl>
      <div v-if="current" class="row-wrap">
        <button class="btn btn-primary btn-sm" :disabled="disabled" @click="$emit('run')">
          <component :is="state.status === 'running' ? Loader : Play" aria-hidden="true" :class="{ spin: state.status === 'running' }" />
          {{ state.status === 'running' ? '执行中…' : state.status === 'error' ? '重试这一步' : '执行这一步' }}
        </button>
      </div>

      <ul v-if="state.logs.length" class="logs mono xs">
        <li v-for="(l, i) in state.logs" :key="i">{{ l }}</li>
      </ul>
      <div v-if="state.status === 'error'" class="note warn" role="alert">
        这一步没能执行完：{{ state.error }}。可以再点一次重试；如果前面的现场已经变了，点「重置实验」从头再来。
      </div>

      <div v-if="state.result" class="res">
        <ul class="checks">
          <li v-for="(c, i) in state.result.checks" :key="i" :class="c.ok === null ? 'neutral' : c.ok ? 'ok' : 'bad'">
            <component :is="c.ok === null ? Info : c.ok ? Check : X" :size="14" class="ico" aria-hidden="true" />
            <div class="ck">
              <span class="ck-label">{{ c.label }}<span class="sr">{{ c.ok === null ? '' : c.ok ? '（通过）' : '（未通过）' }}</span></span>
              <span class="ck-actual mono wrap-any">{{ c.actual }}</span>
              <span v-if="c.expect" class="ck-expect faint xs">预期：{{ c.expect }}</span>
            </div>
          </li>
        </ul>
        <div v-if="state.result.table" class="table-wrap tbl">
          <table class="table">
            <thead><tr><th v-for="h in state.result.table.head" :key="h">{{ h }}</th></tr></thead>
            <tbody>
              <tr v-for="(r, i) in state.result.table.rows" :key="i"><td v-for="(cell, j) in r" :key="j" :class="['mono xs', { long: cell.length > 36 }]">{{ cell }}</td></tr>
            </tbody>
          </table>
        </div>
        <p v-if="state.result.note" class="note">{{ state.result.note }}</p>
      </div>
      <p v-else-if="state.status === 'idle' && !current" class="faint xs wait"><Circle :size="9" aria-hidden="true" />先完成前面的步骤</p>
    </div>
  </article>
</template>

<style scoped>
.step {
  display: flex;
  gap: var(--sp-3);
  padding: var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.step:last-child {
  border-bottom: none;
}
.step.current {
  background: var(--surface-2);
}
.rail {
  flex: none;
}
.num {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 1.5px solid var(--border-strong);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  font-weight: 600;
  color: var(--text-2);
  background: var(--surface);
}
.step.current .num {
  border-color: var(--accent);
  color: var(--accent);
}
.step.pass .num {
  border-color: var(--ok);
  color: var(--ok);
  background: var(--ok-soft);
}
.step.fail .num {
  border-color: var(--danger);
  color: var(--danger);
  background: var(--danger-soft);
}
.step.error .num {
  border-color: var(--warn);
  color: var(--warn);
  background: var(--warn-soft);
}
.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
.head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
}
.head h3 {
  font-size: var(--fs-md);
  font-weight: 600;
}
.desc {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 3px 10px;
  margin: 0;
  font-size: var(--fs-sm);
}
.desc dt {
  color: var(--text-3);
  font-size: var(--fs-xs);
  padding-top: 1px;
}
.desc dd {
  margin: 0;
  color: var(--text-2);
}
.logs {
  list-style: none;
  margin: 0;
  padding: 6px 10px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text-2);
}
.res {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}
.checks {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
}
.checks li {
  display: flex;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
}
.checks li:last-child {
  border-bottom: none;
}
.ico {
  flex: none;
  margin-top: 3px;
}
.ok .ico {
  color: var(--ok);
}
.bad .ico {
  color: var(--danger);
}
.neutral .ico {
  color: var(--text-3);
}
.bad {
  background: var(--danger-soft);
}
.ck {
  display: grid;
  grid-template-columns: minmax(110px, 32%) minmax(0, 1fr);
  gap: 1px 12px;
  flex: 1;
  min-width: 0;
  align-items: baseline;
}
.ck-label {
  font-size: var(--fs-xs);
  color: var(--text-2);
}
.ck-actual {
  font-size: var(--fs-sm);
}
.ck-expect {
  grid-column: 2;
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.tbl {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.tbl td {
  white-space: nowrap;
}
.tbl td.long {
  white-space: normal;
  min-width: 240px;
  font-family: var(--font-sans);
}
.wait {
  display: flex;
  align-items: center;
  gap: 6px;
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 720px) {
  .step {
    padding: var(--sp-3);
    gap: var(--sp-2);
  }
  .desc {
    grid-template-columns: minmax(0, 1fr);
  }
  .desc dt {
    margin-top: 2px;
  }
  .ck {
    grid-template-columns: minmax(0, 1fr);
  }
  .ck-expect {
    grid-column: 1;
  }
}
</style>
