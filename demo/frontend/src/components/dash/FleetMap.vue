<script setup lang="ts">
// 车队态势图：内联 SVG 示意地图。环线来自 meta.routes，车辆位置取云端订阅者收到的最新遥测（不是模拟器内部状态）。
// 画布以 CSS 像素为单位（viewBox 跟随容器宽度），这样点位、文字、点击热区在手机上不会被缩小。
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

export interface MapVehicle {
  id: string
  name: string
  lat: number
  lon: number
  status: 'online' | 'offline' | 'alert'
  /** 所在环线名，用来决定标签朝环线外侧摆 */
  route?: string
}
const props = defineProps<{ routes: Record<string, Array<[number, number]>>; vehicles: MapVehicle[]; selectedId: string }>()
const emit = defineEmits<{ select: [id: string] }>()

const box = ref<HTMLDivElement>()
const width = ref(720)
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(([e]) => (width.value = Math.max(280, Math.round(e.contentRect.width))))
  ro.observe(box.value!)
})
onBeforeUnmount(() => ro?.disconnect())

const PAD = { l: 38, r: 22, t: 20, b: 26 }
const bounds = computed(() => {
  const pts = Object.values(props.routes).flat()
  if (!pts.length) return { latMin: 31.16, latMax: 31.31, lonMin: 121.32, lonMax: 121.64 }
  const lats = pts.map((p) => p[0])
  const lons = pts.map((p) => p[1])
  const dLat = (Math.max(...lats) - Math.min(...lats)) * 0.06
  const dLon = (Math.max(...lons) - Math.min(...lons)) * 0.09 // 左右多留一点，给朝外摆的车牌标签腾地方
  return { latMin: Math.min(...lats) - dLat, latMax: Math.max(...lats) + dLat, lonMin: Math.min(...lons) - dLon, lonMax: Math.max(...lons) + dLon }
})
/** 高度按真实经纬比例算（经度方向乘 cos 纬度），太扁时放宽到至少 280px——这是示意图，不追求等比 */
const height = computed(() => {
  const b = bounds.value
  const aspect = ((b.lonMax - b.lonMin) * Math.cos(((b.latMin + b.latMax) / 2) * Math.PI / 180)) / (b.latMax - b.latMin)
  return Math.round(Math.min(480, Math.max(280, (width.value - PAD.l - PAD.r) / aspect + PAD.t + PAD.b)))
})
const px = (lon: number) => PAD.l + ((lon - bounds.value.lonMin) / (bounds.value.lonMax - bounds.value.lonMin)) * (width.value - PAD.l - PAD.r)
const py = (lat: number) => PAD.t + ((bounds.value.latMax - lat) / (bounds.value.latMax - bounds.value.latMin)) * (height.value - PAD.t - PAD.b)

const routeShapes = computed(() => Object.entries(props.routes).map(([name, pts]) => ({
  name,
  points: pts.map((p) => `${px(p[1]).toFixed(1)},${py(p[0]).toFixed(1)}`).join(' '),
  cx: pts.reduce((s, p) => s + px(p[1]), 0) / pts.length,
  cy: pts.reduce((s, p) => s + py(p[0]), 0) / pts.length,
})))
const grid = computed(() => {
  const b = bounds.value
  const step = 0.05
  const lons: number[] = []
  const lats: number[] = []
  for (let v = Math.ceil(b.lonMin / step) * step; v <= b.lonMax; v += step) lons.push(+v.toFixed(2))
  for (let v = Math.ceil(b.latMin / step) * step; v <= b.latMax; v += step) lats.push(+v.toFixed(2))
  // 窄屏时经线标签隔一个显示，免得挤在一起
  const skip = width.value < 520 ? 2 : 1
  return { lons: lons.map((v, i) => ({ v, x: px(v), label: i % skip === 0 })), lats: lats.map((v) => ({ v, y: py(v) })) }
})
const marks = computed(() => {
  const centers = Object.fromEntries(routeShapes.value.map((r) => [r.name, r.cx]))
  const list = props.vehicles.map((v) => {
    const x = px(v.lon)
    // 标签朝环线外侧放，免得压住环线名；贴近画布边缘时强制朝里
    let left = v.route && centers[v.route] !== undefined ? x < centers[v.route] : false
    if (x > width.value - 92) left = true
    if (x < 96) left = false
    return { ...v, x, y: py(v.lat), left, dy: 4 }
  })
  // 两辆车靠得很近时，把后一个标签往下错开一行
  const sorted = [...list].sort((a, b) => a.y - b.y)
  for (let i = 1; i < sorted.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = sorted[j]
      const b = sorted[i]
      if (a.left === b.left && Math.abs(a.x - b.x) < 84 && Math.abs(b.y + b.dy - (a.y + a.dy)) < 13) b.dy = a.y + a.dy + 13 - b.y
    }
  }
  return list
})
const STATUS_TEXT = { online: '在线', offline: '离线', alert: '告警中' }
</script>

