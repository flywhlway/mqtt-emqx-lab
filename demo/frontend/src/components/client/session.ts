/**
 * 客户端工作台的会话状态：模块级单例，页面被 KeepAlive 缓存或重新进入时连接都还在。
 * 这里不造任何数据——订阅结果来自 SUBACK，发布结果来自 PUBACK / PUBREC，消息来自真实收到的 PUBLISH。
 */
import { computed, reactive, ref, shallowRef, triggerRef } from 'vue'
import { api } from '@/lib/api'
import { REASON_CODES } from '@/lib/mqtt-codec'
import { LabMqtt, PacketLog, randomClientId, type ReceivedMessage, type WirePacket } from '@/lib/mqttx'
import { useApp } from '@/stores/app'

export type Qos = 0 | 1 | 2
export interface SubEntry {
  filter: string
  qos: Qos
  nl: boolean
  rap: boolean
  rh: 0 | 1 | 2
  state: 'pending' | 'ok' | 'rejected'
  /** EMQX 在 SUBACK 里授予的 QoS */
  granted?: number
  reasonCode?: number
  reason?: string
  /** 这条订阅是从服务端保留的会话里恢复出来的 */
  restored?: boolean
}
export interface PubResult {
  id: number
  ts: number
  topic: string
  qos: Qos
  retain: boolean
  state: 'pending' | 'ok' | 'rejected'
  ms?: number
  bytes?: number
  reasonCode?: number
  reason?: string
}
export interface PublishInput {
  topic: string
  payload: string
  qos: Qos
  retain: boolean
  expiry?: number
  responseTopic?: string
  correlation?: string
  contentType?: string
  userProps?: Array<{ k: string; v: string }>
}

export const PARTICIPANT = '客户端'
const MSG_CAP = 2000

export const form = reactive({
  link: 'direct' as 'direct' | 'chaos',
  linkKey: 'workbench',
  clientId: randomClientId('web'),
  account: 'lab' as 'lab' | 'guest' | 'custom',
  username: '',
  password: '',
  version: 5 as 4 | 5,
  clean: true,
  keepalive: 60,
  sessionExpiry: 0,
  reconnect: 0,
  willOn: false,
  willTopic: 'lab/client/will',
  willPayload: '{"online":false,"reason":"lost"}',
  willQos: 1 as Qos,
  willRetain: false,
  willDelay: 0,
})

export const log = new PacketLog(2000)
export const client = shallowRef<LabMqtt | null>(null)
export const connectError = ref('')
export const busy = ref(false)
export const subs = ref<SubEntry[]>([])
export const pubResults = ref<PubResult[]>([])
/** 收到的消息（节流刷新，避免全量上行时每条消息都触发一次渲染） */
export const messages = shallowRef<ReceivedMessage[]>([])
/** 报文日志的节流快照，传给时序图和表格 */
export const packets = shallowRef<WirePacket[]>([])
export const selectedPacket = shallowRef<WirePacket | null>(null)

export const state = computed(() => client.value?.state.value ?? 'idle')
export const connected = computed(() => state.value === 'connected')
/** 连接参数是否锁定（连接中 / 已连接 / 自动重连中） */
export const locked = computed(() => ['connecting', 'connected', 'reconnecting'].includes(state.value))
export const chaosKey = computed(() => `ws:${form.linkKey.trim() || 'workbench'}`)

/** 消息先进这个普通数组，再按节拍整体换给 messages（换引用才能让下游的 computed 重新计算） */
let msgBuf: ReceivedMessage[] = []
let msgTimer = 0
let pktTimer = 0
let pubSeq = 0
function flushMessagesSoon() {
  if (msgTimer) return
  msgTimer = window.setTimeout(() => {
    msgTimer = 0
    messages.value = msgBuf.slice()
  }, 200)
}
function flushPacketsSoon() {
  if (pktTimer) return
  pktTimer = window.setTimeout(() => {
    pktTimer = 0
    packets.value = log.entries.value.slice()
  }, 150)
}

export function buildUrl(urls: { mqtt_ws: string; chaos_ws: string }): string {
  return form.link === 'direct' ? urls.mqtt_ws : `${urls.chaos_ws}?link=${encodeURIComponent(form.linkKey.trim() || 'workbench')}`
}

