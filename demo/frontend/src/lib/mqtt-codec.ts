/**
 * MQTT 3.1.1 / 5.0 报文解码器：输入线上的原始字节，输出逐字段的解析结果（带字节偏移，便于十六进制高亮）。
 * 只做「读」，不参与实际通信——通信由 mqtt.js 完成，这里解析的是 WebSocket 上真实收发的字节。
 */

export const PACKET_TYPES = [
  'RESERVED', 'CONNECT', 'CONNACK', 'PUBLISH', 'PUBACK', 'PUBREC', 'PUBREL', 'PUBCOMP',
  'SUBSCRIBE', 'SUBACK', 'UNSUBSCRIBE', 'UNSUBACK', 'PINGREQ', 'PINGRESP', 'DISCONNECT', 'AUTH',
] as const
export type PacketType = (typeof PACKET_TYPES)[number]

export interface Field {
  /** 字段名（中文） */
  name: string
  /** 可读的值 */
  value: string
  /** 在报文字节中的起止偏移 [start, end) */
  start: number
  end: number
  /** 所属区段，用于着色 */
  section: 'fixed' | 'variable' | 'props' | 'payload'
  note?: string
}

export interface DecodedPacket {
  type: PacketType
  typeCode: number
  flags: number
  remainingLength: number
  bytes: Uint8Array
  fields: Field[]
  /** 列表里展示的一行摘要 */
  summary: string
  packetId?: number
  qos?: number
  dup?: boolean
  retain?: boolean
  topic?: string
  payload?: Uint8Array
  payloadText?: string
  reasonCode?: number
  reasonText?: string
  sessionPresent?: boolean
  properties?: Record<string, unknown>
  error?: string
}

/** MQTT 5.0 原因码（节选自规范 2.4 节，按出现的报文归并） */
export const REASON_CODES: Record<number, string> = {
  0x00: '成功',
  0x01: '授予 QoS 1',
  0x02: '授予 QoS 2',
  0x04: '带遗嘱断开',
  0x10: '无匹配订阅者',
  0x11: '订阅不存在',
  0x18: '继续认证',
  0x19: '重新认证',
  0x80: '未指明的错误',
  0x81: '报文格式错误',
  0x82: '协议错误',
  0x83: '实现特定错误',
  0x84: '不支持的协议版本',
  0x85: '客户端标识符无效',
  0x86: '用户名或密码错误',
  0x87: '未授权',
  0x88: '服务端不可用',
  0x89: '服务端繁忙',
  0x8a: '已被封禁',
  0x8b: '服务端关闭中',
  0x8c: '认证方法错误',
  0x8d: 'Keep Alive 超时',
  0x8e: '会话被接管',
  0x8f: '主题过滤器无效',
  0x90: '主题名无效',
  0x91: '报文标识符已被占用',
  0x92: '报文标识符不存在',
  0x93: '超出接收最大值',
  0x94: '主题别名无效',
  0x95: '报文过大',
  0x96: '消息速率过高',
  0x97: '超出配额',
  0x98: '管理行为',
  0x99: '载荷格式无效',
  0x9a: '不支持保留消息',
  0x9b: '不支持该 QoS',
  0x9c: '使用另一台服务端',
  0x9d: '服务端已迁移',
  0x9e: '不支持共享订阅',
  0x9f: '超出连接速率',
  0xa0: '超出最大连接时间',
  0xa1: '不支持订阅标识符',
  0xa2: '不支持通配符订阅',
}

/** 3.1.1 的 CONNACK 返回码 */
const CONNACK_V4: Record<number, string> = {
  0: '连接已接受',
  1: '不支持的协议版本',
  2: '客户端标识符被拒绝',
  3: '服务端不可用',
  4: '用户名或密码错误',
  5: '未授权',
}

