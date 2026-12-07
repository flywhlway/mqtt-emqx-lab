<script setup lang="ts">
// 充电桩与传感器不在地图上移动，用小卡片列出云端收到的最新读数。
import { PlugZap, Thermometer } from 'lucide-vue-next'
import { computed } from 'vue'
import { fmtAgo, fmtNum } from '@/lib/format'
import { useLive } from '@/stores/live'

const live = useLive()
const CONNECTOR: Record<string, string> = { idle: '空闲', charging: '充电中', locked: '已锁枪' }
// 已从模拟器删除的设备，Broker 上还留着它的保留状态消息，云端会据此重建一个没有任何读数的空影子；这种不显示
const cards = computed(() => live.shadows.filter((s) => s.kind !== 'veh' && (live.deviceById[s.device_id] || s.telemetry?.ts)).map((s) => {
  const t = s.telemetry ?? {}
  const readings = s.kind === 'pile'
    ? [
        { label: '枪状态', value: CONNECTOR[t.connector] ?? t.connector ?? '—' },
        { label: '功率', value: fmtNum(t.power_kw, 1), unit: 'kW' },
        { label: '累计', value: fmtNum(t.energy_kwh, 0), unit: 'kWh' },
      ]
    : [
        { label: '温度', value: fmtNum(t.temperature, 1), unit: '℃' },
        { label: '湿度', value: fmtNum(t.humidity, 0), unit: '%' },
        { label: '电池', value: fmtNum(t.battery, 0), unit: '%' },
      ]
  return { id: s.device_id, kind: s.kind, online: s.online, name: live.deviceById[s.device_id]?.name ?? s.device_id, readings, lastSeen: s.last_seen }
}))
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>充电桩与传感器</h2>
      <span class="xs muted">云端收到的最新读数</span>
    </div>
    <div v-if="!cards.length" class="empty">没有固定设备。</div>
    <ul v-else class="cards">
      <li v-for="c in cards" :key="c.id">
        <RouterLink :to="{ path: '/devices', query: { id: c.id } }" class="card">
          <div class="row">
            <component :is="c.kind === 'pile' ? PlugZap : Thermometer" :size="14" class="ic" aria-hidden="true" />
            <span class="small name truncate">{{ c.name }}</span>
            <span class="spacer" />
            <span :class="['badge', c.online ? 'ok' : c.online === false ? 'danger' : '']">{{ c.online ? '在线' : c.online === false ? '离线' : '未知' }}</span>
          </div>
          <div class="vals">
            <span v-for="r in c.readings" :key="r.label"><i class="xs faint">{{ r.label }}</i><b class="mono">{{ r.value }}</b><i v-if="r.unit" class="xs faint">{{ r.unit }}</i></span>
          </div>
          <div class="xs faint">{{ c.lastSeen ? `最近上报 ${fmtAgo(c.lastSeen)}` : '还没收到上报' }}</div>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.cards {
  list-style: none;
  margin: 0;
  padding: 0;
}
.cards li {
  border-bottom: 1px solid var(--border);
}
.cards li:last-child {
  border-bottom: none;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px var(--sp-4);
  color: var(--text);
  text-decoration: none;
}
.card:hover {
  background: var(--surface-2);
  text-decoration: none;
}
.ic {
  color: var(--text-3);
  flex: none;
}
.name {
  font-weight: 600;
}
.vals {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  font-size: var(--fs-sm);
}
.vals span {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}
.vals i {
  font-style: normal;
}
.vals b {
  font-weight: 600;
}
</style>
