// 告警流：首屏取后端内存里的实时告警，之后接 WebSocket 推送；按 alert_id 去重，新的在前。
import { computed, onMounted, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import type { AlertEvent } from '@/lib/types'
import { useLive } from '@/stores/live'

export function useAlertFeed() {
  const live = useLive()
  const initial = shallowRef<AlertEvent[]>([])
  const loading = ref(true)
  /** 首屏内容是否退回到了 ClickHouse 里的历史记录（实时缓冲为空时） */
  const fromHistory = ref(false)

  onMounted(async () => {
    try {
      let rows = await api.alerts({ live: true, limit: 30 })
      if (!rows.length) {
        rows = await api.alerts({ limit: 30 })
        fromHistory.value = rows.length > 0
      }
      initial.value = rows
    } catch {
      /* 取不到首屏不影响后续实时推送 */
    } finally {
      loading.value = false
    }
  })

  const alerts = computed<AlertEvent[]>(() => {
    const seen = new Set<string>()
    const out: AlertEvent[] = []
    for (const a of [...live.alerts, ...initial.value]) {
      if (seen.has(a.alert_id)) continue
      seen.add(a.alert_id)
      out.push(a)
    }
    return out.sort((a, b) => b.alert_ts - a.alert_ts).slice(0, 60)
  })
  const now = computed(() => live.tick?.ts ?? Date.now())
  /** 最近 30 秒内有告警的设备 */
  const alerting = computed(() => new Set(alerts.value.filter((a) => now.value - a.alert_ts < 30_000).map((a) => a.device_id)))
  /** 最近 10 分钟的告警条数 */
  const recentCount = computed(() => alerts.value.filter((a) => now.value - a.alert_ts < 600_000).length)

  return { alerts, alerting, recentCount, loading, fromHistory }
}
