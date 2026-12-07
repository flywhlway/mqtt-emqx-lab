<script setup lang="ts">
// Flink 作业：状态、各算子进出条数、检查点、水位线、迟到丢弃。
import { computed } from 'vue'
import { fmtDuration, fmtMs, fmtNum, fmtTime } from '@/lib/format'
import type { PipelineStats } from '@/lib/types'

const props = defineProps<{ stats: PipelineStats }>()
const jobs = computed(() => props.stats.flink.jobs)
/** 算子链名字很长，取每一段的算子名并去掉编号，悬停看全名 */
const shortName = (name: string) => name.replace(/\[\d+\]/g, '').replace(/: (Writer|Committer)/g, '').split(' -> ').filter((s, i, a) => a.indexOf(s) === i).join(' → ')
const wmLag = (wm: number | null) => (wm ? Math.max(0, (props.stats.ts - wm) / 1000) : null)
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>Flink</h2>
      <span class="xs muted">10 秒滚动窗口：聚合与持续超速告警</span>
    </div>
    <div v-if="stats.flink.error" class="panel-body"><div class="note danger">读取 Flink 失败：{{ stats.flink.error }}</div></div>
    <div v-else-if="!jobs.length" class="panel-body"><div class="note warn">Flink 集群里没有作业。窗口聚合和超速告警都不会产生。</div></div>
    <template v-for="j in jobs" v-else :key="j.jid">
      <div class="panel-body job">
        <div class="row-wrap">
          <b class="mono">{{ j.name }}</b>
          <span :class="['badge', j.state === 'RUNNING' ? 'ok' : 'danger']">{{ j.state === 'RUNNING' ? '运行中 RUNNING' : j.state }}</span>
          <span class="xs muted">已运行 {{ fmtDuration(j.uptime_s) }}</span>
        </div>
        <div class="facts">
          <div><span class="xs faint">检查点 完成 / 失败</span><b class="mono">{{ fmtNum(j.checkpoints.completed) }} / <span :class="{ bad: (j.checkpoints.failed ?? 0) > 0 }">{{ fmtNum(j.checkpoints.failed) }}</span></b></div>
          <div><span class="xs faint">最近一次检查点耗时</span><b class="mono">{{ fmtMs(j.checkpoints.latest_ms) }}</b></div>
          <div>
            <span class="xs faint">水位线</span>
            <b class="mono">{{ fmtTime(j.watermark) }}</b>
            <span v-if="wmLag(j.watermark) !== null" class="xs muted">落后当前 {{ wmLag(j.watermark)!.toFixed(1) }} 秒</span>
          </div>
          <div><span class="xs faint">迟到丢弃</span><b :class="['mono', { warnv: j.late_records_dropped > 0 }]">{{ fmtNum(j.late_records_dropped) }} 条</b></div>
        </div>
      </div>
      <div class="table-wrap ops">
        <table class="table">
          <thead><tr><th>算子链</th><th>状态</th><th class="num">读入</th><th class="num">输出</th></tr></thead>
          <tbody>
            <tr v-for="v in j.vertices" :key="v.name">
              <td class="small wrap-any" :title="v.name">{{ shortName(v.name) }}</td>
              <td><span :class="['badge', v.status === 'RUNNING' ? 'ok' : 'warn']">{{ v.status }}</span></td>
              <td class="num mono">{{ fmtNum(v.records_in) }}</td>
              <td class="num mono">{{ fmtNum(v.records_out) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="foot xs muted">
        水位线表示「事件时间早于它的数据应该都到齐了」，窗口在水位线越过窗口结束时间后关闭并输出。
        迟到丢弃：设备离线补传的数据，事件时间（车端采集时间）太旧，所属窗口早已关闭，Flink 只能丢掉——这些数据仍会完整落到 ClickHouse 明细表，只是不再进窗口聚合。
      </p>
    </template>
  </section>
</template>

<style scoped>
.job {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
.facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--sp-3);
}
.facts div {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.facts b {
  font-size: var(--fs-md);
}
.bad {
  color: var(--danger);
}
.warnv {
  color: var(--warn);
}
.ops {
  border-top: 1px solid var(--border);
}
.foot {
  padding: 8px var(--sp-4) 10px;
  border-top: 1px solid var(--border);
}
@media (max-width: 720px) {
  .facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .foot {
    padding: 8px var(--sp-3);
  }
}
</style>
