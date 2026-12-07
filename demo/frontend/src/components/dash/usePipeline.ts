// 管道统计：优先用 WebSocket 每 3 秒推来的那份；刚进页面还没等到推送时，先主动取一次垫底。
import { computed, onMounted, shallowRef } from 'vue'
import { api } from '@/lib/api'
import type { PipelineStats } from '@/lib/types'
import { useLive } from '@/stores/live'

export function usePipeline() {
  const live = useLive()
  const fetched = shallowRef<PipelineStats | null>(null)
  onMounted(async () => {
    if (live.pipeline) return
    try {
      fetched.value = await api.pipelineStats()
    } catch {
      /* 等 WebSocket 推送 */
    }
  })
  return computed(() => live.pipeline ?? fetched.value)
}
