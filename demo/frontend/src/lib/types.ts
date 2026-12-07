// 后端接口的数据结构（与 demo/backend/app 保持一致）

export type DeviceKind = 'veh' | 'pile' | 'sensor'
export type DeviceState = 'stopped' | 'connecting' | 'online' | 'backoff'

export interface DeviceConfig {
  interval_s: number
  qos: 0 | 1
  keepalive: number
  clean_start: boolean
  session_expiry_s: number
  will_delay_s: number
}

export interface DeviceCounters {
  produced: number
  sent: number
  acked: number
  ack_timeouts: number
  buffered: number
  replayed: number
  dropped: number
  connects: number
  connect_failures: number
  commands: number
}

/** 设备侧（模拟器内部）状态 */
export interface DeviceSnapshot {
  device_id: string
  kind: DeviceKind
  tenant: string
  name: string
  state: DeviceState
  session_present: boolean | null
  last_error: string
  retry_in_s: number
  attempt: number
  connected_at: number
  buffer_len: number
  config: DeviceConfig
  counters: DeviceCounters
  /** 生效中的故障 → 剩余秒数 */
  faults: Record<string, number>
  /** 最近一次采样（车辆：speed/soc/battery_temp/motor_rpm/lat/lon/odometer/power/route/fw…） */
  sample: Record<string, any>
}

/** 云端通过 MQTT 实际收到的设备状态 */
export interface Shadow {
  device_id: string
  kind: DeviceKind
  tenant: string
  online: boolean | null
  status_reason: string
  status_ts: number
  last_seen: number
  lag_ms?: number
  telemetry: Record<string, any>
  ota: { task_id: string; version: string; stage: string; progress: number; from: string; ts: number } | null
  last_dtc: Record<string, any> | null
  recv: { unique: number; duplicates: number; missing: number; replayed: number; max_seq: number } | null
}

export interface FleetSummary {
  total: number
  states: Partial<Record<DeviceState, number>>
  kinds: Partial<Record<DeviceKind, number>>
  totals: Record<string, number>
  buffer_len: number
}

export interface ChaosPolicy {
  delay_ms: number
  drop_c2s: boolean
  drop_s2c: boolean
  remaining_s: number | null
}

export interface EmqxBrief {
  connections?: number
  live_connections?: number
  received_rate?: number
  sent_rate?: number
  dropped_rate?: number
  topics?: number
  subscriptions?: number
  retained?: number
  sessions?: number
  shared_subscriptions?: number
  error?: string
}

export interface Tick {
  type: 'tick'
  ts: number
  fleet: FleetSummary
  devices: DeviceSnapshot[]
  shadows: Shadow[]
  cloud: { connected: boolean; rate_in: number; total_in: number }
  emqx: EmqxBrief
  chaos: { policies: Record<string, ChaosPolicy>; links: number }
  hub: { clients: number; dropped: number }
}

export interface AlertEvent {
  type?: 'alert'
  alert_id: string
  source: 'emqx-rule' | 'flink' | string
  rule: string
  severity: 'critical' | 'warning' | string
  tenant?: string
  device_id: string
  alert_ts: number
  message: string
  value: number
  threshold: number
  ts?: number
}

export interface CommandRecord {
  cmd_id: string
  device_id: string
  kind: DeviceKind
  cmd_type: string
  params: Record<string, any>
  expiry_s: number
  state: 'sending' | 'sent' | 'ok' | 'rejected' | 'expired'
  created_ts: number
  sent_ts?: number
  replied_ts?: number
  topic: string
  response_topic: string
  reply: { result: string; detail: string; exec_ms: number; ts: number } | null
  latency_ms: number | null
}

export interface PipelineStats {
  ts: number
  emqx: { rules: Array<{ id: string; enable: boolean; matched: number; passed: number; failed: number; rate: number; actions_success: number; actions_failed: number }>; error?: string }
  kafka: {
    topics: Array<{ topic: string; end_offset: number; rate: number; partitions: Array<{ partition: number; end: number }> }>
    groups: Array<{ group: string; label: string; lag: number; partitions: number }>
    error?: string
  }
  flink: {
    jobs: Array<{
      jid: string; name: string; state: string; uptime_s: number
      vertices: Array<{ name: string; status: string; records_in: number; records_out: number }>
      checkpoints: { completed?: number; failed?: number; latest_ms?: number }
      late_records_dropped: number
      watermark: number | null
    }>
    error?: string
  }
  clickhouse: {
    tables: Record<string, { rows: number; last_ingest_ts: number }>
    latency_1m: { n?: number; dev_to_broker?: number; broker_to_kafka?: number; kafka_to_ch?: number; e2e_p95?: number }
    error?: string
  }
  alerts: { total: number; suppressed: number; suppress_window_s: number }
}

export interface TraceHop {
  stage: 'device' | 'publish' | 'emqx' | 'puback' | 'subscriber' | 'kafka' | 'clickhouse' | 'flink'
  label: string
  ts: number
  offset_ms: number
  delta_ms: number
  detail: Record<string, any>
}
export interface TraceResult {
  trace_id: string
  found: boolean
  in_clickhouse: boolean
  in_flink_window: boolean
  hops: TraceHop[]
  total_ms: number
}
export interface TraceRecent {
  trace_id: string
  device_id: string
  topic: string
  qos: number
  device_ts: number
  publish_ts: number
  ack_ts: number | null
  replay: number
  bytes: number
}

export interface Meta {
  tenant: string
  urls: { mqtt_ws: string; chaos_ws: string; mqtt_tcp: string; mqtt_tls: string; chaos_tcp: string; emqx_dashboard: string; flink_ui: string }
  credentials: Record<'lab' | 'guest', { username: string; password: string; note: string }>
  topic_catalog: Array<{ pattern: string; dir: 'up' | 'down' | 'cloud'; qos: string; retain: boolean; desc: string }>
  dbc: Array<{ id: number; name: string; signals: Array<{ name: string; start_byte: number; length: number; factor: number; offset: number; unit: string }> }>
  dtc_catalog: Array<{ dtc: string; ecu: string; description: string }>
  /** 模拟行驶环线：名称 → [纬度, 经度] 列表（闭合环线，示意坐标） */
  routes: Record<string, Array<[number, number]>>
  command_types: Record<DeviceKind, Array<{ type: string; label: string }>>
  provision: Record<string, Record<string, string>>
}

export interface RuleInfo {
  id: string
  sql: string
  enable: boolean
  description: string
  actions: Array<string | { function: string; args: Record<string, any> }>
  from: string[]
  created_at?: string
  builtin: boolean
  metrics: Record<string, number>
}

export type LiveEvent =
  | Tick
  | ({ type: 'pipeline' } & PipelineStats)
  | (AlertEvent & { type: 'alert' })
  | { type: 'status'; ts: number; device_id: string; online: boolean; reason: string; kind: DeviceKind }
  | ({ type: 'cmd'; ts: number; stage: 'sent' | 'received' | 'replied' | 'expired' } & Partial<CommandRecord>)
  | { type: 'ota'; ts: number; device_id: string; task_id: string; version: string; stage: string; progress: number; from: string }
  | { type: 'dtc'; ts: number; device_id: string; dtc: string; ecu: string; description: string; status: string; freeze_frame: Record<string, number> }
  | { type: 'sim'; ts: number; device_id: string; event: 'state' | 'fault'; state?: DeviceState; fault?: string; attempt?: number; retry_in_s?: number; error?: string }
  | { type: 'security'; ts: number; event: string; clientid: string; username: string; peername?: string; topic?: string; action?: string; result?: string; reason_code?: string }
