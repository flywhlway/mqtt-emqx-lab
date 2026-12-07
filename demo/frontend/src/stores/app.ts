// 应用级状态：元信息、主题、轻提示。
import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import type { Meta } from '@/lib/types'

export type Tone = 'ok' | 'warn' | 'danger' | 'info'
export interface Toast {
  id: number
  tone: Tone
  text: string
}

export const useApp = defineStore('app', () => {
  const meta = shallowRef<Meta | null>(null)
  const theme = ref<'dark' | 'light'>((document.documentElement.dataset.theme as 'dark' | 'light') || 'dark')
  const toasts = ref<Toast[]>([])
  let seq = 0
  let metaPromise: Promise<Meta> | null = null

  function loadMeta(): Promise<Meta> {
    if (meta.value) return Promise.resolve(meta.value)
    metaPromise ??= api.meta().then((m) => {
      meta.value = m
      return m
    }).catch((e) => {
      metaPromise = null
      throw e
    })
    return metaPromise
  }

  function setTheme(t: 'dark' | 'light') {
    theme.value = t
    document.documentElement.dataset.theme = t
    try {
      localStorage.setItem('mqttlab-theme', t)
    } catch {
      /* 无痕模式下写不进去也不影响使用 */
    }
  }
  const toggleTheme = () => setTheme(theme.value === 'dark' ? 'light' : 'dark')

  function toast(text: string, tone: Tone = 'info', ms = 3600) {
    const id = ++seq
    toasts.value.push({ id, tone, text })
    window.setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id)
    }, ms)
  }
  /** 包一层异步操作：失败时弹出错误提示并返回 undefined */
  async function run<T>(fn: () => Promise<T>, okText?: string): Promise<T | undefined> {
    try {
      const r = await fn()
      if (okText) toast(okText, 'ok')
      return r
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'danger', 6000)
      return undefined
    }
  }

  return { meta, theme, toasts, loadMeta, setTheme, toggleTheme, toast, run }
})
