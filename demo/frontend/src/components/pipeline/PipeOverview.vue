<script setup lang="ts">
// 管道总览：上面一条分段示意，下面每个组件一张明细卡。数据优先用 WebSocket 每 3 秒推来的统计，首屏先主动取一次。
import { ChevronRight, CircleAlert } from 'lucide-vue-next'
import { computed } from 'vue'
import PipeFlink from './PipeFlink.vue'
import PipeKafka from './PipeKafka.vue'
import PipeStore from './PipeStore.vue'
import { usePipeline } from '@/components/dash/usePipeline'
import { fmtCompact, fmtMs, fmtNum, fmtTime } from '@/lib/format'
import { useLive } from '@/stores/live'

const live = useLive()
const stats = usePipeline()

interface Stage {
  key: string
  name: string
  role: string
  lines: Array<{ label: string; value: string }>
  error?: string
}
const stages = computed<Stage[]>(() => {
  const p = stats.value
  const topic = (name: string) => p?.kafka.topics.find((t) => t.topic === name)
  const rules = p?.emqx.rules ?? []
  const tel = rules.find((r) => r.id === 'iov_telemetry_to_kafka')
  const job = p?.flink.jobs[0]
  const raw = topic('iov.telemetry.raw')
  const agg = topic('iov.telemetry.agg10s')
  const alerts = topic('iov.alerts')
  return [
    {
      key: 'dev', name: '设备', role: '发布遥测',
      lines: [
        { label: '在线', value: live.fleet ? `${live.fleet.states.online ?? 0}/${live.fleet.total}` : '—' },
        { label: '云端实收', value: `${fmtNum(live.cloud.rate_in, 1)} 条/秒` },
      ],
    },
    {
      key: 'emqx', name: 'EMQX 规则引擎', role: 'SQL 筛选，写 Kafka', error: p?.emqx.error,
      lines: [
        { label: '启用规则', value: p ? `${rules.filter((r) => r.enable).length}/${rules.length}` : '—' },
        { label: '遥测规则命中', value: tel ? `${fmtNum(tel.rate, 1)} 条/秒` : '—' },
      ],
    },
    {
      key: 'kafka1', name: 'Kafka', role: '原始明细 iov.telemetry.raw', error: p?.kafka.error,
      lines: [
        { label: '写入', value: raw ? `${fmtNum(raw.rate, 1)} 条/秒` : '—' },
        { label: '末端位点', value: raw ? fmtCompact(raw.end_offset) : '—' },
      ],
    },
    {
      key: 'flink', name: 'Flink', role: '10 秒窗口聚合与告警',
      error: p?.flink.error ?? (p && !job ? '没有在运行的作业' : job && job.state !== 'RUNNING' ? `作业状态 ${job.state}` : undefined),
      lines: [
        { label: '作业', value: job?.state ?? '—' },
        { label: '迟到丢弃', value: job ? `${fmtNum(job.late_records_dropped)} 条` : '—' },
      ],
    },
    {
      key: 'kafka2', name: 'Kafka', role: '结果 agg10s / alerts', error: p?.kafka.error,
      lines: [
        { label: '窗口结果', value: agg ? fmtCompact(agg.end_offset) : '—' },
        { label: '告警', value: alerts ? fmtCompact(alerts.end_offset) : '—' },
      ],
    },
    {
      key: 'ch', name: 'ClickHouse', role: '落库与查询', error: p?.clickhouse.error,
      lines: [
        { label: '遥测行数', value: p?.clickhouse.tables.telemetry ? fmtCompact(p.clickhouse.tables.telemetry.rows) : '—' },
        { label: '端到端 P95', value: fmtMs(p?.clickhouse.latency_1m.e2e_p95) },
      ],
    },
  ]
})
</script>

