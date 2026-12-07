// 写实验步骤时用的小工具：组装校验项、格式化原因码等。
import { REASON_CODES } from '@/lib/mqtt-codec'
import type { WirePacket } from '@/lib/mqttx'
import type { Check, StepResult } from './types'

/** 需要判定的校验项 */
export const check = (label: string, ok: boolean, actual: string, expect?: string): Check => ({ label, ok, actual, expect })
/** 只展示真实数值，不参与判定 */
export const info = (label: string, actual: string): Check => ({ label, ok: null, actual })
/** 汇总：所有需要判定的校验项都通过才算通过 */
export function result(checks: Check[], extra: Partial<Pick<StepResult, 'table' | 'note'>> = {}): StepResult {
  return { ok: checks.every((c) => c.ok !== false), checks, ...extra }
}
export const rc = (code: number | undefined): string =>
  code === undefined ? '（无）' : `0x${code.toString(16).toUpperCase().padStart(2, '0')} ${REASON_CODES[code] ?? ''}`.trim()
export const yn = (b: unknown): string => (b ? '是' : '否')
/** 报文类型序列，如 PUBLISH→ ←PUBACK */
export const flow = (ps: WirePacket[]): string => (ps.length ? ps.map((p) => (p.dir === 'out' ? `${p.type}→` : `←${p.type}`)).join(' ') : '（无）')
export const sumBytes = (ps: WirePacket[]): number => ps.reduce((n, p) => n + p.bytes.length, 0)
/** 取报文里某个字段的可读值（字段名是解码器给出的中文名） */
export const field = (p: WirePacket | undefined, name: string): string => p?.fields.find((f) => f.name === name)?.value ?? ''
export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e))
/** Promise 的当前状态（不等待） */
export function track<T>(p: Promise<T>): { state: 'pending' | 'resolved' | 'rejected'; error?: string } {
  const s: { state: 'pending' | 'resolved' | 'rejected'; error?: string } = { state: 'pending' }
  p.then(() => (s.state = 'resolved'), (e) => {
    s.state = 'rejected'
    s.error = errText(e)
  })
  return s
}
export const PROMISE_TEXT = { pending: '仍在等待', resolved: '已完成', rejected: '被拒绝' } as const
