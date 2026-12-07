<script setup lang="ts">
// 实验目录：每个实验一张卡片（标题、目标、涉及概念、步骤数、进度）。
import { ArrowRight, Car, Check, Clock, ListChecks, Radio } from 'lucide-vue-next'
import { LABS } from '@/labs'
import { peekRun } from '@/labs/runner'

function progress(id: string) {
  const r = peekRun(id)
  if (!r || !r.started) return null
  const pass = r.steps.filter((s) => s.status === 'pass').length
  const fail = r.steps.filter((s) => s.status === 'fail' || s.status === 'error').length
  return { pass, fail, total: r.steps.length, done: r.done }
}
</script>

<template>
  <div class="page-head">
    <p class="lead">
      每个实验都由浏览器里的真实 MQTT 客户端一步步执行；每一步的「通过 / 未通过」由抓到的报文或 EMQX、后端接口的返回值判定，不是预先写好的动画。
    </p>
  </div>
  <div class="cards">
    <RouterLink v-for="l in LABS" :key="l.id" :to="`/labs/${l.id}`" class="card">
      <div class="top">
        <span class="no mono">实验 {{ String(l.no).padStart(2, '0') }}</span>
        <span class="spacer" />
        <span v-if="progress(l.id)" :class="['badge', progress(l.id)!.fail ? 'danger' : progress(l.id)!.done ? 'ok' : 'info']">
          <Check v-if="progress(l.id)!.done && !progress(l.id)!.fail" :size="12" aria-hidden="true" />
          {{ progress(l.id)!.done ? (progress(l.id)!.fail ? `${progress(l.id)!.fail} 步未通过` : '全部通过') : `进行中 ${progress(l.id)!.pass}/${progress(l.id)!.total}` }}
        </span>
      </div>
      <h2>{{ l.title }}</h2>
      <p class="goal">{{ l.goal }}</p>
      <div class="row-wrap tags">
        <span v-for="c in l.concepts" :key="c" class="badge">{{ c }}</span>
      </div>
      <div class="foot">
        <span class="row"><ListChecks :size="14" aria-hidden="true" />{{ l.steps.length }} 步</span>
        <span class="row"><Clock :size="14" aria-hidden="true" />约 {{ l.seconds }} 秒</span>
        <span class="row"><component :is="l.view === 'vehicle' ? Car : Radio" :size="14" aria-hidden="true" />{{ l.view === 'vehicle' ? '车端模拟器' : '浏览器客户端' }}</span>
        <span class="spacer" />
        <span class="go">进入<ArrowRight :size="14" aria-hidden="true" /></span>
      </div>
    </RouterLink>
  </div>
</template>

<style scoped>
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: var(--sp-4);
}
.card {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-4);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  text-decoration: none;
  transition: border-color var(--dur-fast);
  min-width: 0;
}
.card:hover {
  border-color: var(--accent);
  text-decoration: none;
}
.top {
  display: flex;
  align-items: center;
  min-height: 22px;
}
.no {
  font-size: var(--fs-xs);
  color: var(--accent);
  font-weight: 600;
  letter-spacing: 0.04em;
}
h2 {
  font-size: var(--fs-lg);
  font-weight: 650;
}
.goal {
  color: var(--text-2);
  font-size: var(--fs-sm);
  flex: 1;
}
.tags {
  gap: 6px;
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  margin-top: var(--sp-2);
  padding-top: var(--sp-3);
  border-top: 1px solid var(--border);
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.foot .row {
  gap: 5px;
}
.go {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--accent);
  font-weight: 600;
}
@media (max-width: 720px) {
  .cards {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sp-3);
  }
}
</style>
