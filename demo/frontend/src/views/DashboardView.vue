<script setup lang="ts">
// 总览大屏：一屏看完车队、Broker、数据管道。每个数字都标明它取自链路的哪一跳。
import { ArrowRight } from 'lucide-vue-next'
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AlertFeed from '@/components/dash/AlertFeed.vue'
import ConnFeed from '@/components/dash/ConnFeed.vue'
import DashStats from '@/components/dash/DashStats.vue'
import FixedDevices from '@/components/dash/FixedDevices.vue'
import FleetMap, { type MapVehicle } from '@/components/dash/FleetMap.vue'
import PipelineStrip from '@/components/dash/PipelineStrip.vue'
import RateChart from '@/components/dash/RateChart.vue'
import VehicleHistory from '@/components/dash/VehicleHistory.vue'
import { useAlertFeed } from '@/components/dash/useAlertFeed'
import { STATE_LABEL, fmtAgo, fmtMs, fmtNum } from '@/lib/format'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'

defineOptions({ name: 'DashboardView' })

const app = useApp()
const live = useLive()
const route = useRoute()
const router = useRouter()
const { alerts, alerting, recentCount, loading: alertsLoading, fromHistory } = useAlertFeed()

onMounted(() => app.loadMeta().catch(() => undefined))

const vehicles = computed<MapVehicle[]>(() => live.shadows
  .filter((s) => s.kind === 'veh' && typeof s.telemetry?.lat === 'number' && typeof s.telemetry?.lon === 'number')
  .map((s) => ({
    id: s.device_id, name: live.deviceById[s.device_id]?.name ?? s.device_id, lat: s.telemetry.lat, lon: s.telemetry.lon, route: s.telemetry.route,
    status: !s.online ? 'offline' : alerting.value.has(s.device_id) ? 'alert' : 'online',
  })))
const STATUS_TEXT = { online: '在线', offline: '离线', alert: '告警中' }
const STATUS_TONE = { online: 'ok', offline: '', alert: 'danger' }

// 选中的车写进 URL；没选时默认第一辆，保证历史曲线有内容
const selectedId = computed(() => {
  const q = typeof route.query.veh === 'string' ? route.query.veh : ''
  if (q && vehicles.value.some((v) => v.id === q)) return q
  return vehicles.value[0]?.id ?? ''
})
const select = (id: string) => router.replace({ query: { ...route.query, veh: id } })
const selVeh = computed(() => vehicles.value.find((v) => v.id === selectedId.value))
const selShadow = computed(() => live.shadowById[selectedId.value])
const selDevice = computed(() => live.deviceById[selectedId.value])
</script>

