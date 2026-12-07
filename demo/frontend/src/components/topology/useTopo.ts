// 拓扑图的实时部分：每个节点的健康状态与图上显示的几行数字、每条边的真实速率。
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { usePipeline } from '@/components/dash/usePipeline'
import { fmtCompact, fmtMs, fmtNum } from '@/lib/format'
import type { DeviceKind } from '@/lib/types'
import { useLive } from '@/stores/live'

export type Health = 'ok' | 'warn' | 'danger' | 'idle'
export interface NodeLive {
  status: Health
  statusText: string
  /** 图上节点里显示的 1～2 行 */
  lines: string[]
}
export interface EdgeLive {
  /** 条/秒，0 表示静止 */
  rate: number
  label: string
}
export interface Metric {
  label: string
  value: string
}

export function useTopo() {
  const live = useLive()

  // ---- 各类设备的上行速率：云端按序号数到的条数，相邻两帧快照相减 ----
  const kindRate = ref<Record<DeviceKind, number>>({ veh: 0, pile: 0, sensor: 0 })
  let prev: { ts: number; sum: Record<DeviceKind, number> } | null = null
  watch(() => live.tick, (t) => {
    if (!t) return
    const sum: Record<DeviceKind, number> = { veh: 0, pile: 0, sensor: 0 }
    for (const s of t.shadows) if (s.recv) sum[s.kind] += s.recv.unique + s.recv.duplicates
    if (prev && t.ts > prev.ts) {
      const dt = (t.ts - prev.ts) / 1000
      const next = { ...kindRate.value }
      for (const k of ['veh', 'pile', 'sensor'] as DeviceKind[]) {
        const r = Math.max(0, (sum[k] - prev.sum[k]) / dt)
        next[k] = next[k] ? next[k] * 0.6 + r * 0.4 : r // 轻度平滑，避免每秒跳动
      }
      kindRate.value = next
    }
    prev = { ts: t.ts, sum }
  }, { immediate: true })

  // ---- 指令速率：最近 60 秒内「已发出」的指令数 ----
  const cmdTimes = ref<number[]>([])
  const off = live.on('cmd', (e: any) => {
    if (e.stage === 'sent') cmdTimes.value = [...cmdTimes.value, Date.now()].slice(-200)
  })
  onBeforeUnmount(off)
  const cmdPerMin = computed(() => {
    const now = live.tick?.ts ?? Date.now()
    return cmdTimes.value.filter((t) => now - t < 60_000).length
  })

  const p = usePipeline()
  const topic = (name: string) => p.value?.kafka.topics.find((t) => t.topic === name)
  const rule = (id: string) => p.value?.emqx.rules.find((r) => r.id === id)
  const job = computed(() => p.value?.flink.jobs[0])
  const kindCount = (kind: DeviceKind) => {
    const list = live.devices.filter((d) => d.kind === kind)
    return { total: list.length, online: list.filter((d) => d.state === 'online').length }
  }
  const policies = computed(() => Object.keys(live.chaos.policies).length)
  const kafkaIn = computed(() => (p.value?.kafka.topics ?? []).filter((t) => t.topic !== 'iov.telemetry.agg10s').reduce((s, t) => s + t.rate, 0))
  const kafkaAll = computed(() => (p.value?.kafka.topics ?? []).reduce((s, t) => s + t.rate, 0))
  const ruleRate = computed(() => (p.value?.emqx.rules ?? []).reduce((s, r) => s + r.rate, 0))
  const rps = (n: number | undefined) => `${fmtNum(n ?? 0, 1)}/秒`
  /** 图上边的标签：只放数字，单位（条/秒）在图例里统一说明 */
  const num = (n: number | undefined) => fmtNum(n ?? 0, 1)

  const nodes = computed<Record<string, NodeLive>>(() => {
    const ready = !!live.tick
    const pipe = p.value
    const idle: NodeLive = { status: 'idle', statusText: '等待数据', lines: [] }
    const kindNode = (kind: DeviceKind): NodeLive => {
      const c = kindCount(kind)
      if (!ready) return idle
      if (!c.total) return { status: 'idle', statusText: '没有设备', lines: ['0 台'] }
      return {
        status: c.online === c.total ? 'ok' : c.online ? 'warn' : 'danger', statusText: c.online === c.total ? '全部在线' : `${c.total - c.online} 台不在线`,
        lines: [`${c.online}/${c.total} 在线`, `遥测 ${rps(kindRate.value[kind])}`],
      }
    }
    const emqxErr = live.emqx.error ?? pipe?.emqx.error
    const emqxStatus: Health = !ready ? 'idle' : emqxErr ? 'danger' : 'ok'
    const j = job.value
    const flinkErr = pipe?.flink.error ?? (pipe && !j ? '没有在运行的作业' : j && j.state !== 'RUNNING' ? `作业状态 ${j.state}` : undefined)
    const online = live.fleet?.states.online ?? 0
    const total = live.fleet?.total ?? 0
    return {
      devices: { status: !ready ? 'idle' : online === total ? 'ok' : 'warn', statusText: ready ? `${online}/${total} 在线` : '等待数据', lines: [] },
      veh: kindNode('veh'),
      pile: kindNode('pile'),
      sensor: kindNode('sensor'),
      proxy: !ready ? idle : {
        status: policies.value ? 'warn' : 'ok', statusText: policies.value ? '故障生效中' : '透传',
        lines: [`${live.chaos.links} 条链路`, policies.value ? `${policies.value} 条故障策略` : '无故障策略'],
      },
      emqx: { status: emqxStatus, statusText: emqxErr ? '异常' : ready ? '正常' : '等待数据', lines: [] },
      listener: { status: emqxStatus, statusText: emqxErr ? '异常' : '正常', lines: [`连接 ${fmtNum(live.emqx.live_connections)} · 收到 ${rps(live.emqx.received_rate)}`] },
      auth: {
        status: emqxStatus, statusText: emqxErr ? '异常' : '正常',
        lines: [pipe ? `认证失败 ${fmtCompact(rule('iov_security_authn_fail')?.matched)} · 越权 ${fmtCompact(rule('iov_security_authz_deny')?.matched)}` : '文件 ACL，未匹配即拒绝'],
      },
      session: {
        status: emqxStatus, statusText: emqxErr ? '异常' : '正常',
        lines: [`会话 ${fmtNum(live.emqx.sessions)} · 订阅 ${fmtNum(live.emqx.subscriptions)} · 主题 ${fmtNum(live.emqx.topics)}`],
      },
      rules: {
        status: pipe?.emqx.error ? 'danger' : pipe ? 'ok' : 'idle', statusText: pipe?.emqx.error ? '异常' : pipe ? '正常' : '等待数据',
        lines: [pipe ? `${pipe.emqx.rules.filter((r) => r.enable).length} 条规则 · 命中 ${rps(ruleRate.value)}` : '等待管道统计'],
      },
      svc: !ready ? idle : {
        status: live.cloud.connected ? 'ok' : 'danger', statusText: live.cloud.connected ? '已连接' : '未连接',
        lines: ['svc-backend', `实收 ${rps(live.cloud.rate_in)}`],
      },
      kafka: !pipe ? idle : pipe.kafka.error ? { status: 'danger', statusText: '异常', lines: [pipe.kafka.error] } : {
        status: 'ok', statusText: '正常',
        lines: [`${pipe.kafka.topics.length} 个主题`, `写入 ${rps(kafkaAll.value)}`, `raw 位点 ${fmtCompact(topic('iov.telemetry.raw')?.end_offset)}`],
      },
      flink: !pipe ? idle : flinkErr ? { status: 'danger', statusText: '异常', lines: [flinkErr] } : {
        status: 'ok', statusText: '正常', lines: [`作业 ${j!.state}`, `迟到丢弃 ${fmtNum(j!.late_records_dropped)}`],
      },
      clickhouse: !pipe ? idle : pipe.clickhouse.error ? { status: 'danger', statusText: '异常', lines: [pipe.clickhouse.error] } : {
        status: 'ok', statusText: '正常',
        lines: [`遥测 ${fmtCompact(pipe.clickhouse.tables.telemetry?.rows)} 行`, `P95 ${fmtMs(pipe.clickhouse.latency_1m.e2e_p95)}`],
      },
      api: {
        status: live.connected ? 'ok' : 'danger', statusText: live.connected ? '正常' : '连不上',
        lines: ['REST + WebSocket', ready ? `实时通道 ${live.tick!.hub.clients} 个` : ''],
      },
      browser: {
        status: live.connected ? 'ok' : 'danger', statusText: live.connected ? '实时已连接' : '实时已断开',
        lines: [live.connected ? '每秒收到 1 帧快照' : '正在自动重连'],
      },
    }
  })

  const edges = computed<Record<string, EdgeLive>>(() => {
    const emqxIn = live.emqx.received_rate ?? 0
    const cloudIn = live.cloud.rate_in
    const raw = topic('iov.telemetry.raw')?.rate ?? 0
    const agg = topic('iov.telemetry.agg10s')?.rate ?? 0
    const cmd = cmdPerMin.value
    const cmdEdge: EdgeLive = { rate: cmd / 60, label: cmd ? `${cmd}/分` : '空闲' }
    const inner: EdgeLive = { rate: emqxIn, label: '' }
    return {
      // 设备 → 代理 → EMQX → 云端服务是同一股上行流量，统一用云端订阅者数到的速率（含遥测、CAN、状态、应答）
      dev_proxy: { rate: cloudIn, label: num(cloudIn) },
      proxy_emqx: { rate: cloudIn, label: num(cloudIn) },
      in1: inner,
      in2: inner,
      in3: { rate: ruleRate.value, label: '' },
      session_svc: { rate: cloudIn, label: num(cloudIn) },
      rules_kafka: { rate: kafkaIn.value, label: num(kafkaIn.value) },
      kafka_flink: { rate: raw, label: num(raw) },
      flink_kafka: { rate: agg, label: num(agg) },
      kafka_ch: { rate: kafkaAll.value, label: num(kafkaAll.value) },
      ch_api: { rate: 0, label: 'SQL 查询' },
      api_browser: { rate: live.connected ? 1 : 0, label: live.connected ? '1 帧/秒' : '断开' },
      svc_session: cmdEdge,
      emqx_proxy: cmdEdge,
      proxy_dev: cmdEdge,
    }
  })

  /** 详情面板里的实时指标 */
  function metrics(detail: string): Metric[] {
    const pipe = p.value
    const j = job.value
    switch (detail) {
      case 'devices':
        return [
          { label: '在线 / 总数', value: live.fleet ? `${live.fleet.states.online ?? 0} / ${live.fleet.total}` : '—' },
          { label: '车辆遥测', value: rps(kindRate.value.veh) },
          { label: '充电桩遥测', value: rps(kindRate.value.pile) },
          { label: '传感器遥测', value: rps(kindRate.value.sensor) },
          { label: '离线缓存积压', value: `${fmtNum(live.fleet?.buffer_len)} 条` },
        ]
      case 'proxy':
        return [
          { label: '经过代理的链路', value: `${live.chaos.links} 条` },
          { label: '生效中的故障策略', value: `${policies.value} 条` },
          ...Object.entries(live.chaos.policies).slice(0, 4).map(([k, v]) => ({
            label: k, value: [v.delay_ms ? `时延 ${v.delay_ms} ms` : '', v.drop_c2s ? '丢上行' : '', v.drop_s2c ? '丢下行' : ''].filter(Boolean).join('、') + (v.remaining_s ? `，剩 ${Math.ceil(v.remaining_s)} 秒` : ''),
          })),
        ]
      case 'emqx':
        return [
          { label: '在线连接 / 会话', value: `${fmtNum(live.emqx.live_connections)} / ${fmtNum(live.emqx.sessions)}` },
          { label: '收到', value: rps(live.emqx.received_rate) },
          { label: '发出', value: rps(live.emqx.sent_rate) },
          { label: '丢弃', value: rps(live.emqx.dropped_rate) },
          { label: '保留消息', value: fmtNum(live.emqx.retained) },
        ]
      case 'listener':
        return [{ label: '在线连接', value: fmtNum(live.emqx.live_connections) }, { label: 'Broker 收到', value: rps(live.emqx.received_rate) }]
      case 'auth':
        return [
          { label: '认证失败（累计）', value: fmtNum(rule('iov_security_authn_fail')?.matched) },
          { label: '越权被拒（累计）', value: fmtNum(rule('iov_security_authz_deny')?.matched) },
        ]
      case 'session':
        return [
          { label: '会话数', value: fmtNum(live.emqx.sessions) },
          { label: '订阅数', value: fmtNum(live.emqx.subscriptions) },
          { label: '主题数', value: fmtNum(live.emqx.topics) },
          { label: '共享订阅', value: fmtNum(live.emqx.shared_subscriptions) },
          { label: '投给云端服务', value: rps(live.cloud.rate_in) },
        ]
      case 'rules':
        return [
          { label: '启用的规则', value: pipe ? `${pipe.emqx.rules.filter((r) => r.enable).length} / ${pipe.emqx.rules.length}` : '—' },
          { label: '总命中速率', value: rps(ruleRate.value) },
          { label: '遥测写 Kafka', value: rps(rule('iov_telemetry_to_kafka')?.rate) },
          { label: '动作失败（累计）', value: fmtNum((pipe?.emqx.rules ?? []).reduce((s, r) => s + r.actions_failed, 0)) },
        ]
      case 'svc':
        return [
          { label: 'MQTT 连接', value: live.cloud.connected ? '已连接' : '未连接' },
          { label: '实收速率', value: rps(live.cloud.rate_in) },
          { label: '累计实收', value: `${fmtNum(live.cloud.total_in)} 条` },
          { label: '最近 1 分钟下发指令', value: `${cmdPerMin.value} 条` },
        ]
      case 'kafka':
        return [
          ...(pipe?.kafka.topics ?? []).map((t) => ({ label: t.topic, value: `${rps(t.rate)} · 位点 ${fmtCompact(t.end_offset)}` })),
          { label: 'Flink 消费积压', value: `${fmtNum(pipe?.kafka.groups.find((g) => g.group.startsWith('flink'))?.lag)} 条` },
        ]
      case 'flink':
        return [
          { label: '作业状态', value: j?.state ?? '—' },
          { label: '检查点 完成 / 失败', value: j ? `${fmtNum(j.checkpoints.completed)} / ${fmtNum(j.checkpoints.failed)}` : '—' },
          { label: '水位线落后', value: j?.watermark && pipe ? `${Math.max(0, (pipe.ts - j.watermark) / 1000).toFixed(1)} 秒` : '—' },
          { label: '迟到丢弃', value: `${fmtNum(j?.late_records_dropped)} 条` },
          { label: '窗口结果输出', value: rps(topic('iov.telemetry.agg10s')?.rate) },
        ]
      case 'clickhouse':
        return [
          ...Object.entries(pipe?.clickhouse.tables ?? {}).map(([k, v]) => ({ label: `iov.${k}`, value: `${fmtNum(v.rows)} 行` })),
          { label: '端到端 P95', value: fmtMs(pipe?.clickhouse.latency_1m.e2e_p95) },
        ]
      case 'api':
        return [
          { label: '实时通道客户端', value: live.tick ? `${live.tick.hub.clients} 个` : '—' },
          { label: '推送积压丢弃', value: live.tick ? `${live.tick.hub.dropped} 帧` : '—' },
        ]
      case 'browser':
        return [{ label: '实时通道', value: live.connected ? '已连接' : '已断开，自动重连中' }, { label: '已缓存的速率点', value: `${live.history.length} 个` }]
      default:
        return []
    }
  }

  return { nodes, edges, metrics }
}
