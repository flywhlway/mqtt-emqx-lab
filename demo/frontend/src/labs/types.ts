// 实验框架的类型定义。每个实验是一个模块：元数据 + 步骤；步骤的 run(ctx) 返回校验结果和证据。
import type { api } from '@/lib/api'
import type { LabConnectOptions, LabMqtt, PacketLog, WirePacket } from '@/lib/mqttx'
import type { DeviceSnapshot, Meta, Shadow } from '@/lib/types'
import type { useLive } from '@/stores/live'

/** 一条校验或证据。ok 为 null 表示只是展示真实数值，不参与通过与否的判定 */
export interface Check {
  label: string
  /** 真实观测到的值（来自报文或接口返回） */
  actual: string
  /** 预期，只在需要对照时填写 */
  expect?: string
  ok: boolean | null
}
export interface StepResult {
  ok: boolean
  checks: Check[]
  /** 可选的对比表 */
  table?: { head: string[]; rows: string[][] }
  /** 对真实结果的补充解释（例如实际行为与直觉不同的地方） */
  note?: string
}
export interface LabStep {
  title: string
  /** 这一步做什么 */
  what: string
  /** 为什么要这么做 / 要看什么 */
  why: string
  run(ctx: LabCtx): Promise<StepResult>
}
export interface LabDef {
  id: string
  no: number
  title: string
  goal: string
  concepts: string[]
  /** 大致耗时（秒），用于目录展示 */
  seconds: number
  /** 右侧面板：报文时序，或车辆状态时间线（车端实验没有浏览器报文） */
  view: 'packets' | 'vehicle'
  /** 附加面板 */
  extra?: 'tls'
  steps: LabStep[]
  takeaways: string[]
}

export interface ClientSpec extends Partial<Omit<LabConnectOptions, 'name'>> {
  /** 走直连还是故障注入代理；走代理时 link 是链路键（不含 ws: 前缀） */
  via?: 'direct' | 'chaos'
  link?: string
  account?: 'lab' | 'guest'
  /** Client ID 中间那一段，默认用参与者名；最终形如 lab-<实验>-<tag>-<随机后缀> */
  tag?: string
}

/** 车辆状态时间线上的一条记录 */
export interface TimelineItem {
  ts: number
  kind: 'state' | 'fault' | 'status' | 'cmd' | 'note'
  tone: 'ok' | 'warn' | 'danger' | 'info' | ''
  text: string
}
export interface VehicleSample {
  ts: number
  state: string
  buffer: number
  attempt: number
}

export interface LabCtx {
  api: typeof api
  meta: Meta
  live: ReturnType<typeof useLive>
  log: PacketLog
  /** 本次运行的随机后缀 */
  uid: string
  /** 步骤之间传递数据 */
  store: Record<string, any>
  /** 创建并登记一个客户端（不自动连接）。同名会替换旧的，时序图里共用一条生命线 */
  client(name: string, spec?: ClientSpec): LabMqtt
  get(name: string): LabMqtt
  /** lab/<实验ID>/<随机后缀>/<suffix> */
  topic(suffix: string): string
  sleep(ms: number): Promise<void>
  /** 轮询直到 fn 返回真值；超时返回 null */
  waitFor<T>(fn: () => T | Promise<T>, timeoutMs: number, intervalMs?: number): Promise<T | null>
  /** 在步骤的运行日志里追加一行 */
  say(text: string): void
  /** 取本实验共享日志里满足条件的报文 */
  packets(pred?: (p: WirePacket) => boolean): WirePacket[]
  /** 登记清理动作（重置实验时执行） */
  onCleanup(fn: () => unknown | Promise<unknown>): void
  /** 登记一个需要在重置时删除的保留消息主题 */
  trackRetained(topic: string): void
  /** 登记一个故障注入链路键（含 ws: 前缀），重置时清除策略 */
  trackChaos(key: string): void
  /** 车端实验：当前选中的车辆 ID、它的模拟器快照与云端影子 */
  vehicleId(): string
  device(): DeviceSnapshot | undefined
  shadow(): Shadow | undefined
  /** 往车辆时间线里记一条说明 */
  mark(text: string, tone?: TimelineItem['tone']): void
}
