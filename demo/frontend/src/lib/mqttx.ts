/**
 * 浏览器里的真实 MQTT 客户端（mqtt.js over WebSocket）+ 线上抓包。
 *
 * 抓包方式：自己创建 WebSocket 交给 mqtt.js 使用，在 send 和 message 事件上各搭一个「分线器」，
 * 把收发的原始字节送进 mqtt-codec 解析。所以界面上看到的每个报文、每个字节都是真实收发的。
 */
import mqtt, { type IClientOptions, type IClientPublishOptions, type IClientSubscribeOptions, type MqttClient } from 'mqtt'
import { ref, shallowRef, triggerRef, type Ref, type ShallowRef } from 'vue'
import { decodePacket, splitPackets, type DecodedPacket } from './mqtt-codec'

export interface WirePacket extends DecodedPacket {
  /** 全局递增序号 */
  seq: number
  /** out = 客户端→Broker，in = Broker→客户端 */
  dir: 'out' | 'in'
  ts: number
  /** 哪个客户端收发的（实验里会同时有多个客户端） */
  client: string
}

export interface ReceivedMessage {
  seq: number
  ts: number
  client: string
  topic: string
  payload: Uint8Array
  text: string
  qos: number
  retain: boolean
  dup: boolean
  packetId?: number
  properties?: Record<string, unknown>
}

let globalSeq = 0

/** 报文日志：多个客户端可以共用一份，时序图按 seq 排列 */
export class PacketLog {
  entries: ShallowRef<WirePacket[]> = shallowRef([])
  constructor(public max = 1500) {}
  add(p: WirePacket) {
    const arr = this.entries.value
    arr.push(p)
    if (arr.length > this.max) arr.splice(0, arr.length - this.max)
    triggerRef(this.entries)
  }
  clear() {
    this.entries.value = []
  }
}

export type ConnState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed' | 'error'

export interface LabConnectOptions {
  /** 显示名，也用作时序图里的参与者名 */
  name: string
  url: string
  clientId: string
  username?: string
  password?: string
  protocolVersion?: 4 | 5
  /** Clean Start（5.0）/ Clean Session（3.1.1） */
  clean?: boolean
  keepalive?: number
  /** 会话过期间隔（秒），仅 5.0 */
  sessionExpiry?: number
  receiveMaximum?: number
  topicAliasMaximum?: number
  /** 自动重连间隔（毫秒），0 表示不自动重连 */
  reconnectPeriod?: number
  connectTimeout?: number
  will?: { topic: string; payload: string; qos?: 0 | 1 | 2; retain?: boolean; delay?: number }
  userProperties?: Record<string, string>
}

export class LabMqtt {
  client: MqttClient | null = null
  state: Ref<ConnState> = ref('idle')
  lastError = ref('')
  sessionPresent = ref<boolean | null>(null)
  connack = shallowRef<WirePacket | null>(null)
  messages: ShallowRef<ReceivedMessage[]> = shallowRef([])
  reconnects = ref(0)
  private inBuf: Uint8Array = new Uint8Array(0)
  private outBuf: Uint8Array = new Uint8Array(0)
  private listeners = new Set<(p: WirePacket) => void>()
  private msgListeners = new Set<(m: ReceivedMessage) => void>()

  constructor(public opts: LabConnectOptions, public log: PacketLog = new PacketLog(), public maxMessages = 500) {}

  get name() {
    return this.opts.name
  }
  get version(): 4 | 5 {
    return this.opts.protocolVersion ?? 5
  }

