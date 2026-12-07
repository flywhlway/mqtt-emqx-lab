<script setup lang="ts">
// 分步讲解的步进器：上一步 / 下一步 / 自动播放。当前步骤由父组件保存在 URL 里。
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Tour } from './model'

const props = defineProps<{ tour: Tour; step: number }>()
const emit = defineEmits<{ 'update:step': [n: number] }>()
const playing = ref(false)
let timer: number | undefined

const cur = computed(() => props.tour.steps[props.step])
const last = computed(() => props.tour.steps.length - 1)
const go = (n: number) => emit('update:step', Math.min(last.value, Math.max(0, n)))

function stop() {
  playing.value = false
  window.clearInterval(timer)
}
function toggle() {
  if (playing.value) return stop()
  if (props.step >= last.value) go(0)
  playing.value = true
  // 每步停 6 秒，够读完一段说明
  timer = window.setInterval(() => {
    if (props.step >= last.value) stop()
    else go(props.step + 1)
  }, 6000)
}
watch(() => props.tour.key, stop)
onBeforeUnmount(stop)
</script>

<template>
  <div :class="['tour', tour.dir]">
    <div class="bar">
      <ol class="dots" :aria-label="`${tour.label}，共 ${tour.steps.length} 步`">
        <li v-for="(s, i) in tour.steps" :key="s.title">
          <button type="button" :class="{ on: i === step, done: i < step }" :aria-current="i === step ? 'step' : undefined" :aria-label="`第 ${i + 1} 步：${s.title}`" @click="stop(); go(i)">{{ i + 1 }}</button>
        </li>
      </ol>
      <span class="spacer" />
      <button class="btn btn-sm" type="button" :disabled="step === 0" @click="stop(); go(step - 1)"><ChevronLeft aria-hidden="true" />上一步</button>
      <button class="btn btn-sm btn-primary" type="button" :disabled="step === last" @click="stop(); go(step + 1)">下一步<ChevronRight aria-hidden="true" /></button>
      <button class="btn btn-sm" type="button" :aria-pressed="playing" @click="toggle"><component :is="playing ? Pause : Play" aria-hidden="true" />{{ playing ? '暂停' : '自动播放' }}</button>
    </div>
    <div class="body" aria-live="polite">
      <h3><span class="mono n">{{ step + 1 }}/{{ tour.steps.length }}</span>{{ cur.title }}</h3>
      <p>{{ cur.text }}</p>
    </div>
  </div>
</template>

<style scoped>
.tour {
  --c: var(--up);
  border-top: 1px solid var(--border);
  border-left: 3px solid var(--c);
}
.tour.down {
  --c: var(--down);
}
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
  padding: 10px var(--sp-4) 0;
}
.dots {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.dots button {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  cursor: pointer;
}
.dots button.done {
  color: var(--c);
  border-color: var(--c);
}
.dots button.on {
  background: var(--c);
  border-color: var(--c);
  color: var(--text-inverse);
  font-weight: 700;
}
.body {
  padding: 10px var(--sp-4) var(--sp-4);
  min-height: 108px;
}
.body h3 {
  font-size: var(--fs-md);
  font-weight: 650;
  margin-bottom: 4px;
}
.n {
  color: var(--c);
  margin-right: 8px;
  font-weight: 600;
}
.body p {
  font-size: var(--fs-sm);
  color: var(--text-2);
  line-height: 1.75;
  max-width: 86ch;
}
@media (max-width: 720px) {
  .bar,
  .body {
    padding-left: var(--sp-3);
    padding-right: var(--sp-3);
  }
  .dots button {
    width: 32px;
    height: 32px;
  }
}
</style>
