<script setup lang="ts">
// TLS 握手检查：四个按钮分别让后端用不同的证书组合去连 EMQX 的 8883 端口，展示真实握手结果。
import { Loader, Lock, ShieldAlert, ShieldCheck } from 'lucide-vue-next'
import { reactive } from 'vue'
import { api } from '@/lib/api'
import { fmtMs } from '@/lib/format'

const MODES = [
  { mode: 'one_way', label: '单向认证', desc: '客户端校验服务端证书，自己不出示证书' },
  { mode: 'mutual', label: '双向认证（mTLS）', desc: '客户端出示实验 CA 签发的设备证书' },
  { mode: 'untrusted_ca', label: '客户端不信任 CA', desc: '客户端的信任库里没有签发服务端证书的 CA' },
  { mode: 'rogue_client_cert', label: '伪造的客户端证书', desc: '客户端证书不是实验 CA 签发的' },
] as const
const state = reactive<Record<string, { loading: boolean; data: any | null; error: string }>>(
  Object.fromEntries(MODES.map((m) => [m.mode, { loading: false, data: null, error: '' }])),
)

async function run(mode: string) {
  const s = state[mode]
  s.loading = true
  s.error = ''
  try {
    s.data = await api.tlsCheck(mode)
  } catch (e) {
    s.error = `检查没有执行成功：${e instanceof Error ? e.message : String(e)}。请确认后端在运行后重试。`
  } finally {
    s.loading = false
  }
}
const subject = (o: Record<string, string> | undefined) => (o ? Object.entries(o).map(([k, v]) => `${k}=${v}`).join(', ') : '—')
</script>

<template>
  <section class="panel">
    <div class="panel-head"><Lock :size="16" aria-hidden="true" /><h2>TLS 握手检查</h2><span class="faint xs">由后端发起真实握手，目标是 EMQX 的 TLS 监听</span></div>
    <div class="panel-body grid cols-2">
      <div v-for="m in MODES" :key="m.mode" class="tls">
        <div class="row">
          <strong class="small">{{ m.label }}</strong>
          <span class="spacer" />
          <button class="btn btn-sm" :disabled="state[m.mode].loading" @click="run(m.mode)">
            <Loader v-if="state[m.mode].loading" class="spin" aria-hidden="true" />{{ state[m.mode].loading ? '握手中…' : state[m.mode].data ? '再试一次' : '发起握手' }}
          </button>
        </div>
        <p class="faint xs">{{ m.desc }}</p>
        <div v-if="state[m.mode].error" class="note danger">{{ state[m.mode].error }}</div>
        <template v-else-if="state[m.mode].data">
          <div class="row-wrap">
            <span :class="['badge', state[m.mode].data.ok ? 'ok' : 'danger']">
              <component :is="state[m.mode].data.ok ? ShieldCheck : ShieldAlert" :size="12" aria-hidden="true" />{{ state[m.mode].data.ok ? '握手成功' : '握手失败' }}
            </span>
            <span class="faint xs mono">{{ fmtMs(state[m.mode].data.elapsed_ms) }} · {{ state[m.mode].data.target }}</span>
          </div>
          <dl v-if="state[m.mode].data.ok" class="kv">
            <dt>协议版本</dt><dd class="mono">{{ state[m.mode].data.tls_version }}</dd>
            <dt>加密套件</dt><dd class="mono">{{ state[m.mode].data.cipher }}</dd>
            <dt>服务端证书主体</dt><dd class="mono xs">{{ subject(state[m.mode].data.server_subject) }}</dd>
            <dt>签发者</dt><dd class="mono xs">{{ subject(state[m.mode].data.server_issuer) }}</dd>
            <dt>有效期至</dt><dd class="mono xs">{{ state[m.mode].data.server_not_after }}</dd>
            <template v-if="state[m.mode].data.client_cert_cn"><dt>客户端证书 CN</dt><dd class="mono">{{ state[m.mode].data.client_cert_cn }}</dd></template>
            <dt>MQTT 验证</dt><dd>{{ state[m.mode].data.mqtt }}</dd>
          </dl>
          <dl v-else class="kv">
            <template v-if="state[m.mode].data.client_cert_cn"><dt>客户端证书</dt><dd class="mono xs">{{ state[m.mode].data.client_cert_cn }}</dd></template>
            <dt>失败原因</dt><dd class="mono xs">{{ state[m.mode].data.error }}</dd>
            <dt>解释</dt><dd>{{ state[m.mode].data.explain }}</dd>
          </dl>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tls {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: var(--sp-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  min-width: 0;
}
.kv {
  font-size: var(--fs-xs);
  gap: 3px 10px;
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 1280px) {
  .cols-2 {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
