// 实时数据仓库：订阅后端 /ws/live，把每秒快照和各类事件变成响应式状态。全应用只连一条 WebSocket。
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { AlertEvent, LiveEvent, PipelineStats, Tick } from '@/lib/types'

const HISTORY = 180 // 保留最近 180 个点（约 3 分钟）
const EVENT_CAP = 200

export interface RatePoint {
  ts: number
  cloudIn: number
  emqxIn: number
  emqxOut: number
  connections: number
  online: number
  buffered: number
}

export const useLive = defineStore('live', () => {
  const connected = ref(false)
  const tick = shallowRef<Tick | null>(null)
  const pipeline = shallowRef<PipelineStats | null>(null)
  const history = shallowRef<RatePoint[]>([])
  const alerts = shallowRef<AlertEvent[]>([])
  /** 除 tick / pipeline 外的全部事件，新的在前 */
  const events = shallowRef<LiveEvent[]>([])
  const listeners = new Map<string, Set<(e: any) => void>>()
  let ws: WebSocket | null = null
  let retry = 0
  let timer: number | undefined

  function on<T = any>(type: string, cb: (e: T) => void): () => void {
    if (!listeners.has(type)) listeners.set(type, new Set())
    listeners.get(type)!.add(cb)
    return () => listeners.get(type)?.delete(cb)
  }

  function handle(e: LiveEvent) {
    if (e.type === 'tick') {
      tick.value = e
      const h = history.value.slice(-HISTORY + 1)
      h.push({
        ts: e.ts, cloudIn: e.cloud.rate_in, emqxIn: e.emqx.received_rate ?? 0, emqxOut: e.emqx.sent_rate ?? 0,
        connections: e.emqx.live_connections ?? 0, online: e.fleet.states.online ?? 0, buffered: e.fleet.buffer_len,
      })
      history.value = h
    } else if (e.type === 'pipeline') {
      pipeline.value = e
    } else {
      if (e.type === 'alert') alerts.value = [e, ...alerts.value].slice(0, EVENT_CAP)
      events.value = [e, ...events.value].slice(0, EVENT_CAP)
    }
    listeners.get(e.type)?.forEach((cb) => cb(e))
  }

  function connect() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    ws = new WebSocket(`${proto}://${location.host}/ws/live`)
    ws.onopen = () => {
      connected.value = true
      retry = 0
    }
    ws.onmessage = (ev) => {
      try {
        handle(JSON.parse(ev.data))
      } catch {
        /* 忽略无法解析的帧 */
      }
    }
    ws.onclose = () => {
      connected.value = false
      // 指数退避 + 抖动重连，和车端的重连策略是同一个思路
      const delay = Math.min(15000, 500 * 2 ** retry++) * (0.5 + Math.random() / 2)
      window.clearTimeout(timer)
      timer = window.setTimeout(connect, delay)
    }
    ws.onerror = () => ws?.close()
  }

  const devices = computed(() => tick.value?.devices ?? [])
  const shadows = computed(() => tick.value?.shadows ?? [])
  const fleet = computed(() => tick.value?.fleet ?? null)
  const emqx = computed(() => tick.value?.emqx ?? {})
  const cloud = computed(() => tick.value?.cloud ?? { connected: false, rate_in: 0, total_in: 0 })
  const chaos = computed(() => tick.value?.chaos ?? { policies: {}, links: 0 })
  const shadowById = computed(() => Object.fromEntries(shadows.value.map((s) => [s.device_id, s])))
  const deviceById = computed(() => Object.fromEntries(devices.value.map((d) => [d.device_id, d])))

  return { connected, tick, pipeline, history, alerts, events, devices, shadows, fleet, emqx, cloud, chaos, shadowById, deviceById, connect, on }
})