<template>
  <div ref="box" class="map">
    <svg :viewBox="`0 0 ${width} ${height}`" :width="width" :height="height" role="group" aria-label="车队态势示意图">
      <g class="grid">
        <template v-for="g in grid.lons" :key="`x${g.v}`">
          <line :x1="g.x" :x2="g.x" :y1="PAD.t" :y2="height - PAD.b" />
          <text v-if="g.label" :x="g.x" :y="height - 9" text-anchor="middle">{{ g.v.toFixed(2) }}°E</text>
        </template>
        <template v-for="g in grid.lats" :key="`y${g.v}`">
          <line :x1="PAD.l" :x2="width - PAD.r" :y1="g.y" :y2="g.y" />
          <text :x="PAD.l - 5" :y="g.y + 3" text-anchor="end">{{ g.v.toFixed(2) }}</text>
        </template>
      </g>
      <g v-for="r in routeShapes" :key="r.name" class="route">
        <polygon :points="r.points" />
        <text :x="r.cx" :y="r.cy + 4" text-anchor="middle">{{ r.name }}环线</text>
      </g>
      <g v-for="m in marks" :key="m.id" :class="['veh', m.status, { sel: m.id === selectedId }]" :style="{ transform: `translate(${m.x}px, ${m.y}px)` }"
        role="button" tabindex="0" :aria-label="`${m.name}，${STATUS_TEXT[m.status]}`" :aria-pressed="m.id === selectedId"
        @click="emit('select', m.id)" @keydown.enter.prevent="emit('select', m.id)" @keydown.space.prevent="emit('select', m.id)">
        <circle class="hit" r="22" />
        <circle v-if="m.id === selectedId" class="sel-ring" r="12" />
        <circle v-if="m.status === 'alert'" class="pulse" r="7" />
        <circle class="dot-mark" :r="m.status === 'offline' ? 5 : 6" />
        <path v-if="m.status === 'alert'" class="bang" d="M0,-3.2 V0.6 M0,2.8 V3" />
        <text :x="m.left ? -12 : 12" :y="m.dy" :text-anchor="m.left ? 'end' : 'start'">{{ m.name }}</text>
      </g>
    </svg>
    <div v-if="!vehicles.length" class="map-empty xs muted">云端还没收到任何车辆的位置。</div>
  </div>
</template>

<style scoped>
.map {
  position: relative;
  width: 100%;
  min-width: 0;
  overflow: hidden;
}
svg {
  display: block;
  max-width: 100%;
}
.grid line {
  stroke: var(--grid-line);
  stroke-width: 1;
}
.grid text {
  fill: var(--text-3);
  font-family: var(--font-mono);
  font-size: 10px;
}
.route polygon {
  fill: none;
  stroke: var(--border-strong);
  stroke-width: 2;
  stroke-linejoin: round;
}
.route text {
  fill: var(--text-3);
  font-size: 11px;
}
.veh {
  cursor: pointer;
  transition: transform 1s linear;
  outline: none;
}
.veh .hit {
  fill: transparent;
}
.veh text {
  fill: var(--text);
  font-size: 11px;
  font-weight: 600;
  paint-order: stroke;
  stroke: var(--surface);
  stroke-width: 3px;
  stroke-linejoin: round;
}
.veh.online .dot-mark {
  fill: var(--ok);
  stroke: var(--surface);
  stroke-width: 1.5;
}
/* 离线：空心圆；告警：红色实心加感叹号——形状也不同，不只靠颜色 */
.veh.offline .dot-mark {
  fill: var(--surface);
  stroke: var(--text-3);
  stroke-width: 2;
  stroke-dasharray: 3 2;
}
.veh.offline text {
  fill: var(--text-3);
}
.veh.alert .dot-mark {
  fill: var(--danger);
  stroke: var(--surface);
  stroke-width: 1.5;
}
.veh.alert text {
  fill: var(--danger);
}
.bang {
  stroke: var(--surface);
  stroke-width: 1.6;
  stroke-linecap: round;
}
.pulse {
  fill: none;
  stroke: var(--danger);
  stroke-width: 1.5;
  animation: ring 1.6s ease-out infinite;
}
@keyframes ring {
  to {
    r: 16px;
    opacity: 0;
  }
}
.sel-ring {
  fill: var(--accent-soft);
  stroke: var(--accent);
  stroke-width: 1.5;
}
.veh:focus-visible .hit {
  stroke: var(--accent);
  stroke-width: 2;
}
.map-empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