type PropKind = 'byte' | 'u16' | 'u32' | 'varint' | 'str' | 'bin' | 'pair'
const PROPS: Record<number, [string, PropKind]> = {
  0x01: ['载荷格式指示', 'byte'],
  0x02: ['消息过期间隔(秒)', 'u32'],
  0x03: ['内容类型', 'str'],
  0x08: ['响应主题', 'str'],
  0x09: ['关联数据', 'bin'],
  0x0b: ['订阅标识符', 'varint'],
  0x11: ['会话过期间隔(秒)', 'u32'],
  0x12: ['分配的客户端标识符', 'str'],
  0x13: ['服务端 Keep Alive', 'u16'],
  0x15: ['认证方法', 'str'],
  0x16: ['认证数据', 'bin'],
  0x17: ['请求问题信息', 'byte'],
  0x18: ['遗嘱延迟间隔(秒)', 'u32'],
  0x19: ['请求响应信息', 'byte'],
  0x1a: ['响应信息', 'str'],
  0x1c: ['服务端引用', 'str'],
  0x1f: ['原因字符串', 'str'],
  0x21: ['接收最大值', 'u16'],
  0x22: ['主题别名最大值', 'u16'],
  0x23: ['主题别名', 'u16'],
  0x24: ['最大 QoS', 'byte'],
  0x25: ['保留消息可用', 'byte'],
  0x26: ['用户属性', 'pair'],
  0x27: ['最大报文长度', 'u32'],
  0x28: ['通配符订阅可用', 'byte'],
  0x29: ['订阅标识符可用', 'byte'],
  0x2a: ['共享订阅可用', 'byte'],
}

const td = new TextDecoder('utf-8', { fatal: false })

export function hex(bytes: Uint8Array, sep = ' '): string {
  let out = ''
  for (let i = 0; i < bytes.length; i++) out += (i ? sep : '') + bytes[i].toString(16).padStart(2, '0').toUpperCase()
  return out
}

/** 载荷是否像可打印文本 */
export function looksLikeText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true
  let bad = 0
  const n = Math.min(bytes.length, 512)
  for (let i = 0; i < n; i++) {
    const b = bytes[i]
    if (b < 9 || (b > 13 && b < 32)) bad++
  }
  return bad / n < 0.05
}

function readVarint(buf: Uint8Array, pos: number): { value: number; next: number } | null {
  let value = 0
  let mul = 1
  for (let i = 0; i < 4; i++) {
    if (pos + i >= buf.length) return null
    const b = buf[pos + i]
    value += (b & 0x7f) * mul
    if ((b & 0x80) === 0) return { value, next: pos + i + 1 }
    mul *= 128
  }
  return null
}

/** 从字节流里切出完整报文；返回切出的报文和剩余未完整的字节 */
export function splitPackets(buf: Uint8Array): { packets: Uint8Array[]; rest: Uint8Array } {
  const packets: Uint8Array[] = []
  let pos = 0
  while (pos < buf.length) {
    const rl = readVarint(buf, pos + 1)
    if (!rl) break
    const end = rl.next + rl.value
    if (end > buf.length) break
    packets.push(buf.slice(pos, end))
    pos = end
  }
  return { packets, rest: buf.slice(pos) }
}

