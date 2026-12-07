import '@fontsource-variable/jetbrains-mono'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router'
import './styles/base.css'

createApp(App).use(createPinia()).use(router).mount('#app')

// 开发模式下把客户端封装挂到 window，便于在控制台里手动试验
if (import.meta.env.DEV) {
  import('./lib/mqttx').then((m) => ((window as unknown as Record<string, unknown>).__mqttlab = m))
}
