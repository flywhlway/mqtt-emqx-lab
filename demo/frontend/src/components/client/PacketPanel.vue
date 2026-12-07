<script setup lang="ts">
// 报文面板：时序图 / 紧凑表格两种视图 + 逐字段解析。数据是 WebSocket 上真实收发的字节。
import { Trash2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import PacketInspector from '@/components/PacketInspector.vue'
import PacketSequence from '@/components/PacketSequence.vue'
import { fmtTime } from '@/lib/format'
import type { WirePacket } from '@/lib/mqttx'
import { clearPackets, packets, PARTICIPANT, selectedPacket } from './session'

const view = ref<'seq' | 'table'>('seq')
const hidePing = ref(false)
const TABLE_CAP = 300

const visible = computed(() => (hidePing.value ? packets.value.filter((p) => p.type !== 'PINGREQ' && p.type !== 'PINGRESP') : packets.value))
const tableRows = computed(() => visible.value.slice(-TABLE_CAP).reverse())
const stats = computed(() => {
  let out = 0
  let inn = 0
  let bo = 0
  let bi = 0
  for (const p of packets.value) {
    if (p.dir === 'out') {
      out++
      bo += p.bytes.length
    } else {
      inn++
      bi += p.bytes.length
    }
  }
  return { out, inn, bo, bi }
})
const select = (p: WirePacket) => (selectedPacket.value = p)
function tone(p: WirePacket) {
  if ((p.reasonCode ?? 0) >= 0x80) return 'danger'
  if (p.type === 'PUBLISH') return `qos${p.qos ?? 0}`
  if (p.type === 'PUBACK') return 'qos1'
  if (['PUBREC', 'PUBREL', 'PUBCOMP'].includes(p.type)) return 'qos2'
  return ''
}
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>报文</h2>
      <span class="faint xs mono stats">发 {{ stats.out }} / {{ stats.bo }} B · 收 {{ stats.inn }} / {{ stats.bi }} B</span>
      <span class="spacer" />
      <div class="seg" role="group" aria-label="报文视图">
        <button :aria-pressed="view === 'seq'" @click="view = 'seq'">时序图</button>
        <button :aria-pressed="view === 'table'" @click="view = 'table'">表格</button>
      </div>
    </div>
    <div class="tools row-wrap">
      <label class="check"><input v-model="hidePing" type="checkbox" />隐藏心跳（PINGREQ / PINGRESP）</label>
      <span class="spacer" />
      <button class="btn btn-ghost btn-sm" :disabled="packets.length === 0" @click="clearPackets()"><Trash2 aria-hidden="true" />清空</button>
    </div>

    <PacketSequence v-if="view === 'seq'" :packets="packets" :participants="[PARTICIPANT]" :selected="selectedPacket?.seq ?? null" :hide-ping="hidePing"
      :height="340" @select="select" />
    <div v-else class="table-wrap tbl scroll-y">
      <div v-if="tableRows.length === 0" class="empty">还没有报文。</div>
      <table v-else class="table">
        <thead><tr><th>时间</th><th>方向</th><th>类型</th><th class="num">标识符</th><th>摘要</th><th class="num">字节</th></tr></thead>
        <tbody>
          <tr v-for="p in tableRows" :key="p.seq" :class="{ selected: p.seq === selectedPacket?.seq }" tabindex="0" @click="select(p)" @keydown.enter="select(p)">
            <td class="mono xs faint">{{ fmtTime(p.ts, true) }}</td>
            <td><span :class="['dir', p.dir]">{{ p.dir === 'out' ? '发出 →' : '← 收到' }}</span></td>
            <td><span :class="['badge mono', tone(p)]">{{ p.type }}</span><span v-if="p.dup" class="badge danger dupb">DUP</span></td>
            <td class="num mono xs">{{ p.packetId ?? '' }}</td>
            <td class="mono xs sum">{{ p.summary }}</td>
            <td class="num mono xs">{{ p.bytes.length }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="insp">
      <PacketInspector :packet="selectedPacket" />
    </div>
  </section>
</template>

<style scoped>
.panel-head {
  flex-wrap: wrap;
}
.tools {
  padding: 6px var(--sp-4);
  border-bottom: 1px solid var(--border);
}
.tbl {
  max-height: 340px;
}
.tbl tr {
  cursor: pointer;
}
.tbl td {
  padding: 5px 10px;
  white-space: nowrap;
}
.sum {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dir {
  font-size: var(--fs-xs);
  white-space: nowrap;
}
.dir.out {
  color: var(--up);
}
.dir.in {
  color: var(--down);
}
.dupb {
  margin-left: 4px;
}
.insp {
  border-top: 1px solid var(--border);
  padding: var(--sp-3) var(--sp-4);
}
/* 三栏布局下面板较窄，解析表和十六进制上下排 */
.insp :deep(.body) {
  grid-template-columns: minmax(0, 1fr);
}
@media (max-width: 480px) {
  .stats {
    display: none;
  }
}
</style>
