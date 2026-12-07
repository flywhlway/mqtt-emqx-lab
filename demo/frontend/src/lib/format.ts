export function fmtTime(ts: number | undefined | null, withMs = false): string {
  if (!ts) return '—'
  const d = new Date(ts)
  const p = (n: number, l = 2) => String(n).padStart(l, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${withMs ? '.' + p(d.getMilliseconds(), 3) : ''}`
}

export function fmtAgo(ts: number | undefined | null): string {
  if (!ts) return '—'
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000))
  if (s < 60) return `${s} 秒前`
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`
  return `${Math.floor(s / 3600)} 小时前`
}

export function fmtNum(n: number | undefined | null, digits = 0): string {
  if (n === undefined || n === null || Number.isNaN(n)) return '—'
  return n.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: digits })
}

export function fmtCompact(n: number | undefined | null): string {
  if (n === undefined || n === null) return '—'
  if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(2) + ' 亿'
  if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(1) + ' 万'
  return fmtNum(n)
}

export function fmtBytes(n: number | undefined | null): string {
  if (n === undefined || n === null) return '—'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function fmtMs(ms: number | undefined | null): string {
  if (ms === undefined || ms === null) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`
  return `${Math.floor(ms / 60000)} 分 ${Math.round((ms % 60000) / 1000)} 秒`
}

export function fmtDuration(sec: number | undefined | null): string {
  if (sec === undefined || sec === null) return '—'
  if (sec < 60) return `${Math.round(sec)} 秒`
  if (sec < 3600) return `${Math.floor(sec / 60)} 分 ${Math.round(sec % 60)} 秒`
  return `${Math.floor(sec / 3600)} 小时 ${Math.floor((sec % 3600) / 60)} 分`
}

export function prettyJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

export const KIND_LABEL: Record<string, string> = { veh: '车辆', pile: '充电桩', sensor: '传感器' }
export const STATE_LABEL: Record<string, string> = { online: '在线', connecting: '连接中', backoff: '退避重连', stopped: '已停止' }
export const STATE_TONE: Record<string, string> = { online: 'ok', connecting: 'info', backoff: 'warn', stopped: '' }
export const FAULT_LABEL: Record<string, string> = {
  overheat: '电池过热', overspeed: '持续超速', low_soc: '低电量', dtc: '故障码', cut: '掐线', tunnel: '进隧道（双向黑洞）',
  weak: '弱网高时延', ack_loss: '确认丢失（下行黑洞）',
}
export const DISCONNECT_REASON: Record<string, string> = {
  normal: '正常断开（DISCONNECT）', tcp_closed: '对端关闭 TCP（异常掉线）', keepalive_timeout: '心跳超时', kicked: '被管理端踢下线',
  takenover: '同 Client ID 新连接接管', discarded: '会话被新连接丢弃', ssl_closed: 'TLS 连接关闭', sock_closed: '套接字关闭',
}