/** 把连接失败翻译成「原因 + 怎么改」 */
function explainConnectError(e: unknown, c: LabMqtt): string {
  const rc = c.connack.value?.reasonCode
  const v5 = c.version === 5
  if (rc !== undefined && rc !== 0) {
    const code = v5 ? `0x${rc.toString(16).toUpperCase()}` : String(rc)
    const text = c.connack.value?.reasonText ?? '被拒绝'
    const badAuth = v5 ? rc === 0x86 : rc === 4
    const denied = v5 ? rc === 0x87 : rc === 5
    const fix = badAuth ? '请检查账号预设，或在「自定义」里重新填写用户名和密码。'
      : denied ? '这个账号没有连接权限，换一个账号再试。'
      : rc === 0x85 || (!v5 && rc === 2) ? 'Client ID 不被接受，换一个只含字母、数字和连字符的 ID。'
      : '请对照右侧 CONNACK 报文的原因码排查。'
    return `EMQX 拒绝了连接：CONNACK ${v5 ? '原因码' : '返回码'} ${code}（${text}）。${fix}`
  }
  const msg = e instanceof Error ? e.message : String(e)
  if (/timeout|connack/i.test(msg)) {
    return form.link === 'chaos'
      ? '等不到 CONNACK，连接超时。该链路键上可能还开着黑洞或时延策略，先点下面的「清除策略」再连。'
      : '等不到 CONNACK，连接超时。请确认 EMQX 的 WebSocket 监听（28102 端口）可以访问。'
  }
  return `连接失败：${msg}。请确认 EMQX 和故障注入代理都在运行。`
}

/** CONNACK 成功后同步订阅列表：会话恢复时以 EMQX 里的订阅为准，否则之前的订阅已随旧会话失效 */
async function syncSubsAfterConnack(c: LabMqtt, sessionPresent: boolean) {
  if (!sessionPresent) {
    if (subs.value.some((s) => s.state === 'ok')) useApp().toast('服务端没有恢复旧会话，之前的订阅已失效，需要重新订阅', 'warn')
    subs.value = []
    return
  }
  try {
    const info = await api.emqxClient(c.opts.clientId)
    subs.value = (info.subscriptions ?? []).map((s: any) => ({
      filter: s.topic, qos: s.qos, nl: !!s.nl, rap: !!s.rap, rh: s.rh ?? 0, state: 'ok' as const, granted: s.qos, restored: true,
    }))
  } catch {
    /* 查不到就保留现有列表 */
  }
}

export async function connect() {
  const app = useApp()
  connectError.value = ''
  if (!form.clientId.trim()) {
    connectError.value = 'Client ID 不能为空。点右侧的骰子按钮可以随机生成一个。'
    return
  }
  if (form.willOn && !form.willTopic.trim()) {
    connectError.value = '已勾选遗嘱但没有填遗嘱主题。填一个主题，或取消勾选遗嘱。'
    return
  }
  busy.value = true
  try {
    const meta = await app.loadMeta()
    const cred = form.account === 'custom' ? { username: form.username, password: form.password } : meta.credentials[form.account]
    client.value?.destroy()
    const c = new LabMqtt({
      name: PARTICIPANT,
      url: buildUrl(meta.urls),
      clientId: form.clientId.trim(),
      username: cred.username || undefined,
      password: cred.password || undefined,
      protocolVersion: form.version,
      clean: form.clean,
      keepalive: Math.max(0, Math.floor(form.keepalive) || 0),
      sessionExpiry: form.version === 5 ? Math.max(0, Math.floor(form.sessionExpiry) || 0) : undefined,
      reconnectPeriod: form.reconnect,
      will: form.willOn
        ? { topic: form.willTopic.trim(), payload: form.willPayload, qos: form.willQos, retain: form.willRetain, delay: form.version === 5 ? form.willDelay : undefined }
        : undefined,
    }, log, 1)
    c.onPacket((p) => {
      flushPacketsSoon()
      if (p.type === 'CONNACK' && p.dir === 'in' && p.reasonCode === 0) void syncSubsAfterConnack(c, !!p.sessionPresent)
    })
    c.onMessage((m) => {
      msgBuf.push(m)
      if (msgBuf.length > MSG_CAP) msgBuf.splice(0, msgBuf.length - MSG_CAP)
      flushMessagesSoon()
    })
    client.value = c
    try {
      await c.connect()
    } catch (e) {
      connectError.value = explainConnectError(e, c)
    }
  } catch (e) {
    connectError.value = `读取连接地址失败：${e instanceof Error ? e.message : String(e)}。请确认后端在运行后重试。`
  } finally {
    busy.value = false
  }
}

/** 正常断开：发送 DISCONNECT */
export async function disconnect() {
  const c = client.value
  if (!c) return
  busy.value = true
  try {
    await c.disconnect()
  } catch (e) {
    useApp().toast(`断开时出错：${e instanceof Error ? e.message : String(e)}`, 'danger')
  } finally {
    busy.value = false
  }
}

