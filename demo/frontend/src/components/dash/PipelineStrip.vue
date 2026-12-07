<script setup lang="ts">
// 管道健康条：设备 → EMQX → Kafka → Flink → ClickHouse，每段一个真实数字，整条可点进管道页。
import { ChevronRight, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-vue-next'
import { computed } from 'vue'
import { usePipeline } from './usePipeline'
import { fmtAgo, fmtCompact, fmtNum } from '@/lib/format'
import { useLive } from '@/stores/live'

const live = useLive()
const pipeline = usePipeline()

interface Seg {
  key: string
  name: string
  value: string
  unit: string
  sub: string
  error?: string
  warn?: boolean
}
const segs = computed<Seg[]>(() => {
  const p = pipeline.value
  const rule = p?.emqx.rules.find((r) => r.id === 'iov_telemetry_to_kafka')
  const raw = p?.kafka.topics.find((t) => t.topic === 'iov.telemetry.raw')
  const job = p?.flink.jobs[0]
  const flinkLag = p?.kafka.groups.find((g) => g.group.startsWith('flink'))?.lag
  const tel = p?.clickhouse.tables.telemetry
  return [
    {
      key: 'dev', name: '设备', value: live.fleet ? `${live.fleet.states.online ?? 0}/${live.fleet.total}` : '—', unit: '在线',
      sub: `离线缓存 ${fmtNum(live.fleet?.buffer_len)} 条`, warn: (live.fleet?.buffer_len ?? 0) > 0,
    },
    {
      key: 'emqx', name: 'EMQX 规则引擎', value: rule ? fmtNum(rule.rate, 1) : '—', unit: '条/秒命中',
      sub: rule ? `遥测入 Kafka 规则，动作失败 ${fmtNum(rule.actions_failed)}` : '等待管道统计…',
      error: p?.emqx.error ?? live.emqx.error, warn: (rule?.actions_failed ?? 0) > 0,
    },
    {
      key: 'kafka', name: 'Kafka', value: raw ? fmtNum(raw.rate, 1) : '—', unit: '条/秒写入',
      sub: raw ? `iov.telemetry.raw 位点 ${fmtCompact(raw.end_offset)}` : '等待管道统计…', error: p?.kafka.error,
    },
    {
      key: 'flink', name: 'Flink', value: job ? job.state : p ? '无作业' : '—', unit: '',
      sub: flinkLag !== undefined ? `消费积压 ${fmtNum(flinkLag)} 条` : '10 秒窗口聚合与告警',
      error: p?.flink.error ?? (p && !job ? '没有在运行的作业' : job && job.state !== 'RUNNING' ? `作业状态 ${job.state}` : undefined),
    },
    {
      key: 'ch', name: 'ClickHouse', value: tel ? fmtCompact(tel.rows) : '—', unit: '行遥测',
      sub: tel ? `最后写入 ${fmtAgo(tel.last_ingest_ts)}` : '等待管道统计…', error: p?.clickhouse.error,
    },
  ]
})
</script>

<template>
  <RouterLink to="/pipeline" class="strip panel" aria-label="数据管道健康状况，点击查看管道详情">
    <template v-for="(s, i) in segs" :key="s.key">
      <ChevronRight v-if="i" class="arrow" :size="16" aria-hidden="true" />
      <div :class="['seg-item', { err: s.error, warn: !s.error && s.warn }]">
        <div class="seg-top">
          <component :is="s.error ? CircleAlert : s.warn ? TriangleAlert : CircleCheck" :size="13" class="ic" aria-hidden="true" />
          <span class="seg-name">{{ s.name }}</span>
          <span class="state xs">{{ s.error ? '异常' : s.warn ? '注意' : '正常' }}</span>
        </div>
        <div class="seg-val"><b class="mono">{{ s.value }}</b><span v-if="s.unit" class="xs muted">{{ s.unit }}</span></div>
        <div class="xs seg-sub wrap-any">{{ s.error ?? s.sub }}</div>
      </div>
    </template>
  </RouterLink>
</template>

<style scoped>
.strip {
  display: flex;
  align-items: stretch;
  color: var(--text);
  text-decoration: none;
  overflow: hidden;
}
.strip:hover {
  border-color: var(--border-strong);
  text-decoration: none;
}
.arrow {
  align-self: center;
  flex: none;
  color: var(--text-3);
  margin: 0 -8px;
  z-index: 1;
}
.seg-item {
  flex: 1 1 0;
  min-width: 0;
  padding: 10px 16px;
  display: flex;
  flex-direction: column;
  gap: 1px;
  border-top: 2px solid var(--ok);
}
.seg-item.warn {
  border-top-color: var(--warn);
}
.seg-item.err {
  border-top-color: var(--danger);
  background: var(--danger-soft);
}
.seg-top {
  display: flex;
  align-items: center;
  gap: 5px;
}
.ic,
.state {
  color: var(--ok);
}
.warn .ic,
.warn .state {
  color: var(--warn);
}
.err .ic,
.err .state,
.err .seg-sub {
  color: var(--danger);
}
.seg-name {
  font-size: var(--fs-sm);
  font-weight: 600;
}
.seg-val {
  display: flex;
  align-items: baseline;
  gap: 5px;
}
.seg-val b {
  font-size: var(--fs-lg);
  font-weight: 600;
}
.seg-sub {
  color: var(--text-2);
}
@media (max-width: 900px) {
  .strip {
    flex-direction: column;
  }
  .arrow {
    display: none;
  }
  .seg-item {
    border-top: none;
    border-left: 3px solid var(--ok);
    border-bottom: 1px solid var(--border);
    padding: 8px 12px;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 10px;
  }
  .seg-item:last-child {
    border-bottom: none;
  }
  .seg-item.warn {
    border-left-color: var(--warn);
  }
  .seg-item.err {
    border-left-color: var(--danger);
  }
  .seg-top {
    flex: 1 1 130px;
  }
  .seg-sub {
    flex: 1 1 100%;
  }
}
</style>
