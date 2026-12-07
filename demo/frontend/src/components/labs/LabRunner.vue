<script setup lang="ts">
// 实验运行页：左边步骤，右边是全部客户端共用的报文时序图（车端实验则是车辆状态时间线）。
import { ArrowLeft, Lightbulb, ListRestart, Loader, PlayCircle } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import PacketInspector from '@/components/PacketInspector.vue'
import PacketSequence from '@/components/PacketSequence.vue'
import { getRun } from '@/labs/runner'
import type { LabDef } from '@/labs/types'
import type { WirePacket } from '@/lib/mqttx'
import { useApp } from '@/stores/app'
import StepCard from './StepCard.vue'
import TlsPanel from './TlsPanel.vue'
import VehiclePanel from './VehiclePanel.vue'

const props = defineProps<{ def: LabDef }>()
const app = useApp()
const run = getRun(props.def)
const tab = ref<'steps' | 'side'>('steps')
const hidePing = ref(false)
onMounted(() => app.loadMeta().catch(() => undefined))

const running = computed(() => run.running.value)
const batch = computed(() => run.batch.value)
const cursor = computed(() => run.cursor)
const passed = computed(() => run.steps.filter((s) => s.status === 'pass').length)
const failed = computed(() => run.steps.filter((s) => s.status === 'fail').length)
const done = computed(() => run.done)
const packets = computed(() => run.packets.value)
const selected = computed(() => run.selected.value)
const sideLabel = computed(() => (props.def.view === 'vehicle' ? '车辆状态' : '报文'))
const needVehicle = computed(() => props.def.view === 'vehicle' && !run.vehicle.value)

function select(p: WirePacket) {
  run.selected.value = p
}
async function reset() {
  await run.reset()
  app.toast('实验已重置：客户端已断开，保留消息和代理策略已清理', 'ok')
}
</script>