class Reader {
  pos: number
  constructor(public buf: Uint8Array, start: number, public fields: Field[]) {
    this.pos = start
  }
  get left() {
    return this.buf.length - this.pos
  }
  private push(name: string, value: string, start: number, section: Field['section'], note?: string) {
    this.fields.push({ name, value, start, end: this.pos, section, note })
  }
  u8(name: string, section: Field['section'], fmt?: (v: number) => string, note?: string): number {
    const s = this.pos
    const v = this.buf[this.pos++]
    this.push(name, fmt ? fmt(v) : String(v), s, section, note)
    return v
  }
  u16(name: string, section: Field['section'], fmt?: (v: number) => string, note?: string): number {
    const s = this.pos
    const v = (this.buf[this.pos] << 8) | this.buf[this.pos + 1]
    this.pos += 2
    this.push(name, fmt ? fmt(v) : String(v), s, section, note)
    return v
  }
  u32(name: string, section: Field['section']): number {
    const s = this.pos
    const v = ((this.buf[this.pos] << 24) | (this.buf[this.pos + 1] << 16) | (this.buf[this.pos + 2] << 8) | this.buf[this.pos + 3]) >>> 0
    this.pos += 4
    this.push(name, String(v), s, section)
    return v
  }
  varint(name: string, section: Field['section']): number {
    const s = this.pos
    const r = readVarint(this.buf, this.pos)
    if (!r) throw new Error('变长整数不完整')
    this.pos = r.next
    this.push(name, String(r.value), s, section)
    return r.value
  }
  str(name: string, section: Field['section'], mask = false): string {
    const s = this.pos
    const len = (this.buf[this.pos] << 8) | this.buf[this.pos + 1]
    const v = td.decode(this.buf.subarray(this.pos + 2, this.pos + 2 + len))
    this.pos += 2 + len
    this.push(name, mask ? '•'.repeat(Math.min(len, 12)) + `（${len} 字节）` : v, s, section, `2 字节长度前缀 + ${len} 字节 UTF-8`)
    return v
  }
  bin(name: string, section: Field['section']): Uint8Array {
    const s = this.pos
    const len = (this.buf[this.pos] << 8) | this.buf[this.pos + 1]
    const v = this.buf.slice(this.pos + 2, this.pos + 2 + len)
    this.pos += 2 + len
    this.push(name, looksLikeText(v) ? td.decode(v) : hex(v), s, section, `2 字节长度前缀 + ${len} 字节`)
    return v
  }
  rest(name: string, section: Field['section']): Uint8Array {
    const s = this.pos
    const v = this.buf.slice(this.pos)
    this.pos = this.buf.length
    const text = looksLikeText(v) ? td.decode(v) : hex(v)
    this.push(name, text.length > 400 ? text.slice(0, 400) + '…' : text, s, section, `${v.length} 字节`)
    return v
  }
  props(label = '属性'): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    const len = this.varint(`${label}长度`, 'props')
    const end = this.pos + len
    while (this.pos < end) {
      const idStart = this.pos
      const id = this.buf[this.pos++]
      const def = PROPS[id]
      if (!def) {
        this.fields.push({ name: `未知属性 0x${id.toString(16)}`, value: '', start: idStart, end: end, section: 'props' })
        this.pos = end
        break
      }
      const [name, kind] = def
      const mark = this.fields.length
      let value: unknown
      if (kind === 'byte') value = this.u8(name, 'props')
      else if (kind === 'u16') value = this.u16(name, 'props')
      else if (kind === 'u32') value = this.u32(name, 'props')
      else if (kind === 'varint') value = this.varint(name, 'props')
      else if (kind === 'str') value = this.str(name, 'props')
      else if (kind === 'bin') {
        const b = this.bin(name, 'props')
        value = looksLikeText(b) ? td.decode(b) : hex(b)
      } else {
        const s = this.pos
        const kl = (this.buf[s] << 8) | this.buf[s + 1]
        const k = td.decode(this.buf.subarray(s + 2, s + 2 + kl))
        const vs = s + 2 + kl
        const vl = (this.buf[vs] << 8) | this.buf[vs + 1]
        const v = td.decode(this.buf.subarray(vs + 2, vs + 2 + vl))
        this.pos = vs + 2 + vl
        this.fields.push({ name, value: `${k} = ${v}`, start: s, end: this.pos, section: 'props' })
        value = { ...((out[name] as object) ?? {}), [k]: v }
      }
      // 把属性标识符那个字节并进字段范围
      if (this.fields[mark]) this.fields[mark].start = idStart
      out[name] = value
    }
    return out
  }
}

const reasonFmt = (v: number) => `0x${v.toString(16).padStart(2, '0').toUpperCase()} ${REASON_CODES[v] ?? '未知'}`

/**
 * 解析一个完整报文。
 * @param protocolVersion 4 = MQTT 3.1.1，5 = MQTT 5.0（CONNECT 报文自带版本，其余报文需要调用方告知）
 */