/** 强制断开：直接关底层连接，不发 DISCONNECT，Broker 会按异常掉线处理（发布遗嘱） */
export function destroy() {
  const c = client.value
  if (!c) return
  c.destroy()
  // destroy 之后 LabMqtt 把 client 置空，状态停在 closed；触发一次让界面刷新
  triggerRef(client)
}

export async function subscribe(input: Pick<SubEntry, 'filter' | 'qos' | 'nl' | 'rap' | 'rh'>) {
  const c = client.value
  if (!c || !connected.value) return
  const v5 = c.version === 5
  const entry: SubEntry = { ...input, state: 'pending' }
  subs.value = [...subs.value.filter((s) => s.filter !== input.filter), entry]
  const patch = (p: Partial<SubEntry>) => {
    subs.value = subs.value.map((s) => (s.filter === input.filter ? { ...s, ...p } : s))
  }
  try {
    const granted = await c.subscribe(input.filter, v5 ? { qos: input.qos, nl: input.nl, rap: input.rap, rh: input.rh } : { qos: input.qos })
    const g = granted[0]?.qos ?? input.qos
    if (g >= 0x80) patch({ state: 'rejected', reasonCode: g, reason: REASON_CODES[g] ?? '订阅失败' })
    else patch({ state: 'ok', granted: g })
  } catch (e) {
    const rc = (e as { packet?: { granted?: number[] } }).packet?.granted?.[0]
    patch({ state: 'rejected', reasonCode: rc, reason: rc !== undefined ? (REASON_CODES[rc] ?? '订阅失败') : e instanceof Error ? e.message : String(e) })
  }
}

export async function unsubscribe(filter: string) {
  const c = client.value
  const entry = subs.value.find((s) => s.filter === filter)
  if (!entry) return
  if (entry.state === 'ok' && c && connected.value) {
    try {
      await c.unsubscribe(filter)
    } catch (e) {
      useApp().toast(`退订失败：${e instanceof Error ? e.message : String(e)}`, 'danger')
      return
    }
  }
  subs.value = subs.value.filter((s) => s.filter !== filter)
}

export function publish(input: PublishInput) {
  const c = client.value
  if (!c || !connected.value) return
  const v5 = c.version === 5
  const res: PubResult = { id: ++pubSeq, ts: Date.now(), topic: input.topic, qos: input.qos, retain: input.retain, state: 'pending' }
  pubResults.value = [res, ...pubResults.value].slice(0, 6)
  const patch = (p: Partial<PubResult>) => {
    pubResults.value = pubResults.value.map((r) => (r.id === res.id ? { ...r, ...p } : r))
  }
  const properties: Record<string, unknown> = {}
  if (v5) {
    if (input.expiry && input.expiry > 0) properties.messageExpiryInterval = Math.floor(input.expiry)
    if (input.responseTopic?.trim()) properties.responseTopic = input.responseTopic.trim()
    if (input.correlation) properties.correlationData = new TextEncoder().encode(input.correlation)
    if (input.contentType?.trim()) properties.contentType = input.contentType.trim()
    const ups = (input.userProps ?? []).filter((u) => u.k.trim())
    if (ups.length) properties.userProperties = Object.fromEntries(ups.map((u) => [u.k.trim(), u.v]))
  }
  // 从真实报文里找这次发布对应的 PUBLISH 和它的确认，取报文标识符、字节数和原因码
  let pid: number | undefined
  let sent = false
  let ackRc: number | undefined
  const off = c.onPacket((p) => {
    if (!sent && p.dir === 'out' && p.type === 'PUBLISH' && p.topic === input.topic) {
      sent = true
      pid = p.packetId
      patch({ bytes: p.bytes.length })
    } else if (sent && p.dir === 'in' && p.packetId === pid && (p.type === 'PUBACK' || p.type === 'PUBREC')) {
      ackRc = p.reasonCode
    }
  })
  const t0 = performance.now()
  c.publish(input.topic, input.payload, { qos: input.qos, retain: input.retain, ...(v5 && Object.keys(properties).length ? { properties } : {}) })
    .then(() => patch({ state: 'ok', ms: performance.now() - t0, reasonCode: ackRc, reason: ackRc ? REASON_CODES[ackRc] : undefined }))
    .catch((e: unknown) => {
      const rc = ackRc ?? (e as { code?: number }).code
      patch({ state: 'rejected', ms: performance.now() - t0, reasonCode: rc, reason: (rc !== undefined && REASON_CODES[rc]) || (e instanceof Error ? e.message : String(e)) })
    })
    .finally(off)
}

export function clearMessages() {
  msgBuf = []
  messages.value = []
}
export function clearPackets() {
  log.clear()
  packets.value = []
  selectedPacket.value = null
}
export function newClientId() {
  form.clientId = randomClientId('web')
}