<template>
  <div class="page">
    <DashStats :recent-alerts="recentCount" />
    <PipelineStrip />

    <div class="mid">
      <section class="panel map-panel">
        <div class="panel-head">
          <h2>车队态势</h2>
          <span class="xs muted hide-narrow">位置取自云端订阅者收到的最新遥测</span>
          <span class="spacer" />
          <span class="legend xs">
            <span><i class="lg on" />在线</span><span><i class="lg off" />离线</span><span><i class="lg al" />告警中</span>
          </span>
        </div>
        <div v-if="!app.meta" class="empty">正在读取环线坐标…</div>
        <FleetMap v-else :routes="app.meta.routes" :vehicles="vehicles" :selected-id="selectedId" @select="select" />
        <div v-if="vehicles.length" class="chips" role="group" aria-label="选择车辆">
          <button v-for="v in vehicles" :key="v.id" type="button" :class="['chip', v.status, { active: v.id === selectedId }]" :aria-pressed="v.id === selectedId" @click="select(v.id)">
            <i :class="['lg', v.status === 'online' ? 'on' : v.status === 'alert' ? 'al' : 'off']" />{{ v.name }}
            <span class="mono xs muted">{{ fmtNum(live.shadowById[v.id]?.telemetry?.speed, 0) }} km/h</span>
          </button>
        </div>
      </section>

      <div class="side">
        <section class="panel">
          <div class="panel-head">
            <h2 class="truncate">{{ selVeh?.name ?? '选中车辆' }}</h2>
            <span v-if="selVeh" :class="['badge', STATUS_TONE[selVeh.status]]">{{ STATUS_TEXT[selVeh.status] }}</span>
            <span class="spacer" />
            <RouterLink v-if="selVeh" class="btn btn-sm" :to="{ path: '/devices', query: { id: selVeh.id } }">去设备页<ArrowRight aria-hidden="true" /></RouterLink>
          </div>
          <div v-if="!selVeh || !selShadow" class="empty">{{ live.tick ? '云端还没收到任何车辆的遥测。' : '正在等待实时快照…' }}</div>
          <div v-else class="panel-body sel">
            <div class="mono xs faint">{{ selVeh.id }}</div>
            <div class="reads">
              <div><span class="xs faint">车速</span><b class="mono">{{ fmtNum(selShadow.telemetry.speed, 1) }}<i>km/h</i></b></div>
              <div><span class="xs faint">SOC</span><b class="mono">{{ fmtNum(selShadow.telemetry.soc, 1) }}<i>%</i></b></div>
              <div><span class="xs faint">电池温度</span><b :class="['mono', { hot: selShadow.telemetry.battery_temp >= 55 }]">{{ fmtNum(selShadow.telemetry.battery_temp, 1) }}<i>℃</i></b></div>
            </div>
            <dl class="kv">
              <dt>路线</dt><dd>{{ selShadow.telemetry.route ?? '—' }}环线 · 固件 <span class="mono">{{ selShadow.telemetry.fw ?? '—' }}</span></dd>
              <dt>云端最近收到</dt><dd>{{ fmtAgo(selShadow.last_seen) }} · <span class="mono">seq {{ selShadow.telemetry.seq }}</span></dd>
              <dt>采集到云端订阅者</dt><dd class="mono">{{ fmtMs(selShadow.lag_ms) }}</dd>
              <dt>设备侧状态</dt><dd>{{ selDevice ? STATE_LABEL[selDevice.state] : '—' }}<template v-if="selDevice?.buffer_len"> · 离线缓存 <span class="mono">{{ selDevice.buffer_len }}</span> 条</template></dd>
            </dl>
          </div>
        </section>
        <FixedDevices />
      </div>
    </div>

    <div class="grid cols-2 charts">
      <RateChart />
      <VehicleHistory :device-id="selectedId" :name="selVeh?.name ?? ''" />
    </div>
    <div class="grid cols-2 charts">
      <AlertFeed :alerts="alerts" :loading="alertsLoading" :from-history="fromHistory" />
      <ConnFeed />
    </div>
  </div>
</template>

<style scoped>
.mid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: var(--sp-4);
  align-items: start;
}
.map-panel {
  overflow: hidden;
}
.side {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  min-width: 0;
}
.legend {
  display: inline-flex;
  gap: 12px;
  color: var(--text-2);
  white-space: nowrap;
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.lg {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
  box-sizing: border-box;
}
.lg.on {
  background: var(--ok);
}
.lg.off {
  border: 2px dashed var(--text-3);
}
.lg.al {
  background: var(--danger);
  box-shadow: 0 0 0 2px var(--danger-soft);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px var(--sp-4);
  border-top: 1px solid var(--border);
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  font-size: var(--fs-sm);
  font-weight: 550;
  cursor: pointer;
}
.chip:hover {
  background: var(--surface-2);
}
.chip.active {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.chip.offline {
  color: var(--text-3);
}
.sel {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  padding-top: var(--sp-3);
}
.reads {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sp-2);
}
.reads div {
  display: flex;
  flex-direction: column;
}
.reads b {
  font-size: var(--fs-xl);
  font-weight: 600;
  white-space: nowrap;
}
.reads b i {
  font-style: normal;
  font-size: var(--fs-xs);
  font-weight: 400;
  color: var(--text-3);
  margin-left: 3px;
}
.reads b.hot {
  color: var(--danger);
}
.charts {
  gap: var(--sp-4);
}
@media (max-width: 1180px) {
  .mid {
    grid-template-columns: minmax(0, 1fr);
  }
  .side {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
  .charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .side {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sp-3);
  }
  .mid,
  .charts {
    gap: var(--sp-3);
  }
  .hide-narrow {
    display: none;
  }
  .chips {
    padding: 10px var(--sp-3);
  }
  .chip {
    min-height: 40px;
  }
}
</style>
