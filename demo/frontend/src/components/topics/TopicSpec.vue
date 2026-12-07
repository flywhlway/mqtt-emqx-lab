<script setup lang="ts">
// 主题规范：层级示意 + 主题目录表（来自后端 meta.topic_catalog）。
import { ArrowDown, ArrowUp, Cloud } from 'lucide-vue-next'
import { computed } from 'vue'
import { useApp } from '@/stores/app'

const app = useApp()
const catalog = computed(() => app.meta?.topic_catalog ?? [])
const LEVELS = [
  { seg: 'iov', name: '业务域', desc: '车联网业务的根，和其他业务隔离' },
  { seg: 'v1', name: '版本', desc: '主题结构升级时并行跑两套' },
  { seg: '{tenant}', name: '租户', desc: '车企 / 运营方，ACL 和计费的边界' },
  { seg: '{kind}', name: '设备类型', desc: 'veh 车辆、pile 充电桩、sensor 传感器' },
  { seg: '{id}', name: '设备 ID', desc: '等于 Client ID 和用户名，ACL 按它限定' },
  { seg: 'up | down', name: '方向', desc: 'up 设备→云，down 云→设备', dir: true },
  { seg: '{channel}', name: '通道', desc: 'telemetry、status、cmd、reply…' },
]
const DIR = { up: ['上行', ArrowUp], down: ['下行', ArrowDown], cloud: ['云端', Cloud] } as const
/** 把模式拆成层，方向那一层单独着色 */
const parts = (pattern: string) => pattern.split('/').map((p) => ({ text: p, dir: p === 'up' ? 'up' : p === 'down' ? 'down' : '' }))
</script>

<template>
  <div class="col">
    <section class="panel">
      <div class="panel-head"><h2>主题层级</h2><span class="faint xs">从左到右，范围越来越小</span></div>
      <div class="panel-body col">
        <ol class="levels">
          <li v-for="(l, i) in LEVELS" :key="l.seg" :class="{ dir: l.dir }">
            <span class="seg-text mono">
              <template v-if="l.dir"><span class="up">up</span><span class="faint"> | </span><span class="down">down</span></template>
              <template v-else>{{ l.seg }}</template>
            </span>
            <span class="lv-name">第 {{ i + 1 }} 层 · {{ l.name }}</span>
            <span class="lv-desc faint xs">{{ l.desc }}</span>
          </li>
        </ol>
        <p class="note">
          <span>
            这样分层是为了让通配符和 ACL 都好写：设备只允许发布自己的 <code class="inline">iov/v1/+/+/{id}/up/#</code>、订阅自己的
            <code class="inline">…/down/#</code>；云端用 <code class="inline">iov/v1/+/+/+/up/#</code> 一条订阅收全部上行。
          </span>
        </p>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head"><h2>主题目录</h2><span class="faint xs">{{ catalog.length }} 类主题，来自后端的主题规范</span></div>
      <div v-if="!catalog.length" class="empty">正在读取主题规范…</div>
      <div v-else class="table-wrap">
        <table class="table">
          <thead><tr><th>主题模式</th><th>方向</th><th>QoS</th><th>保留</th><th>用途</th></tr></thead>
          <tbody>
            <tr v-for="t in catalog" :key="t.pattern">
              <td class="mono small pat">
                <template v-for="(p, i) in parts(t.pattern)" :key="i"><span v-if="i" class="faint">/</span><span :class="p.dir">{{ p.text }}</span></template>
              </td>
              <td>
                <span :class="['dirtag', t.dir]"><component :is="DIR[t.dir][1]" :size="13" aria-hidden="true" />{{ DIR[t.dir][0] }}</span>
              </td>
              <td><span class="mono small">{{ t.qos }}</span></td>
              <td><span :class="['badge', t.retain ? 'warn' : '']">{{ t.retain ? '保留' : '不保留' }}</span></td>
              <td class="desc">{{ t.desc }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.levels {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--sp-2);
}
.levels li {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px;
  border: 1px solid var(--border);
  border-top: 3px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  min-width: 0;
}
.levels li.dir {
  border-top-color: var(--accent);
}
.seg-text {
  font-size: var(--fs-md);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.lv-name {
  font-size: var(--fs-xs);
  color: var(--text-2);
  font-weight: 600;
}
.up {
  color: var(--up);
  font-weight: 600;
}
.down {
  color: var(--down);
  font-weight: 600;
}
.pat {
  white-space: nowrap;
}
.dirtag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-xs);
  font-weight: 600;
  white-space: nowrap;
}
.dirtag.up {
  color: var(--up);
}
.dirtag.down {
  color: var(--down);
}
.dirtag.cloud {
  color: var(--info);
}
.desc {
  min-width: 220px;
  color: var(--text-2);
}
@media (max-width: 1100px) {
  .levels {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (max-width: 560px) {
  .levels {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
