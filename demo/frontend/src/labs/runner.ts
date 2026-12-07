/**
 * 实验运行器：一个实验一份运行状态（模块级缓存，切走页面再回来进度还在）。
 * 负责：创建并登记客户端、共用一份 PacketLog、按顺序执行步骤、记录结果、重置时清理现场。
 */
import { reactive, ref, shallowRef, type Ref } from 'vue'
import { api } from '@/lib/api'
import { FAULT_LABEL, STATE_LABEL } from '@/lib/format'
import { LabMqtt, PacketLog, type WirePacket } from '@/lib/mqttx'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'
import { errText } from './helpers'
import type { ClientSpec, LabCtx, LabDef, StepResult, TimelineItem, VehicleSample } from './types'

export type StepStatus = 'idle' | 'running' | 'pass' | 'fail' | 'error'
export interface StepState {
  status: StepStatus
  result: StepResult | null
  error: string
  logs: string[]
  ms: number
}

const rid = () => Math.random().toString(16).slice(2, 8)
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

export class LabRun {
  log = new PacketLog(1200)
  steps: StepState[]
  running = ref(false)
  /** 正在批量执行（全部顺序执行） */
  batch = ref(false)
  /** 节流后的报文快照，给时序图用 */
  packets = shallowRef<WirePacket[]>([])
  participants: Ref<string[]> = ref([])
  selected = shallowRef<WirePacket | null>(null)
  /** 车端实验：选中的车辆、时间线、每秒采样 */
  vehicle = ref('')
  timeline = shallowRef<TimelineItem[]>([])
  samples = shallowRef<VehicleSample[]>([])
  private uid = rid()
  private store: Record<string, any> = {}
  private clients = new Map<string, LabMqtt>()
  private allClients: LabMqtt[] = []
  private cleanups: Array<() => unknown | Promise<unknown>> = []
  private retained = new Set<string>()
  private chaosKeys = new Set<string>()
  private watchOff: Array<() => void> = []
  private pktTimer = 0

  constructor(public def: LabDef) {
    this.steps = reactive(def.steps.map(() => ({ status: 'idle' as StepStatus, result: null, error: '', logs: [], ms: 0 })))
  }

  /** 下一个该执行的步骤下标；全部做完返回 -1 */
  get cursor(): number {
    return this.steps.findIndex((s) => s.status === 'idle' || s.status === 'error' || s.status === 'running')
  }
  get done(): boolean {
    return this.cursor === -1
  }
  get started(): boolean {
    return this.steps.some((s) => s.status !== 'idle')
  }

  private refreshPackets = () => {
    if (this.pktTimer) return
    this.pktTimer = window.setTimeout(() => {
      this.pktTimer = 0
      this.packets.value = this.log.entries.value.slice()
    }, 120)
  }

  private ctx(stepIndex: number): LabCtx {
    const app = useApp()
    const live = useLive()
    const meta = app.meta!
    const def = this.def
    const st = this.steps[stepIndex]
    return {
      api, meta, live, log: this.log, uid: this.uid, store: this.store,
      client: (name: string, spec: ClientSpec = {}) => {
        const { via = 'direct', link, account = 'lab', tag, ...rest } = spec
        const cred = meta.credentials[account]
        const url = via === 'chaos' ? `${meta.urls.chaos_ws}?link=${encodeURIComponent(link ?? `lab-${def.id}`)}` : meta.urls.mqtt_ws
        const c = new LabMqtt({
          name, url, clientId: `lab-${def.id}-${tag ?? name}-${this.uid}`, username: cred.username, password: cred.password,
          protocolVersion: 5, clean: true, keepalive: 60, reconnectPeriod: 0, ...rest,
        }, this.log, 200)
        c.onPacket(this.refreshPackets)
        this.clients.set(name, c)
        this.allClients.push(c)
        if (!this.participants.value.includes(name)) this.participants.value = [...this.participants.value, name]
        return c
      },
      get: (name: string) => {
        const c = this.clients.get(name)
        if (!c) throw new Error(`客户端 ${name} 还没创建，请先执行前面的步骤`)
        return c
      },
      topic: (suffix: string) => `lab/${def.id}/${this.uid}/${suffix}`,
      sleep,
      waitFor: async <T>(fn: () => T | Promise<T>, timeoutMs: number, intervalMs = 100) => {
        const t0 = Date.now()
        for (;;) {
          const v = await fn()
          if (v) return v
          if (Date.now() - t0 >= timeoutMs) return null
          await sleep(intervalMs)
        }
      },
      say: (text: string) => st.logs.push(text),
      packets: (pred) => (pred ? this.log.entries.value.filter(pred) : this.log.entries.value.slice()),
      onCleanup: (fn) => this.cleanups.push(fn),
      trackRetained: (t) => this.retained.add(t),
      trackChaos: (k) => this.chaosKeys.add(k),
      vehicleId: () => this.vehicle.value,
      device: () => live.deviceById[this.vehicle.value],
      shadow: () => live.shadowById[this.vehicle.value],
      mark: (text, tone = 'info') => this.pushTimeline({ ts: Date.now(), kind: 'note', tone, text }),
    }
  }

  private pushTimeline(item: TimelineItem) {
    this.timeline.value = [...this.timeline.value, item].slice(-200)
  }

