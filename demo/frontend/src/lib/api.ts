// 后端 REST 接口的薄封装。所有路径都以 /api 开头，开发时由 Vite 代理、部署时由 Nginx 代理到后端。
import type { CommandRecord, DeviceKind, DeviceSnapshot, FleetSummary, Meta, PipelineStats, RuleInfo, Shadow, TraceRecent, TraceResult, AlertEvent, ChaosPolicy } from './types'

export class ApiError extends Error {
  constructor(public status: number, public body: unknown) {
    super(typeof body === 'object' && body && 'detail' in body ? JSON.stringify((body as { detail: unknown }).detail) : `HTTP ${status}`)
  }
}

async function req<T>(method: string, path: string, body?: unknown, params?: Record<string, unknown>): Promise<T> {
  const qs = params
    ? '?' + Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')
    : ''
  const resp = await fetch(`/api${path}${qs}`, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await resp.text()
  let data: unknown = text
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    /* 非 JSON 响应原样返回 */
  }
  if (!resp.ok) throw new ApiError(resp.status, data)
  return data as T
}
const enc = encodeURIComponent

export const api = {
  get: <T = any>(path: string, params?: Record<string, unknown>) => req<T>('GET', path, undefined, params),
  post: <T = any>(path: string, body?: unknown) => req<T>('POST', path, body ?? {}),
  put: <T = any>(path: string, body?: unknown) => req<T>('PUT', path, body ?? {}),
  patch: <T = any>(path: string, body?: unknown) => req<T>('PATCH', path, body ?? {}),
  del: <T = any>(path: string) => req<T>('DELETE', path),

  meta: () => req<Meta>('GET', '/meta'),

  // ---- 模拟器 ----
  devices: () => req<{ summary: FleetSummary; devices: DeviceSnapshot[] }>('GET', '/sim/devices'),
  addDevices: (body: { kind: DeviceKind; count: number; interval_s?: number; qos?: 0 | 1; keepalive?: number; clean_start?: boolean; session_expiry_s?: number }) =>
    req<{ created: DeviceSnapshot[] }>('POST', '/sim/devices', body),
  removeDevice: (id: string) => req('DELETE', `/sim/devices/${enc(id)}`),
  patchDevice: (id: string, body: Partial<{ interval_s: number; qos: 0 | 1; keepalive: number; clean_start: boolean; session_expiry_s: number }>) =>
    req<DeviceSnapshot>('PATCH', `/sim/devices/${enc(id)}`, body),
  startDevice: (id: string) => req<DeviceSnapshot>('POST', `/sim/devices/${enc(id)}/start`, {}),
  stopDevice: (id: string) => req<DeviceSnapshot>('POST', `/sim/devices/${enc(id)}/stop`, {}),
  startAll: () => req<FleetSummary>('POST', '/sim/start-all', {}),
  stopAll: () => req<FleetSummary>('POST', '/sim/stop-all', {}),
  /** fault: overheat | overspeed | low_soc | dtc | cut | tunnel | weak | ack_loss */
  injectFault: (id: string, body: { fault: string; duration_s?: number; delay_ms?: number; dtc?: string }) =>
    req<{ device: DeviceSnapshot; [k: string]: any }>('POST', `/sim/devices/${enc(id)}/faults`, body),
  clearFaults: (id: string) => req<DeviceSnapshot>('DELETE', `/sim/devices/${enc(id)}/faults`),

  // ---- 故障注入代理（浏览器实验的链路键形如 ws:xxx）----
  chaos: () => req<{ links: any[]; policies: Record<string, ChaosPolicy>; history: any[] }>('GET', '/chaos'),
  chaosSet: (key: string, body: { delay_ms?: number; drop_c2s?: boolean; drop_s2c?: boolean; duration_s?: number }) =>
    req<ChaosPolicy>('PUT', `/chaos/policy/${key}`, body),
  chaosClear: (key: string) => req('DELETE', `/chaos/policy/${key}`),
  chaosCut: (key: string) => req<{ links_cut: number }>('POST', `/chaos/cut/${key}`, {}),

  // ---- 指令 ----
  sendCommand: (body: { device_id: string; type: string; params?: Record<string, unknown>; expiry_s?: number }) =>
    req<CommandRecord>('POST', '/commands', body),
  commands: (device_id?: string, limit = 50) => req<CommandRecord[]>('GET', '/commands', undefined, { device_id, limit }),

  // ---- 云端视图 ----
  shadows: () => req<Shadow[]>('GET', '/cloud/shadows'),
  canFrames: (id: string) => req<{ ts: number; topic: string; bytes: number; frames: Array<{ id: string; t: number; d: string; signals: Record<string, number> }> }>('GET', `/cloud/devices/${enc(id)}/can`),
  events: (type?: string, limit = 100) => req<any[]>('GET', '/events/recent', undefined, { type, limit }),

  // ---- EMQX ----
  emqxOverview: () => req<any>('GET', '/emqx/overview'),
  emqxClients: (params?: { like?: string; conn_state?: string; limit?: number }) => req<{ data: any[]; meta: any }>('GET', '/emqx/clients', undefined, params),
  emqxClient: (id: string) => req<{ client: any; subscriptions: any[] }>('GET', `/emqx/clients/${enc(id)}`),
  emqxKick: (id: string) => req('DELETE', `/emqx/clients/${enc(id)}`),
  emqxSubscriptions: (params?: { clientid?: string; match_topic?: string; limit?: number }) => req<{ data: any[]; meta: any }>('GET', '/emqx/subscriptions', undefined, params),
  emqxTopics: () => req<{ data: Array<{ topic: string; node: string }>; meta: any }>('GET', '/emqx/topics'),
  emqxRetained: () => req<{ data: any[]; meta: any }>('GET', '/emqx/retained'),
  emqxRetainedDetail: (topic: string) => req<any>('GET', `/emqx/retained/${topic}`),
  emqxRetainedDelete: (topic: string) => req('DELETE', `/emqx/retained/${topic}`),
  emqxPublish: (body: { topic: string; payload: string; qos?: 0 | 1 | 2; retain?: boolean }) => req('POST', '/emqx/publish', body),
  rules: () => req<RuleInfo[]>('GET', '/emqx/rules'),
  createRule: (body: { name: string; sql: string; description?: string; republish_topic: string; republish_qos?: 0 | 1 | 2; republish_retain?: boolean; payload_template?: string }) =>
    req<any>('POST', '/emqx/rules', body),
  enableRule: (id: string, enable: boolean) => req('PUT', `/emqx/rules/${enc(id)}/enable`, { enable }),
  resetRuleMetrics: (id: string) => req('POST', `/emqx/rules/${enc(id)}/reset-metrics`, {}),
  deleteRule: (id: string) => req('DELETE', `/emqx/rules/${enc(id)}`),
  ruleTest: (body: { sql: string; topic?: string; payload?: string; qos?: 0 | 1 | 2; clientid?: string; username?: string }) =>
    req<{ matched: boolean; output: any; reason?: string; error?: any }>('POST', '/emqx/rule-test', body),
  integrations: () => req<{ connectors: any[]; actions: any[] }>('GET', '/emqx/integrations'),
  /** 只读透传任意 EMQX GET 接口，如 emqxRaw('alarms') */
  emqxRaw: (path: string, params?: Record<string, unknown>) => req<any>('GET', `/emqx/raw/${path}`, undefined, params),

  // ---- 数据管道 ----
  pipelineStats: () => req<PipelineStats>('GET', '/pipeline/stats'),
  telemetryHistory: (device_id: string, minutes = 10, limit = 1200) =>
    req<Array<{ ts: number; seq: number; replay: number; speed: number; soc: number; battery_temp: number; motor_rpm: number; lat: number; lon: number; qos: number; e2e_ms: number }>>('GET', '/pipeline/telemetry', undefined, { device_id, minutes, limit }),
  aggHistory: (device_id?: string, minutes = 10) =>
    req<Array<{ device_id: string; window_start: number; window_end: number; msg_count: number; avg_speed: number; max_speed: number; max_battery_temp: number; min_soc: number }>>('GET', '/pipeline/agg', undefined, { device_id, minutes }),
  aggLatest: () => req<any[]>('GET', '/pipeline/agg/latest'),
  alerts: (params?: { limit?: number; source?: string; live?: boolean }) => req<AlertEvent[]>('GET', '/pipeline/alerts', undefined, params),
  alertsSummary: (minutes = 30) => req<Array<{ source: string; rule: string; severity: string; n: number; devices: number; last_ts: number }>>('GET', '/pipeline/alerts/summary', undefined, { minutes }),
  dtcEvents: (limit = 50) => req<Array<{ device_id: string; ts: number; dtc: string; ecu: string; status: string; description: string; freeze_frame: string }>>('GET', '/pipeline/dtc', undefined, { limit }),
  connEvents: (params?: { limit?: number; clientid?: string }) =>
    req<Array<{ event: string; clientid: string; username: string; peername: string; proto_ver: number; keepalive: number; clean_start: number; reason: string; ts: number }>>('GET', '/pipeline/conn-events', undefined, params),
  quality: (minutes = 30) =>
    req<Array<{ device_id: string; boot: string; rows_raw: number; rows_unique: number; duplicates: number; replay_rows: number; min_seq: number; max_seq: number; missing: number; max_lag_ms: number; late_over_5s: number }>>('GET', '/pipeline/quality', undefined, { minutes }),
  traceRecent: (params?: { device_id?: string; limit?: number; replay?: boolean }) => req<TraceRecent[]>('GET', '/trace/recent', undefined, params),
  trace: (id: string) => req<TraceResult>('GET', `/trace/${enc(id)}`),

  // ---- 安全 ----
  securityEvents: (limit = 50) => req<any[]>('GET', '/security/events', undefined, { limit }),
  /** mode: one_way | mutual | untrusted_ca | rogue_client_cert */
  tlsCheck: (mode: string) => req<any>('POST', '/security/tls-check', { mode }),
}
