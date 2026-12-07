// 主题页共用的数据：EMQX 路由表（有订阅者的过滤器）和保留消息列表，以及轮询、解码等小工具。
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'

export interface RetainedItem {
  topic: string
  qos: number
  from_clientid: string
  from_username: string
  publish_at: string
}

const routes = shallowRef<string[]>([])
const retained = shallowRef<RetainedItem[]>([])
const loaded = ref(false)
const error = ref('')
let inflight: Promise<void> | null = null

async function load() {
  inflight ??= (async () => {
    try {
      const [t, r] = await Promise.all([api.emqxTopics(), api.emqxRetained()])
      routes.value = [...new Set(t.data.map((x) => x.topic))].sort()
      retained.value = (r.data as RetainedItem[]).slice().sort((a, b) => a.topic.localeCompare(b.topic))
      error.value = ''
      loaded.value = true
    } catch (e) {
      error.value = `读取 EMQX 数据失败：${e instanceof Error ? e.message : String(e)}。后端或 EMQX 可能正在重启，稍后会自动重试。`
    } finally {
      inflight = null
    }
  })()
  return inflight
}

/** 路由表 + 保留消息（模块级缓存，多个标签页共用） */
export function useEmqxTopics() {
  return { routes, retained, loaded, error, reload: load }
}

/** 组件挂载期间每隔 ms 调一次 fn（先立即调一次）；页面不可见时跳过 */
export function usePolling(fn: () => unknown, ms = 5000) {
  let timer = 0
  onMounted(() => {
    void fn()
    timer = window.setInterval(() => {
      if (!document.hidden) void fn()
    }, ms)
  })
  onBeforeUnmount(() => window.clearInterval(timer))
}

/** 把接口返回的 base64 载荷解成字节 */
export function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64 ?? '')
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export const hasWildcard = (t: string) => t.split('/').some((p) => p === '+' || p === '#')

/** 解释过滤器为什么匹配 / 不匹配某个主题（与 mqtt-codec 的 topicMatches 规则一致） */
export function explainMatch(filter: string, topic: string): string {
  let f = filter
  let prefix = ''
  if (f.startsWith('$share/')) {
    const parts = f.split('/')
    prefix = `去掉 $share/${parts[1]}/ 后，`
    f = parts.slice(2).join('/')
  }
  const fs = f.split('/')
  const ts = topic.split('/')
  if (topic.startsWith('$') && (fs[0] === '#' || fs[0] === '+')) return `${prefix}主题以 $ 开头，开头的通配符 ${fs[0]} 不匹配它`
  for (let i = 0; i < fs.length; i++) {
    if (fs[i] === '#') return `${prefix}第 ${i + 1} 层起被 # 全部吃掉`
    if (i >= ts.length) return `${prefix}主题只有 ${ts.length} 层，过滤器还要求第 ${i + 1} 层「${fs[i]}」`
    if (fs[i] !== '+' && fs[i] !== ts[i]) return `${prefix}第 ${i + 1} 层不同：过滤器是「${fs[i]}」，主题是「${ts[i]}」`
  }
  if (fs.length !== ts.length) return `${prefix}过滤器只有 ${fs.length} 层，主题有 ${ts.length} 层（多出「${ts.slice(fs.length).join('/')}」）`
  return `${prefix}${fs.length} 层逐层对上`
}