  /** 车端实验：开始记录选中车辆的实时事件和每秒采样（数据来自后端 /ws/live） */
  watchVehicle() {
    if (this.watchOff.length) return
    const live = useLive()
    const mine = (e: { device_id?: string }) => e.device_id === this.vehicle.value
    this.watchOff.push(
      live.on('sim', (e: any) => {
        if (!mine(e)) return
        if (e.event === 'fault') this.pushTimeline({ ts: e.ts, kind: 'fault', tone: 'warn', text: `注入故障：${FAULT_LABEL[e.fault] ?? e.fault}${e.duration_s ? `，持续 ${e.duration_s} 秒` : ''}` })
        else {
          const label = STATE_LABEL[e.state] ?? e.state
          const extra = e.state === 'backoff' ? `第 ${e.attempt} 次重试，${e.retry_in_s} 秒后再连${e.error ? `（${e.error}）` : ''}`
            : e.state === 'connecting' ? `第 ${e.attempt} 次尝试连接`
            : e.state === 'online' ? `Session Present=${e.session_present ? 1 : 0}` : ''
          this.pushTimeline({ ts: e.ts, kind: 'state', tone: e.state === 'online' ? 'ok' : e.state === 'backoff' ? 'warn' : 'info', text: `车端状态 → ${label}${extra ? '：' + extra : ''}` })
        }
      }),
      live.on('status', (e: any) => {
        if (mine(e)) this.pushTimeline({ ts: e.ts, kind: 'status', tone: e.online ? 'ok' : 'danger', text: `云端收到状态消息：${e.online ? '在线' : '离线'}（${e.reason}）` })
      }),
      live.on('cmd', (e: any) => {
        if (!mine(e)) return
        const STAGE: Record<string, string> = { sent: '云端已发出', received: '车端收到', replied: '车端已应答', expired: '云端等不到应答，判定过期' }
        const refused = e.stage === 'replied' && e.reply && e.reply.result !== 'ok'
        const tail = e.stage === 'sent' ? `（过期 ${e.expiry_s} 秒）`
          : refused ? `：${e.reply.result}，${e.reply.detail}`
          : e.stage === 'replied' && e.latency_ms != null ? `，耗时 ${e.latency_ms} ms` : ''
        this.pushTimeline({
          ts: e.ts, kind: 'cmd', tone: e.stage === 'expired' ? 'danger' : refused ? 'warn' : e.stage === 'replied' ? 'ok' : 'info',
          text: `指令 ${e.cmd_type ?? ''} #${String(e.cmd_id).slice(0, 6)}：${STAGE[e.stage] ?? e.stage}${tail}`,
        })
      }),
      live.on('tick', () => {
        const d = live.deviceById[this.vehicle.value]
        if (d) this.samples.value = [...this.samples.value, { ts: Date.now(), state: d.state, buffer: d.buffer_len, attempt: d.attempt }].slice(-120)
      }),
    )
  }

  async runStep(i: number): Promise<boolean> {
    if (this.running.value || i !== this.cursor) return false
    const app = useApp()
    const st = this.steps[i]
    this.running.value = true
    st.status = 'running'
    st.error = ''
    st.logs = []
    st.result = null
    const t0 = performance.now()
    try {
      await app.loadMeta()
      if (this.def.view === 'vehicle') this.watchVehicle()
      const r = await this.def.steps[i].run(this.ctx(i))
      st.result = r
      st.status = r.ok ? 'pass' : 'fail'
    } catch (e) {
      st.status = 'error'
      st.error = errText(e)
    } finally {
      st.ms = performance.now() - t0
      this.running.value = false
      this.packets.value = this.log.entries.value.slice()
    }
    return st.status === 'pass' || st.status === 'fail'
  }

  /** 从当前步骤开始顺序执行到最后；某一步抛异常就停下 */
  async runAll() {
    if (this.running.value) return
    this.batch.value = true
    try {
      while (this.cursor !== -1) {
        const ok = await this.runStep(this.cursor)
        if (!ok) break
      }
    } finally {
      this.batch.value = false
    }
  }

  /** 重置：断开并清理本实验创建的客户端、保留消息、代理策略 */
  async reset() {
    if (this.running.value) return
    this.running.value = true
    try {
      for (const fn of this.cleanups.splice(0)) await Promise.resolve().then(fn).catch(() => undefined)
      for (const c of this.allClients) c.destroy()
      this.allClients = []
      this.clients.clear()
      await Promise.all([...this.chaosKeys].map((k) => api.chaosClear(k).catch(() => undefined)))
      await Promise.all([...this.retained].map((t) => api.emqxRetainedDelete(t).catch(() => undefined)))
      this.chaosKeys.clear()
      this.retained.clear()
      this.watchOff.splice(0).forEach((off) => off())
      this.log.clear()
      this.packets.value = []
      this.participants.value = []
      this.selected.value = null
      this.timeline.value = []
      this.samples.value = []
      this.store = {}
      this.uid = rid()
      for (const s of this.steps) Object.assign(s, { status: 'idle', result: null, error: '', logs: [], ms: 0 })
    } finally {
      this.running.value = false
    }
  }
}

const runs = new Map<string, LabRun>()
export function getRun(def: LabDef): LabRun {
  let r = runs.get(def.id)
  if (!r) {
    r = new LabRun(def)
    runs.set(def.id, r)
  }
  return r
}
/** 目录页用：某个实验的进度（没跑过返回 null） */
export function peekRun(id: string): LabRun | null {
  return runs.get(id) ?? null
}
