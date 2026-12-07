<script setup lang="ts">
// 应用外壳：桌面端左侧导航 + 顶栏，手机端顶栏 + 底部标签栏。
import { Car, ExternalLink, FlaskConical, LayoutDashboard, ListTree, Menu, MessagesSquare, Moon, Sun, Waypoints, Workflow, X } from 'lucide-vue-next'
import { computed, onMounted, ref, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import { fmtNum } from '@/lib/format'
import { routes } from '@/router'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'

const app = useApp()
const live = useLive()
const route = useRoute()
const moreOpen = ref(false)

const ICONS: Record<string, Component> = {
  dashboard: LayoutDashboard, car: Car, client: MessagesSquare, topics: ListTree, labs: FlaskConical, pipeline: Workflow, topology: Waypoints,
}
const nav = routes.filter((r) => r.meta?.nav).map((r) => ({
  path: r.path.replace('/:id?', ''), name: r.name as string, label: r.meta!.nav as string, title: r.meta!.title as string, icon: ICONS[r.meta!.icon as string],
}))
const primary = nav.filter((n) => ['dashboard', 'devices', 'client', 'labs'].includes(n.name))
const secondary = nav.filter((n) => !primary.includes(n))
const isActive = (name: string) => route.name === name
const moreActive = computed(() => secondary.some((n) => isActive(n.name)))

onMounted(() => {
  live.connect()
  app.loadMeta().catch(() => app.toast('后端暂时连不上，稍后会自动重试', 'warn'))
})
watch(() => route.fullPath, () => (moreOpen.value = false))
</script>

<template>
  <a class="skip" href="#main">跳到主要内容</a>
  <div class="shell">
    <aside class="sidebar" aria-label="主导航">
      <RouterLink to="/" class="brand">
        <img src="/favicon.svg" alt="" width="26" height="26" />
        <div>
          <div class="brand-name">MQTT Lab</div>
          <div class="brand-sub">车联网消息实验台</div>
        </div>
      </RouterLink>
      <nav class="nav">
        <RouterLink v-for="n in nav" :key="n.name" :to="n.path" :class="['nav-item', { active: isActive(n.name) }]"
          :aria-current="isActive(n.name) ? 'page' : undefined">
          <component :is="n.icon" :size="17" aria-hidden="true" />
          <span>{{ n.title }}</span>
        </RouterLink>
      </nav>
      <div class="side-foot">
        <a v-if="app.meta" class="ext" :href="app.meta.urls.emqx_dashboard" target="_blank" rel="noopener">
          <ExternalLink :size="13" aria-hidden="true" />EMQX Dashboard
        </a>
        <a v-if="app.meta" class="ext" :href="app.meta.urls.flink_ui" target="_blank" rel="noopener">
          <ExternalLink :size="13" aria-hidden="true" />Flink Web UI
        </a>
        <div class="foot-note">EMQX 6.3 · Kafka 4.3 · Flink 2.2 · ClickHouse 26.8</div>
      </div>
    </aside>

    <div class="main-col">
      <header class="topbar">
        <RouterLink to="/" class="brand-mini" aria-label="回到总览"><img src="/favicon.svg" alt="" width="24" height="24" /></RouterLink>
        <h1 class="top-title truncate">{{ route.meta.title }}</h1>
        <div class="spacer" />
        <div class="vitals" aria-live="off">
          <span class="vital" :title="live.connected ? '实时通道已连接' : '实时通道断开，正在重连'">
            <i :class="['dot', live.connected ? 'live' : 'danger']" /><span class="vital-label">{{ live.connected ? '实时' : '离线' }}</span>
          </span>
          <span class="vital hide-sm"><span class="vital-label">在线设备</span><b class="mono">{{ live.fleet ? `${live.fleet.states.online ?? 0}/${live.fleet.total}` : '—' }}</b></span>
          <span class="vital hide-sm"><span class="vital-label">上行</span><b class="mono">{{ fmtNum(live.cloud.rate_in, 1) }}</b><span class="vital-unit">条/秒</span></span>
          <span class="vital hide-md"><span class="vital-label">EMQX 连接</span><b class="mono">{{ fmtNum(live.emqx.live_connections) }}</b></span>
        </div>
        <button class="btn btn-ghost btn-icon" :aria-label="app.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'" @click="app.toggleTheme()">
          <Sun v-if="app.theme === 'dark'" aria-hidden="true" /><Moon v-else aria-hidden="true" />
        </button>
      </header>
      <main id="main" tabindex="-1">
        <RouterView v-slot="{ Component: View }">
          <KeepAlive :include="['ClientView', 'LabsView']">
            <component :is="View" />
          </KeepAlive>
        </RouterView>
      </main>
    </div>

    <nav class="tabbar" aria-label="主导航">
      <RouterLink v-for="n in primary" :key="n.name" :to="n.path" :class="['tab', { active: isActive(n.name) }]"
        :aria-current="isActive(n.name) ? 'page' : undefined">
        <component :is="n.icon" :size="20" aria-hidden="true" /><span>{{ n.label }}</span>
      </RouterLink>
      <button :class="['tab', { active: moreActive || moreOpen }]" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">
        <component :is="moreOpen ? X : Menu" :size="20" aria-hidden="true" /><span>更多</span>
      </button>
    </nav>
    <div v-if="moreOpen" class="sheet-mask" @click="moreOpen = false" />
    <div v-if="moreOpen" class="sheet" role="dialog" aria-label="更多页面">
      <RouterLink v-for="n in secondary" :key="n.name" :to="n.path" :class="['sheet-item', { active: isActive(n.name) }]">
        <component :is="n.icon" :size="18" aria-hidden="true" />{{ n.title }}
      </RouterLink>
      <a v-if="app.meta" class="sheet-item" :href="app.meta.urls.emqx_dashboard" target="_blank" rel="noopener"><ExternalLink :size="18" aria-hidden="true" />EMQX Dashboard</a>
      <a v-if="app.meta" class="sheet-item" :href="app.meta.urls.flink_ui" target="_blank" rel="noopener"><ExternalLink :size="18" aria-hidden="true" />Flink Web UI</a>
    </div>
  </div>

  <div class="toasts" aria-live="polite">
    <div v-for="t in app.toasts" :key="t.id" :class="['toast', t.tone]">{{ t.text }}</div>
  </div>
</template>

<style scoped>
.skip {
  position: absolute;
  left: -999px;
  top: 8px;
  z-index: 100;
  background: var(--accent);
  color: var(--on-accent);
  padding: 6px 12px;
  border-radius: var(--radius-sm);
}
.skip:focus {
  left: 8px;
}
.shell {
  display: flex;
  min-height: 100dvh;
}
.sidebar {
  width: var(--sidebar-w);
  flex: none;
  position: sticky;
  top: 0;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-right: 1px solid var(--border);
  padding: var(--sp-3);
  gap: var(--sp-3);
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px 10px;
  color: var(--text);
  text-decoration: none;
}
.brand-name {
  font-family: var(--font-mono);
  font-weight: 700;
  font-size: 15px;
  letter-spacing: -0.01em;
  line-height: 1.2;
}
.brand-sub {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  font-size: var(--fs-sm);
  font-weight: 550;
  text-decoration: none;
}
.nav-item:hover {
  background: var(--surface-2);
  color: var(--text);
}
.nav-item.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 650;
}
.side-foot {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
}
.ext {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-xs);
  color: var(--text-2);
}
.foot-note {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-3);
  line-height: 1.5;
  margin-top: 4px;
}
.main-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  height: var(--topbar-h);
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: 0 var(--sp-5);
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--border);
}
.brand-mini {
  display: none;
}
.top-title {
  font-size: var(--fs-lg);
  font-weight: 650;
}
.vitals {
  display: flex;
  align-items: center;
  gap: var(--sp-4);
  font-size: var(--fs-sm);
}
.vital {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  white-space: nowrap;
}
.vital .dot {
  align-self: center;
}
.vital-label {
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.vital-unit {
  color: var(--text-3);
  font-size: var(--fs-xs);
}
main {
  flex: 1;
  min-width: 0;
  outline: none;
}
.tabbar,
.sheet,
.sheet-mask {
  display: none;
}
.toasts {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: min(420px, calc(100vw - 32px));
}
.toast {
  padding: 10px 14px;
  border-radius: var(--radius);
  background: var(--surface-3);
  border: 1px solid color-mix(in srgb, var(--info) 55%, var(--border-strong));
  box-shadow: var(--shadow-pop);
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
  animation: fade-in var(--dur) var(--ease-out);
}
.toast.ok { border-color: color-mix(in srgb, var(--ok) 55%, var(--border-strong)); }
.toast.warn { border-color: color-mix(in srgb, var(--warn) 55%, var(--border-strong)); }
.toast.danger { border-color: color-mix(in srgb, var(--danger) 55%, var(--border-strong)); }

@media (max-width: 1180px) {
  .hide-md { display: none; }
}
@media (max-width: 1023px) {
  .sidebar { display: none; }
  .brand-mini { display: inline-flex; }
  .topbar {
    padding: 0 max(12px, env(safe-area-inset-right, 0px)) 0 max(12px, env(safe-area-inset-left, 0px));
    top: env(safe-area-inset-top, 0px);
  }
  main { padding-bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px)); }
  .tabbar {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    height: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px));
    padding-bottom: env(safe-area-inset-bottom, 0px);
    background: var(--surface);
    border-top: 1px solid var(--border);
  }
  .tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border: none;
    background: transparent;
    color: var(--text-3);
    font-size: 11px;
    font-weight: 550;
    text-decoration: none;
    cursor: pointer;
    min-height: 48px;
  }
  .tab.active { color: var(--accent); }
  .sheet-mask {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 28;
    background: var(--overlay);
  }
  .sheet {
    display: flex;
    flex-direction: column;
    position: fixed;
    left: 8px;
    right: 8px;
    bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px) + 8px);
    z-index: 29;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
    padding: 6px;
  }
  .sheet-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    min-height: 48px;
    border-radius: var(--radius);
    color: var(--text);
    text-decoration: none;
    font-weight: 550;
  }
  .sheet-item.active { background: var(--accent-soft); color: var(--accent); }
  .toasts { bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px) + 12px); }
}
@media (max-width: 720px) {
  .hide-sm { display: none; }
  .top-title { font-size: var(--fs-md); }
}
</style>
