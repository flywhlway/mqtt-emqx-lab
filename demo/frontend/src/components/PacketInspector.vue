<script setup lang="ts">
// 报文解析器：左边是逐字段的解析结果，右边是原始字节。悬停或点选字段，对应字节会高亮。
import { computed, ref, watch } from 'vue'
import { fmtTime, prettyJson } from '@/lib/format'
import type { WirePacket } from '@/lib/mqttx'

const props = defineProps<{ packet: WirePacket | null }>()
const active = ref<number | null>(null)
watch(() => props.packet?.seq, () => (active.value = null))

const SECTION_LABEL = { fixed: '固定报头', variable: '可变报头', props: '属性', payload: '载荷' } as const

const byteSection = computed(() => {
  const p = props.packet
  if (!p) return []
  const map: string[] = new Array(p.bytes.length).fill('')
  for (const f of p.fields) for (let i = f.start; i < f.end && i < map.length; i++) if (!map[i]) map[i] = f.section
  return map
})
const hexRows = computed(() => {
  const p = props.packet
  if (!p) return []
  const rows: Array<{ offset: number; cells: Array<{ i: number; h: string; a: string }> }> = []
  const limit = Math.min(p.bytes.length, 1024)
  for (let o = 0; o < limit; o += 16) {
    const cells = []
    for (let i = o; i < Math.min(o + 16, limit); i++) {
      const b = p.bytes[i]
      cells.push({ i, h: b.toString(16).padStart(2, '0').toUpperCase(), a: b >= 32 && b < 127 ? String.fromCharCode(b) : '·' })
    }
    rows.push({ offset: o, cells })
  }
  return rows
})
const activeField = computed(() => (active.value === null ? null : props.packet?.fields[active.value] ?? null))
const inActive = (i: number) => !!activeField.value && i >= activeField.value.start && i < activeField.value.end
const payloadPretty = computed(() => (props.packet?.payloadText ? prettyJson(props.packet.payloadText) : ''))
function pickByte(i: number) {
  const idx = props.packet?.fields.findIndex((f) => i >= f.start && i < f.end) ?? -1
  active.value = idx >= 0 ? idx : null
}
</script>

<template>
  <div v-if="!packet" class="empty">在时序图或报文列表里选一个报文，查看它的逐字段解析和原始字节。</div>
  <div v-else class="insp">
    <div class="row-wrap head">
      <span class="badge" :class="packet.dir === 'out' ? 'accent' : 'warn'">{{ packet.dir === 'out' ? '客户端 → EMQX' : 'EMQX → 客户端' }}</span>
      <strong class="mono">{{ packet.type }}</strong>
      <span class="muted small">{{ packet.client }} · {{ fmtTime(packet.ts, true) }} · 共 {{ packet.bytes.length }} 字节</span>
      <span v-if="packet.error" class="badge danger">解析异常：{{ packet.error }}</span>
    </div>
    <div class="grid body">
      <div class="table-wrap">
        <table class="table fields">
          <thead><tr><th>区段</th><th>字段</th><th>值</th><th class="num">字节</th></tr></thead>
          <tbody>
            <tr v-for="(f, i) in packet.fields" :key="i" :class="{ selected: active === i }" tabindex="0"
              @mouseenter="active = i" @focus="active = i" @click="active = i">
              <td><span :class="['sec', f.section]">{{ SECTION_LABEL[f.section] }}</span></td>
              <td>{{ f.name }}</td>
              <td class="mono wrap-any val">{{ f.value }}<div v-if="f.note && active === i" class="faint xs note-line">{{ f.note }}</div></td>
              <td class="num mono faint">{{ f.start }}–{{ f.end - 1 }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="hexbox">
        <div class="row-wrap legend xs">
          <span v-for="(l, k) in SECTION_LABEL" :key="k" class="row"><i :class="['swatch', k]" />{{ l }}</span>
        </div>
        <div class="hex mono" role="img" aria-label="报文原始字节的十六进制视图">
          <div v-for="r in hexRows" :key="r.offset" class="hex-row">
            <span class="off">{{ r.offset.toString(16).padStart(4, '0') }}</span>
            <span class="bytes">
              <span v-for="c in r.cells" :key="c.i" :class="['b', byteSection[c.i], { on: inActive(c.i) }]" @mouseenter="pickByte(c.i)">{{ c.h }}</span>
            </span>
            <span class="ascii">
              <span v-for="c in r.cells" :key="c.i" :class="{ on: inActive(c.i) }">{{ c.a }}</span>
            </span>
          </div>
          <div v-if="packet.bytes.length > 1024" class="faint xs">仅显示前 1024 字节</div>
        </div>
        <pre v-if="payloadPretty" class="code wrap payload">{{ payloadPretty }}</pre>
      </div>
    </div>
  </div>
</template>

<style scoped>
.insp {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  min-width: 0;
}
.body {
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  align-items: start;
}
@media (max-width: 900px) {
  .body {
    grid-template-columns: minmax(0, 1fr);
  }
}
.fields td {
  padding: 5px 10px;
  cursor: default;
}
.fields td.num,
.fields td:nth-child(2) {
  white-space: nowrap;
}
.val {
  max-width: 320px;
}
.note-line {
  font-family: var(--font-sans);
  margin-top: 2px;
}
.sec {
  font-size: var(--fs-xs);
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
}
.sec.fixed, .swatch.fixed, .b.fixed { background: var(--info-soft); }
.sec.variable, .swatch.variable, .b.variable { background: var(--accent-soft); }
.sec.props, .swatch.props, .b.props { background: var(--qos2-soft); }
.sec.payload, .swatch.payload, .b.payload { background: var(--warn-soft); }
.sec.fixed { color: var(--info); }
.sec.variable { color: var(--accent); }
.sec.props { color: var(--qos2); }
.sec.payload { color: var(--warn); }
.swatch {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  display: inline-block;
}
.hexbox {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  min-width: 0;
}
.legend {
  color: var(--text-2);
  gap: var(--sp-3);
}
.hex {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  font-size: 11.5px;
  line-height: 1.75;
  overflow-x: auto;
  max-height: 300px;
}
.hex-row {
  display: flex;
  gap: 12px;
  white-space: nowrap;
}
.off {
  color: var(--text-3);
}
.bytes {
  display: inline-grid;
  grid-template-columns: repeat(16, 2.1ch);
  gap: 0 3px;
}
.b {
  text-align: center;
  border-radius: 2px;
}
.b.on {
  outline: 1.5px solid var(--text);
  outline-offset: -1px;
}
.ascii {
  color: var(--text-3);
  letter-spacing: 0.5px;
}
.ascii .on {
  color: var(--text);
  background: var(--surface-3);
}
.payload {
  max-height: 220px;
  overflow: auto;
}
</style>