<template>
  <div class="lab-head">
    <RouterLink to="/labs" class="btn btn-ghost btn-sm back"><ArrowLeft aria-hidden="true" />实验目录</RouterLink>
    <div class="title">
      <span class="no mono">实验 {{ String(def.no).padStart(2, '0') }}</span>
      <h2>{{ def.title }}</h2>
    </div>
    <p class="goal">{{ def.goal }}</p>
    <div class="row-wrap">
      <span v-for="c in def.concepts" :key="c" class="badge">{{ c }}</span>
    </div>
    <div class="actions row-wrap">
      <button class="btn btn-primary" :disabled="running || done || needVehicle" @click="run.runAll()">
        <component :is="batch ? Loader : PlayCircle" aria-hidden="true" :class="{ spin: batch }" />
        {{ batch ? '正在顺序执行…' : cursor > 0 ? '继续执行剩余步骤' : '全部顺序执行' }}
      </button>
      <button class="btn" :disabled="running || !run.started" @click="reset()"><ListRestart aria-hidden="true" />重置实验</button>
      <span class="progress" aria-live="polite">
        <span :class="['badge', failed ? 'danger' : done ? 'ok' : '']">{{ passed }} / {{ def.steps.length }} 步通过{{ failed ? `，${failed} 步未通过` : '' }}</span>
        <span class="faint xs">约需 {{ def.seconds }} 秒</span>
      </span>
    </div>
  </div>

  <div class="seg tabs" role="tablist" aria-label="实验分区">
    <button role="tab" :aria-selected="tab === 'steps'" :aria-pressed="tab === 'steps'" @click="tab = 'steps'">步骤</button>
    <button role="tab" :aria-selected="tab === 'side'" :aria-pressed="tab === 'side'" @click="tab = 'side'">
      {{ sideLabel }}<span v-if="def.view === 'packets'" class="cnt mono">{{ packets.length }}</span>
    </button>
  </div>

  <div class="lab-grid" :data-tab="tab">
    <div class="steps-col">
      <section class="panel">
        <div class="panel-head"><h2>步骤</h2></div>
        <div v-if="needVehicle" class="note warn inset">先在{{ sideLabel }}面板里选一辆在线的车。</div>
        <StepCard v-for="(s, i) in def.steps" :key="i" :index="i" :step="s" :state="run.steps[i]" :current="i === cursor"
          :disabled="running || needVehicle" @run="run.runStep(i)" />
      </section>
      <TlsPanel v-if="def.extra === 'tls'" />
      <section class="panel">
        <div class="panel-head"><Lightbulb :size="16" aria-hidden="true" class="bulb" /><h2>要点小结</h2></div>
        <ul class="takeaways">
          <li v-for="(t, i) in def.takeaways" :key="i">{{ t }}</li>
        </ul>
      </section>
    </div>

    <div class="side-col">
      <VehiclePanel v-if="def.view === 'vehicle'" :run="run" />
      <section v-else class="panel">
        <div class="panel-head">
          <h2>报文时序</h2>
          <span class="faint xs">本实验所有客户端的真实报文</span>
          <span class="spacer" />
          <label class="check"><input v-model="hidePing" type="checkbox" />隐藏心跳</label>
        </div>
        <PacketSequence :packets="packets" :participants="run.participants.value" :selected="selected?.seq ?? null" :hide-ping="hidePing" :height="380"
          @select="select" />
        <div class="insp"><PacketInspector :packet="selected" /></div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.lab-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--sp-2) var(--sp-4);
  align-items: start;
}
.back {
  grid-column: 1 / -1;
  justify-self: start;
  margin-left: -9px;
}
.title {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
}
.title h2 {
  font-size: var(--fs-xl);
  font-weight: 650;
}
.no {
  font-size: var(--fs-xs);
  color: var(--accent);
  font-weight: 600;
  letter-spacing: 0.04em;
}
.goal {
  grid-column: 1;
  color: var(--text-2);
  font-size: var(--fs-sm);
  max-width: 78ch;
}
.lab-head > .row-wrap:not(.actions) {
  grid-column: 1;
}
.actions {
  grid-column: 2;
  grid-row: 2 / span 3;
  align-self: start;
  justify-content: flex-end;
  max-width: 420px;
}
.progress {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  flex-basis: 100%;
  justify-content: flex-end;
}
.tabs {
  display: none;
}
.cnt {
  margin-left: 6px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.lab-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.92fr) minmax(0, 1fr);
  gap: var(--sp-4);
  align-items: start;
}
.steps-col,
.side-col {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  min-width: 0;
}
.side-col {
  position: sticky;
  top: calc(var(--topbar-h) + var(--sp-3));
  max-height: calc(100dvh - var(--topbar-h) - var(--sp-5));
  overflow-y: auto;
}
.inset {
  margin: var(--sp-3) var(--sp-4) 0;
}
.insp {
  border-top: 1px solid var(--border);
  padding: var(--sp-3) var(--sp-4);
}
/* 右栏较窄，解析表和十六进制上下排 */
.insp :deep(.body) {
  grid-template-columns: minmax(0, 1fr);
}
.bulb {
  color: var(--warn);
}
.takeaways {
  margin: 0;
  padding: var(--sp-3) var(--sp-4) var(--sp-4) calc(var(--sp-4) + 18px);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 1023px) {
  .lab-head {
    grid-template-columns: minmax(0, 1fr);
  }
  .actions {
    grid-column: 1;
    grid-row: auto;
    justify-content: flex-start;
    max-width: none;
  }
  .progress {
    justify-content: flex-start;
  }
  .tabs {
    display: inline-flex;
    align-self: flex-start;
  }
  .lab-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .steps-col,
  .side-col {
    display: none;
    gap: var(--sp-3);
  }
  .side-col {
    position: static;
    max-height: none;
    overflow: visible;
  }
  .lab-grid[data-tab='steps'] .steps-col,
  .lab-grid[data-tab='side'] .side-col {
    display: flex;
  }
}
</style>
