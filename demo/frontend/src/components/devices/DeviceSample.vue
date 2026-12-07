<script setup lang="ts">
// 实时采样：左边每个读数来自设备侧最近一次采样；底部一行对照云端经 MQTT 实际收到的最新序号。
import { computed } from 'vue'
import { fmtAgo, fmtMs, fmtNum, fmtTime } from '@/lib/format'
import type { DeviceSnapshot, Shadow } from '@/lib/types'

const props = defineProps<{ device: DeviceSnapshot; shadow?: Shadow }>()

interface Reading {
  label: string
  value: string
  unit?: string
  tone?: 'warn' | 'danger'
}
const POWER: Record<string, string> = { driving: '行驶中', charging: '充电中', ota: '升级中（驻车）' }
const CONNECTOR: Record<string, string> = { idle: '空闲', charging: '充电中', locked: '已锁枪' }

const readings = computed<Reading[]>(() => {
  const s = props.device.sample ?? {}
  if (props.device.kind === 'veh') {
    return [
      { label: '车速', value: fmtNum(s.speed, 1), unit: 'km/h', tone: s.speed > 120 ? 'danger' : undefined },
      { label: 'SOC', value: fmtNum(s.soc, 1), unit: '%', tone: s.soc < 20 ? 'warn' : undefined },
      { label: '电池温度', value: fmtNum(s.battery_temp, 1), unit: '℃', tone: s.battery_temp >= 55 ? 'danger' : undefined },
      { label: '电机转速', value: fmtNum(s.motor_rpm), unit: 'rpm' },
      { label: '里程', value: fmtNum(s.odometer, 1), unit: 'km' },
      { label: '路线', value: s.route ?? '—' },
      { label: '行驶状态', value: POWER[s.power] ?? s.power ?? '—' },
      { label: '固件版本', value: s.fw ?? '—' },
      { label: '门锁', value: s.doors_locked === undefined ? '—' : s.doors_locked ? '已上锁' : '未上锁' },
      { label: '空调', value: s.ac_on === undefined ? '—' : s.ac_on ? '开' : '关' },
    ]
  }
  if (props.device.kind === 'pile') {
    return [
      { label: '充电功率', value: fmtNum(s.power_kw, 1), unit: 'kW' },
      { label: '电压', value: fmtNum(s.voltage, 1), unit: 'V' },
      { label: '电流', value: fmtNum(s.current, 1), unit: 'A' },
      { label: '累计电量', value: fmtNum(s.energy_kwh, 2), unit: 'kWh' },
      { label: '枪状态', value: CONNECTOR[s.connector] ?? s.connector ?? '—' },
      { label: '桩体温度', value: fmtNum(s.temp, 1), unit: '℃' },
    ]
  }
  return [
    { label: '温度', value: fmtNum(s.temperature, 2), unit: '℃' },
    { label: '湿度', value: fmtNum(s.humidity, 1), unit: '%' },
    { label: '电池', value: fmtNum(s.battery, 1), unit: '%' },
    { label: '箱门', value: s.door_open === undefined ? '—' : s.door_open ? '打开' : '关闭', tone: s.door_open ? 'warn' : undefined },
  ]
})
const seqGap = computed(() => {
  const dev = props.device.sample?.seq
  const cloud = props.shadow?.telemetry?.seq
  return typeof dev === 'number' && typeof cloud === 'number' ? dev - cloud : null
})
</script>

<template>
  <div class="col">
    <div v-if="!device.sample?.ts" class="empty">设备还没产生采样。启动后按上报间隔每次采一条。</div>
    <template v-else>
      <div class="readings">
        <div v-for="r in readings" :key="r.label" class="reading">
          <span class="xs faint">{{ r.label }}</span>
          <span :class="['val', r.tone]"><b class="mono">{{ r.value }}</b><span v-if="r.unit" class="xs faint unit">{{ r.unit }}</span></span>
        </div>
      </div>
      <dl class="kv compare">
        <dt>设备侧最新采样</dt>
        <dd><span class="mono">seq {{ device.sample.seq }}</span> · <span class="mono">{{ fmtTime(device.sample.ts, true) }}</span></dd>
        <dt>云端最新收到</dt>
        <dd v-if="shadow?.telemetry?.seq !== undefined">
          <span class="mono">seq {{ shadow.telemetry.seq }}</span> · {{ fmtAgo(shadow.last_seen) }}
          <span v-if="shadow.lag_ms !== undefined" class="muted"> · 采集到云端订阅者 <span class="mono">{{ fmtMs(shadow.lag_ms) }}</span></span>
        </dd>
        <dd v-else class="faint">云端订阅者还没收到这台设备的遥测</dd>
        <template v-if="seqGap !== null && seqGap > 1">
          <dt>序号差</dt>
          <dd class="lagging">云端落后 <span class="mono">{{ seqGap }}</span> 条（断网时进离线缓存，恢复后补传）</dd>
        </template>
      </dl>
    </template>
  </div>
</template>

<style scoped>
.readings {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}
/* 每格只画右边和下边，再整体往右下挪 1px，被外框裁掉最外一圈，避免空格子露出底色 */
.reading {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 8px 10px;
  border-right: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  margin: 0 -1px -1px 0;
  min-width: 0;
}
.unit {
  margin-left: 4px;
}
.val b {
  font-size: var(--fs-lg);
  font-weight: 600;
}
.val.warn b {
  color: var(--warn);
}
.val.danger b {
  color: var(--danger);
}
.compare {
  padding-top: var(--sp-2);
  border-top: 1px dashed var(--border);
}
.lagging {
  color: var(--warn);
}
</style>