  onPacket(cb: (p: WirePacket) => void) {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
  onMessage(cb: (m: ReceivedMessage) => void) {
    this.msgListeners.add(cb)
    return () => this.msgListeners.delete(cb)
  }

  private tap(dir: 'out' | 'in', chunk: Uint8Array) {
    const prev = dir === 'out' ? this.outBuf : this.inBuf
    const joined = new Uint8Array(prev.length + chunk.length)
    joined.set(prev)
    joined.set(chunk, prev.length)
    const { packets, rest } = splitPackets(joined)
    if (dir === 'out') this.outBuf = rest
    else this.inBuf = rest
    for (const bytes of packets) {
      const decoded = decodePacket(bytes, this.version)
      const wp: WirePacket = { ...decoded, seq: ++globalSeq, dir, ts: Date.now(), client: this.opts.name }
      this.log.add(wp)
      if (wp.type === 'CONNACK') {
        this.connack.value = wp
        this.sessionPresent.value = wp.sessionPresent ?? null
      }
      if (wp.type === 'PUBLISH' && dir === 'in') {
        const m: ReceivedMessage = {
          seq: wp.seq, ts: wp.ts, client: this.opts.name, topic: wp.topic ?? '', payload: wp.payload ?? new Uint8Array(0),
          text: wp.payloadText ?? '', qos: wp.qos ?? 0, retain: !!wp.retain, dup: !!wp.dup, packetId: wp.packetId,
          properties: wp.properties,
        }
        const arr = this.messages.value
        arr.push(m)
        if (arr.length > this.maxMessages) arr.splice(0, arr.length - this.maxMessages)
        triggerRef(this.messages)
        this.msgListeners.forEach((cb) => cb(m))
      }
      this.listeners.forEach((cb) => cb(wp))
    }
  }

  /** 建立连接；收到 CONNACK 成功后 resolve，被拒绝或超时则 reject */
  connect(): Promise<WirePacket | null> {
    const o = this.opts
    const version = this.version
    this.inBuf = new Uint8Array(0)
    this.outBuf = new Uint8Array(0)
    const options: IClientOptions = {
      clientId: o.clientId,
      username: o.username,
      password: o.password,
      protocolVersion: version,
      clean: o.clean ?? true,
      keepalive: o.keepalive ?? 60,
      reconnectPeriod: o.reconnectPeriod ?? 0,
      connectTimeout: o.connectTimeout ?? 8000,
      resubscribe: false,
      createWebsocket: (url: string, protocols: string[]) => {
        this.inBuf = new Uint8Array(0)
        this.outBuf = new Uint8Array(0)
        const ws = new WebSocket(url, protocols)
        ws.binaryType = 'arraybuffer'
        const rawSend = ws.send.bind(ws)
        ws.send = (data: string | ArrayBufferLike | Blob | ArrayBufferView) => {
          if (data instanceof ArrayBuffer) this.tap('out', new Uint8Array(data.slice(0)))
          else if (ArrayBuffer.isView(data)) this.tap('out', new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice())
          rawSend(data as ArrayBufferView<ArrayBuffer>)
        }
        ws.addEventListener('message', (ev) => {
          if (ev.data instanceof ArrayBuffer) this.tap('in', new Uint8Array(ev.data.slice(0)))
        })
        return ws
      },
    }
    if (version === 5) {
      options.properties = {
        sessionExpiryInterval: o.sessionExpiry ?? 0,
        ...(o.receiveMaximum ? { receiveMaximum: o.receiveMaximum } : {}),
        ...(o.topicAliasMaximum ? { topicAliasMaximum: o.topicAliasMaximum } : {}),
        ...(o.userProperties ? { userProperties: o.userProperties } : {}),
      }
    }
    if (o.will) {
      options.will = {
        topic: o.will.topic, payload: o.will.payload as unknown as Buffer, qos: o.will.qos ?? 0, retain: o.will.retain ?? false,
        ...(version === 5 && o.will.delay ? { properties: { willDelayInterval: o.will.delay } } : {}),
      }
    }
    this.state.value = 'connecting'
    this.lastError.value = ''
    return new Promise((resolve, reject) => {
      let settled = false
      const client = mqtt.connect(o.url, options)
      this.client = client
      client.on('connect', () => {
        this.state.value = 'connected'
        if (!settled) {
          settled = true
          resolve(this.connack.value)
        }
      })
      client.on('reconnect', () => {
        this.state.value = 'reconnecting'
        this.reconnects.value++
      })
      client.on('close', () => {
        if (this.state.value === 'connected' || this.state.value === 'connecting') this.state.value = 'closed'
        if (!settled && (o.reconnectPeriod ?? 0) === 0) {
          settled = true
          reject(new Error(this.lastError.value || '连接被关闭'))
        }
      })
      client.on('error', (err) => {
        this.lastError.value = err.message
        this.state.value = 'error'
        if (!settled) {
          settled = true
          reject(err)
        }
      })
    })
  }

  subscribe(filter: string | string[], opts: IClientSubscribeOptions = { qos: 0 }) {
    if (!this.client) return Promise.reject(new Error('尚未连接'))
    return this.client.subscribeAsync(filter, opts)
  }

  unsubscribe(filter: string | string[]) {
    if (!this.client) return Promise.reject(new Error('尚未连接'))
    return this.client.unsubscribeAsync(filter)
  }

  /** QoS 1/2 会等到确认流程走完才 resolve；被 Broker 拒绝（如未授权）时 reject */
  publish(topic: string, payload: string | Uint8Array, opts: IClientPublishOptions = {}) {
    if (!this.client) return Promise.reject(new Error('尚未连接'))
    return this.client.publishAsync(topic, payload as string, opts)
  }

  /** 正常断开：发送 DISCONNECT 报文，Broker 不会发布遗嘱 */
  disconnect(): Promise<void> {
    const c = this.client
    if (!c) return Promise.resolve()
    return c.endAsync(false).then(() => {
      this.state.value = 'closed'
    })
  }

  /** 强行关闭底层连接，不发 DISCONNECT（等价于进程被杀） */
  destroy() {
    const c = this.client
    if (!c) return
    c.end(true)
    this.state.value = 'closed'
    this.client = null
  }

  get connected() {
    return this.state.value === 'connected'
  }
}

/** 生成不重复的 Client ID */
export function randomClientId(prefix = 'web'): string {
  return `${prefix}-${Math.random().toString(16).slice(2, 8)}`
}