export function decodePacket(bytes: Uint8Array, protocolVersion: 4 | 5 = 5): DecodedPacket {
  const fields: Field[] = []
  const typeCode = bytes[0] >> 4
  const flags = bytes[0] & 0x0f
  const type = PACKET_TYPES[typeCode] ?? 'RESERVED'
  const rl = readVarint(bytes, 1)
  const pkt: DecodedPacket = { type, typeCode, flags, remainingLength: rl?.value ?? 0, bytes, fields, summary: type }
  if (!rl) {
    pkt.error = '剩余长度不完整'
    return pkt
  }
  let flagText = `标志位 ${flags.toString(2).padStart(4, '0')}`
  if (type === 'PUBLISH') {
    pkt.dup = (flags & 0x08) !== 0
    pkt.qos = (flags >> 1) & 0x03
    pkt.retain = (flags & 0x01) !== 0
    flagText = `DUP=${pkt.dup ? 1 : 0} QoS=${pkt.qos} RETAIN=${pkt.retain ? 1 : 0}`
  }
  fields.push({ name: '报文类型与标志', value: `${type}（${typeCode}） ${flagText}`, start: 0, end: 1, section: 'fixed',
    note: '高 4 位是报文类型，低 4 位是标志位' })
  fields.push({ name: '剩余长度', value: `${rl.value} 字节`, start: 1, end: rl.next, section: 'fixed',
    note: '变长编码：每字节低 7 位是数据，最高位表示后面还有字节，最多 4 字节' })
  const r = new Reader(bytes, rl.next, fields)
  const v5 = protocolVersion === 5
  try {
    switch (type) {
      case 'CONNECT': {
        r.str('协议名', 'variable')
        const level = r.u8('协议级别', 'variable', (v) => `${v}（${v === 5 ? 'MQTT 5.0' : v === 4 ? 'MQTT 3.1.1' : v === 3 ? 'MQTT 3.1' : '未知'}）`)
        const cf = r.u8('连接标志', 'variable', (v) => {
          const parts = [`${level >= 5 ? 'Clean Start' : 'Clean Session'}=${(v >> 1) & 1}`, `Will=${(v >> 2) & 1}`]
          if ((v >> 2) & 1) parts.push(`WillQoS=${(v >> 3) & 3}`, `WillRetain=${(v >> 5) & 1}`)
          parts.push(`Password=${(v >> 6) & 1}`, `Username=${(v >> 7) & 1}`)
          return parts.join(' ')
        })
        const ka = r.u16('Keep Alive', 'variable', (v) => `${v} 秒`, '客户端承诺的最大静默时间；服务端 1.5 倍时间内没收到任何报文就断开')
        if (level >= 5) pkt.properties = r.props('连接属性')
        const cid = r.str('客户端标识符', 'payload')
        if ((cf >> 2) & 1) {
          if (level >= 5) r.props('遗嘱属性')
          r.str('遗嘱主题', 'payload')
          r.bin('遗嘱载荷', 'payload')
        }
        if ((cf >> 7) & 1) r.str('用户名', 'payload')
        if ((cf >> 6) & 1) r.str('密码', 'payload', true)
        pkt.summary = `CONNECT ${cid || '(空 ID)'} ${level >= 5 ? 'v5' : 'v3.1.1'} ${level >= 5 ? 'CleanStart' : 'CleanSession'}=${(cf >> 1) & 1} KeepAlive=${ka}s${(cf >> 2) & 1 ? ' +遗嘱' : ''}`
        break
      }
      case 'CONNACK': {
        const ack = r.u8('确认标志', 'variable', (v) => `Session Present=${v & 1}`, 'Session Present=1 表示服务端找到了之前的会话')
        pkt.sessionPresent = (ack & 1) === 1
        const rc = r.u8(v5 ? '原因码' : '返回码', 'variable', v5 ? reasonFmt : (v) => `${v} ${CONNACK_V4[v] ?? '未知'}`)
        pkt.reasonCode = rc
        pkt.reasonText = v5 ? REASON_CODES[rc] : CONNACK_V4[rc]
        if (v5 && r.left > 0) pkt.properties = r.props('连接确认属性')
        pkt.summary = `CONNACK ${pkt.reasonText ?? rc} SessionPresent=${ack & 1}`
        break
      }
      case 'PUBLISH': {
        const topic = r.str('主题名', 'variable')
        pkt.topic = topic
        if ((pkt.qos ?? 0) > 0) pkt.packetId = r.u16('报文标识符', 'variable', undefined, 'QoS 1/2 才有，用来把确认报文和这条发布对应起来')
        if (v5) pkt.properties = r.props('发布属性')
        pkt.payload = r.rest('载荷', 'payload')
        pkt.payloadText = looksLikeText(pkt.payload) ? td.decode(pkt.payload) : undefined
        pkt.summary = `PUBLISH ${topic || '(主题别名)'} QoS${pkt.qos}${pkt.dup ? ' DUP' : ''}${pkt.retain ? ' RETAIN' : ''}${pkt.packetId ? ' #' + pkt.packetId : ''} ${pkt.payload.length}B`
        break
      }
      case 'PUBACK':
      case 'PUBREC':
      case 'PUBREL':
      case 'PUBCOMP': {
        pkt.packetId = r.u16('报文标识符', 'variable')
        if (v5 && r.left > 0) {
          pkt.reasonCode = r.u8('原因码', 'variable', reasonFmt)
          pkt.reasonText = REASON_CODES[pkt.reasonCode]
          if (r.left > 0) pkt.properties = r.props()
        } else {
          pkt.reasonCode = 0
        }
        pkt.summary = `${type} #${pkt.packetId}${pkt.reasonCode ? ' ' + (pkt.reasonText ?? pkt.reasonCode) : ''}`
        break
      }
      case 'SUBSCRIBE': {
        pkt.packetId = r.u16('报文标识符', 'variable')
        if (v5) pkt.properties = r.props('订阅属性')
        const filters: string[] = []
        while (r.left > 0) {
          const f = r.str('主题过滤器', 'payload')
          r.u8('订阅选项', 'payload', (v) => v5
            ? `QoS=${v & 3} NoLocal=${(v >> 2) & 1} RetainAsPublished=${(v >> 3) & 1} RetainHandling=${(v >> 4) & 3}`
            : `QoS=${v & 3}`)
          filters.push(f)
        }
        pkt.topic = filters.join(', ')
        pkt.summary = `SUBSCRIBE #${pkt.packetId} ${filters.join(', ')}`
        break
      }
      case 'SUBACK':
      case 'UNSUBACK': {
        pkt.packetId = r.u16('报文标识符', 'variable')
        if (v5) pkt.properties = r.props()
        const codes: string[] = []
        while (r.left > 0) {
          const c = r.u8(type === 'SUBACK' ? '订阅结果' : '退订结果', 'payload', v5 ? reasonFmt
            : (v) => (v === 0x80 ? '0x80 失败' : `授予 QoS ${v}`))
          if (pkt.reasonCode === undefined || c >= 0x80) pkt.reasonCode = c
          codes.push(v5 ? (REASON_CODES[c] ?? String(c)) : c === 0x80 ? '失败' : `QoS ${c}`)
        }
        pkt.reasonText = pkt.reasonCode !== undefined ? REASON_CODES[pkt.reasonCode] : undefined
        pkt.summary = `${type} #${pkt.packetId} ${codes.join(', ')}`
        break
      }
      case 'UNSUBSCRIBE': {
        pkt.packetId = r.u16('报文标识符', 'variable')
        if (v5) pkt.properties = r.props()
        const filters: string[] = []
        while (r.left > 0) filters.push(r.str('主题过滤器', 'payload'))
        pkt.topic = filters.join(', ')
        pkt.summary = `UNSUBSCRIBE #${pkt.packetId} ${filters.join(', ')}`
        break
      }
      case 'DISCONNECT':
      case 'AUTH': {
        if (v5 && r.left > 0) {
          pkt.reasonCode = r.u8('原因码', 'variable', reasonFmt)
          pkt.reasonText = REASON_CODES[pkt.reasonCode]
          if (r.left > 0) pkt.properties = r.props()
        } else {
          pkt.reasonCode = 0
          pkt.reasonText = '正常断开'
        }
        pkt.summary = `${type} ${pkt.reasonText ?? ''}`
        break
      }
      case 'PINGREQ':
        pkt.summary = 'PINGREQ 心跳请求'
        break
      case 'PINGRESP':
        pkt.summary = 'PINGRESP 心跳响应'
        break
      default:
        break
    }
  } catch (e) {
    pkt.error = e instanceof Error ? e.message : String(e)
  }
  return pkt
}

/** 主题过滤器是否匹配主题名（支持 + 和 #，以及 $share/{group}/ 前缀） */
export function topicMatches(filter: string, topic: string): boolean {
  let f = filter
  if (f.startsWith('$share/')) f = f.split('/').slice(2).join('/')
  const fs = f.split('/')
  const ts = topic.split('/')
  if (topic.startsWith('$') && (fs[0] === '#' || fs[0] === '+')) return false // 通配符不匹配 $ 开头的主题
  for (let i = 0; i < fs.length; i++) {
    if (fs[i] === '#') return i === fs.length - 1
    if (i >= ts.length) return false
    if (fs[i] !== '+' && fs[i] !== ts[i]) return false
  }
  return fs.length === ts.length
}

/** 校验主题过滤器写法是否合法，返回错误说明或 null */
export function validateFilter(filter: string): string | null {
  if (!filter) return '主题过滤器不能为空'
  const parts = filter.split('/')
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (p.includes('#') && (p !== '#' || i !== parts.length - 1)) return '# 必须独占最后一层'
    if (p.includes('+') && p !== '+') return '+ 必须独占一层'
  }
  return null
}