<template>
  <div class="col wrap">
    <div v-if="!stats" class="panel"><div class="empty">正在读取管道统计（EMQX、Kafka、Flink、ClickHouse 各查一次）…</div></div>
    <template v-else>
      <section class="flow" aria-label="数据管道分段示意">
        <template v-for="(s, i) in stages" :key="s.key">
          <ChevronRight v-if="i" class="arrow" :size="18" aria-hidden="true" />
          <div :class="['stage', { err: s.error }]">
            <div class="stage-name">{{ s.name }}<CircleAlert v-if="s.error" :size="13" aria-hidden="true" /></div>
            <div class="xs muted">{{ s.role }}</div>
            <div v-if="s.error" class="xs err-text wrap-any">异常：{{ s.error }}</div>
            <dl v-else class="lines">
              <template v-for="l in s.lines" :key="l.label"><dt>{{ l.label }}</dt><dd class="mono">{{ l.value }}</dd></template>
            </dl>
          </div>
        </template>
      </section>
      <p class="xs muted">统计时间 <span class="mono">{{ fmtTime(stats.ts) }}</span>，每 3 秒刷新。</p>

      <div class="grid cols-2 cards">
        <div class="col stack">
        <section class="panel rules-card">
          <div class="panel-head">
            <h2>EMQX 规则引擎</h2>
            <span class="xs muted">每条规则的计数</span>
            <span class="spacer" />
            <RouterLink class="btn btn-sm" :to="{ path: '/pipeline', query: { tab: 'rules' } }">看 SQL 与动作</RouterLink>
          </div>
          <div v-if="stats.emqx.error" class="panel-body"><div class="note danger">读取规则失败：{{ stats.emqx.error }}</div></div>
          <div v-else class="table-wrap">
            <table class="table">
              <thead>
                <tr><th>规则</th><th class="num" title="进入这条规则的消息或事件数">命中</th><th class="num" title="满足 WHERE 条件">通过</th><th class="num" title="多数是 WHERE 不满足，属于正常筛掉">未通过</th><th class="num">动作成功</th><th class="num">动作失败</th><th class="num">条/秒</th></tr>
              </thead>
              <tbody>
                <tr v-for="r in stats.emqx.rules" :key="r.id" :class="{ off: !r.enable }">
                  <td><span class="mono small">{{ r.id }}</span><span v-if="!r.enable" class="badge">已停用</span></td>
                  <td class="num mono">{{ fmtNum(r.matched) }}</td>
                  <td class="num mono">{{ fmtNum(r.passed) }}</td>
                  <td class="num mono muted">{{ fmtNum(r.failed) }}</td>
                  <td class="num mono">{{ fmtNum(r.actions_success) }}</td>
                  <td :class="['num mono', { bad: r.actions_failed > 0 }]">{{ fmtNum(r.actions_failed) }}</td>
                  <td class="num mono">{{ fmtNum(r.rate, 1) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="foot xs muted">「未通过」不是出错：阈值类规则对每条遥测都会命中一次，WHERE 不满足就计入未通过。真正要盯的是「动作失败」。</p>
        </section>
        <PipeKafka :stats="stats" />
        </div>
        <div class="col stack">
          <PipeStore :stats="stats" />
          <PipeFlink :stats="stats" />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.wrap {
  gap: var(--sp-3);
}
.flow {
  display: flex;
  align-items: stretch;
  gap: 2px;
}
.arrow {
  align-self: center;
  flex: none;
  color: var(--up);
}
.stage {
  flex: 1 1 0;
  min-width: 0;
  padding: 10px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-top: 2px solid var(--up);
  border-radius: var(--radius);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.stage.err {
  border-color: var(--danger);
  background: var(--danger-soft);
}
.stage-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  font-size: var(--fs-sm);
}
.stage.err .stage-name,
.err-text {
  color: var(--danger);
}
.lines {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 1px 8px;
  margin: 4px 0 0;
  font-size: var(--fs-sm);
}
.lines dt {
  color: var(--text-3);
  white-space: nowrap;
}
.lines dd {
  margin: 0;
  text-align: right;
  font-weight: 600;
  white-space: nowrap;
}
.cards {
  gap: var(--sp-4);
  align-items: start;
}
.stack {
  gap: var(--sp-4);
}
.cards .badge {
  margin-left: 6px;
}
.rules-card .table th,
.rules-card .table td {
  padding-left: 7px;
  padding-right: 7px;
}
.rules-card .table th:first-child,
.rules-card .table td:first-child {
  padding-left: var(--sp-4);
}
tr.off td {
  opacity: 0.55;
}
td.bad {
  color: var(--danger);
  font-weight: 600;
}
.foot {
  padding: 8px var(--sp-4) 10px;
  border-top: 1px solid var(--border);
}
@media (max-width: 1180px) {
  .flow {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--sp-2);
  }
  .arrow {
    display: none;
  }
  .cards {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .flow {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .cards,
  .stack {
    gap: var(--sp-3);
  }
  .foot {
    padding: 8px var(--sp-3);
  }
}
</style>
