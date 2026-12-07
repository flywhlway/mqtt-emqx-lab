import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

// 路由元信息里的 title / lead 会显示在顶栏；icon 是 lucide 图标名，在 App.vue 里映射
export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'dashboard', component: () => import('./views/DashboardView.vue'), meta: { title: '总览大屏', nav: '总览', icon: 'dashboard' } },
  { path: '/devices', name: 'devices', component: () => import('./views/DevicesView.vue'), meta: { title: '设备模拟器', nav: '设备', icon: 'car' } },
  { path: '/client', name: 'client', component: () => import('./views/ClientView.vue'), meta: { title: 'MQTT 客户端', nav: '客户端', icon: 'client' } },
  { path: '/topics', name: 'topics', component: () => import('./views/TopicsView.vue'), meta: { title: '主题与订阅', nav: '主题', icon: 'topics' } },
  { path: '/labs/:id?', name: 'labs', component: () => import('./views/LabsView.vue'), meta: { title: '分步实验', nav: '实验', icon: 'labs' } },
  { path: '/pipeline', name: 'pipeline', component: () => import('./views/PipelineView.vue'), meta: { title: '规则引擎与数据管道', nav: '管道', icon: 'pipeline' } },
  { path: '/topology', name: 'topology', component: () => import('./views/TopologyView.vue'), meta: { title: '架构拓扑', nav: '拓扑', icon: 'topology' } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})
