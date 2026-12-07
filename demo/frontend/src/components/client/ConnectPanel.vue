<script setup lang="ts">
// 连接面板：未连接时是参数表单，连接后变成连接摘要 + CONNACK 详情 + 链路故障开关。
import { Dices, Plug, PlugZap, Scissors, Unplug } from 'lucide-vue-next'
import { computed } from 'vue'
import { api } from '@/lib/api'
import { useApp } from '@/stores/app'
import { useLive } from '@/stores/live'
import { buildUrl, busy, chaosKey, client, connect, connectError, connected, destroy, disconnect, form, locked, newClientId, state } from './session'

const app = useApp()
const live = useLive()

const url = computed(() => (app.meta ? buildUrl(app.meta.urls) : '读取中…'))
const v5 = computed(() => form.version === 5)
const accountNote = computed(() => (form.account === 'custom' ? '手动填写用户名和密码，例如设备账号（用户名就是设备 ID）。' : app.meta?.credentials[form.account]?.note ?? ''))
const STATE_TEXT: Record<string, [string, string]> = {
  idle: ['未连接', ''], connecting: ['连接中', 'info'], connected: ['已连接', 'ok'], reconnecting: ['重连中', 'warn'], closed: ['已断开', ''], error: ['连接出错', 'danger'],
}
const stateText = computed(() => STATE_TEXT[state.value] ?? STATE_TEXT.idle)
const connack = computed(() => client.value?.connack.value ?? null)
const connackProps = computed(() => Object.entries(connack.value?.properties ?? {}).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]))
const opts = computed(() => client.value?.opts)
const viaChaos = computed(() => form.link === 'chaos')
const policy = computed(() => live.chaos.policies[chaosKey.value] ?? null)

async function togglePolicy(kind: 'drop_s2c' | 'delay') {
  const p = policy.value
  const next = {
    drop_s2c: kind === 'drop_s2c' ? !p?.drop_s2c : !!p?.drop_s2c,
    delay_ms: kind === 'delay' ? (p?.delay_ms ? 0 : 800) : p?.delay_ms ?? 0,
  }
  if (!next.drop_s2c && !next.delay_ms) await app.run(() => api.chaosClear(chaosKey.value), '已清除该链路的故障策略')
  else await app.run(() => api.chaosSet(chaosKey.value, next), kind === 'drop_s2c' ? (next.drop_s2c ? '下行黑洞已开启：EMQX 发来的数据都会被丢弃' : '下行黑洞已关闭') : next.delay_ms ? '已加 800 ms 时延' : '时延已关闭')
}
async function cut() {
  const r = await app.run(() => api.chaosCut(chaosKey.value))
  if (r) app.toast(r.links_cut ? `已掐断 ${r.links_cut} 条 TCP 连接，EMQX 会按异常掉线处理` : '这个链路键下当前没有连接', r.links_cut ? 'ok' : 'warn')
}
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>连接</h2>
      <span class="spacer" />
      <span :class="['badge', stateText[1]]"><i :class="['dot', stateText[1]]" />{{ stateText[0] }}</span>
    </div>

    <!-- 未连接：参数表单 -->
    <form v-if="!locked" class="panel-body col" @submit.prevent="connect()">
      <div class="field">
        <span class="field-label" id="cl-link">链路</span>
        <div class="seg" role="group" aria-labelledby="cl-link">
          <button type="button" :aria-pressed="form.link === 'direct'" @click="form.link = 'direct'">直连 EMQX</button>
          <button type="button" :aria-pressed="form.link === 'chaos'" @click="form.link = 'chaos'">经故障注入代理</button>
        </div>
      </div>
      <div v-if="viaChaos" class="field">
        <label for="cl-key">链路键</label>
        <input id="cl-key" v-model="form.linkKey" class="input mono" autocomplete="off" spellcheck="false" />
        <span class="hint">代理按链路键施加掐线、黑洞、时延。这条连接的键是 <span class="mono">{{ chaosKey }}</span></span>
      </div>
      <div class="url mono xs wrap-any" aria-label="连接地址">{{ url }}</div>

      <div class="field">
        <label for="cl-id">Client ID</label>
        <div class="row">
          <input id="cl-id" v-model="form.clientId" class="input mono" autocomplete="off" spellcheck="false" />
          <button type="button" class="btn btn-icon" aria-label="随机生成 Client ID" title="随机生成" @click="newClientId()"><Dices aria-hidden="true" /></button>
        </div>
      </div>

      <div class="field">
        <span class="field-label" id="cl-acc">账号</span>
        <div class="seg" role="group" aria-labelledby="cl-acc">
          <button type="button" :aria-pressed="form.account === 'lab'" @click="form.account = 'lab'">lab</button>
          <button type="button" :aria-pressed="form.account === 'guest'" @click="form.account = 'guest'">guest</button>
          <button type="button" :aria-pressed="form.account === 'custom'" @click="form.account = 'custom'">自定义</button>
        </div>
        <span class="hint">{{ accountNote }}</span>
      </div>
      <div v-if="form.account === 'custom'" class="grid cols-2 tight">
        <div class="field"><label for="cl-user">用户名</label><input id="cl-user" v-model="form.username" class="input mono" autocomplete="off" spellcheck="false" /></div>
        <div class="field"><label for="cl-pass">密码</label><input id="cl-pass" v-model="form.password" class="input mono" type="password" autocomplete="off" /></div>
      </div>

      <div class="grid two tight">
        <div class="field">
          <span class="field-label" id="cl-ver">协议版本</span>
          <div class="seg" role="group" aria-labelledby="cl-ver">
            <button type="button" :aria-pressed="form.version === 5" @click="form.version = 5">5.0</button>
            <button type="button" :aria-pressed="form.version === 4" @click="form.version = 4">3.1.1</button>
          </div>
        </div>
        <div class="field">
          <label for="cl-ka">Keep Alive（秒）</label>
          <input id="cl-ka" v-model.number="form.keepalive" class="input mono" type="number" min="0" max="65535" inputmode="numeric" />
        </div>
        <div v-if="v5" class="field">
          <label for="cl-se">会话过期间隔（秒）</label>
          <input id="cl-se" v-model.number="form.sessionExpiry" class="input mono" type="number" min="0" inputmode="numeric" />
        </div>
        <div class="field">
          <label for="cl-rc">自动重连</label>
          <select id="cl-rc" v-model.number="form.reconnect" class="select">
            <option :value="0">不自动重连</option>
            <option :value="2000">掉线 2 秒后重连</option>
            <option :value="5000">掉线 5 秒后重连</option>
          </select>
        </div>
      </div>
      <label class="check">
        <input v-model="form.clean" type="checkbox" />{{ v5 ? 'Clean Start' : 'Clean Session' }}
        <span class="faint xs">{{ form.clean ? '丢弃旧会话，从空会话开始' : v5 ? '尝试恢复旧会话（配合会话过期间隔）' : '会话在断开后继续保留' }}</span>
      </label>

      <label class="check"><input v-model="form.willOn" type="checkbox" />设置遗嘱消息 <span class="faint xs">异常掉线时由 EMQX 代为发布</span></label>
      <div v-if="form.willOn" class="will col">
        <div class="field"><label for="cl-wt">遗嘱主题</label><input id="cl-wt" v-model="form.willTopic" class="input mono" autocomplete="off" spellcheck="false" /></div>
        <div class="field"><label for="cl-wp">遗嘱载荷</label><input id="cl-wp" v-model="form.willPayload" class="input mono" autocomplete="off" spellcheck="false" /></div>
        <div class="grid two tight">
          <div class="field">
            <label for="cl-wq">遗嘱 QoS</label>
            <select id="cl-wq" v-model.number="form.willQos" class="select"><option :value="0">0</option><option :value="1">1</option><option :value="2">2</option></select>
          </div>
          <div v-if="v5" class="field">
            <label for="cl-wd">遗嘱延迟（秒）</label>
            <input id="cl-wd" v-model.number="form.willDelay" class="input mono" type="number" min="0" inputmode="numeric" />
          </div>
        </div>
        <label class="check"><input v-model="form.willRetain" type="checkbox" />作为保留消息发布</label>
      </div>

      <div v-if="connectError" class="note danger" role="alert">{{ connectError }}</div>
      <button class="btn btn-primary" type="submit" :disabled="busy"><Plug aria-hidden="true" />连接</button>
    </form>

    <!-- 已连接 / 连接中：摘要 -->
    <div v-else class="panel-body col">
      <dl class="kv">
        <dt>地址</dt><dd class="mono xs">{{ opts?.url }}</dd>
        <dt>Client ID</dt><dd class="mono">{{ opts?.clientId }}</dd>
        <dt>账号</dt><dd class="mono">{{ opts?.username ?? '（匿名）' }}</dd>
        <dt>协议</dt><dd>MQTT {{ opts?.protocolVersion === 4 ? '3.1.1' : '5.0' }} · {{ opts?.protocolVersion === 4 ? 'Clean Session' : 'Clean Start' }}={{ opts?.clean ? 1 : 0 }} · Keep Alive {{ opts?.keepalive }}s</dd>
        <template v-if="opts?.protocolVersion !== 4"><dt>会话过期</dt><dd>{{ opts?.sessionExpiry ?? 0 }} 秒</dd></template>
        <template v-if="opts?.will"><dt>遗嘱</dt><dd class="mono xs">{{ opts.will.topic }} · QoS {{ opts.will.qos ?? 0 }}{{ opts.will.delay ? ` · 延迟 ${opts.will.delay}s` : '' }}</dd></template>
      </dl>

      <div v-if="connack" class="connack">
        <div class="row-wrap">
          <span class="label">CONNACK</span>
          <span :class="['badge', connack.reasonCode === 0 ? 'ok' : 'danger']">{{ opts?.protocolVersion === 4 ? '返回码' : '原因码' }} 0x{{ (connack.reasonCode ?? 0).toString(16).toUpperCase().padStart(2, '0') }} {{ connack.reasonText }}</span>
          <span :class="['badge', connack.sessionPresent ? 'info' : '']">Session Present={{ connack.sessionPresent ? 1 : 0 }}</span>
        </div>
        <p class="faint xs">{{ connack.sessionPresent ? 'EMQX 找到了这个 Client ID 之前的会话，订阅和排队消息都还在。' : '这是一个全新的会话。' }}</p>
        <dl v-if="connackProps.length" class="kv props">
          <template v-for="[k, v] in connackProps" :key="k"><dt>{{ k }}</dt><dd class="mono">{{ v }}</dd></template>
        </dl>
      </div>
      <div v-if="state === 'reconnecting'" class="note warn">连接已断开，正在按设定的间隔自动重连（第 {{ client?.reconnects.value }} 次）。</div>

      <div class="row-wrap">
        <button class="btn" :disabled="busy || !connected" @click="disconnect()"><Unplug aria-hidden="true" />正常断开</button>
        <button class="btn btn-danger" title="直接关闭底层连接，不发 DISCONNECT" @click="destroy()"><PlugZap aria-hidden="true" />强制断开</button>
      </div>
      <p class="faint xs">正常断开会发 DISCONNECT，遗嘱不触发；强制断开不发 DISCONNECT，EMQX 按异常掉线处理并发布遗嘱。</p>
    </div>

    <!-- 走代理时的链路故障开关 -->
    <div v-if="viaChaos" class="chaos">
      <div class="row-wrap">
        <span class="label">链路故障</span><span class="mono xs faint">{{ chaosKey }}</span>
        <span class="spacer" />
        <span v-if="policy" class="badge warn">生效中{{ policy.remaining_s ? ` · 剩 ${Math.ceil(policy.remaining_s)}s` : '' }}</span>
        <span v-else class="badge">无策略</span>
      </div>
      <div class="row-wrap">
        <button class="btn btn-sm" :class="{ 'btn-warn': policy?.drop_s2c }" :aria-pressed="!!policy?.drop_s2c" @click="togglePolicy('drop_s2c')">下行黑洞{{ policy?.drop_s2c ? '：开' : '' }}</button>
        <button class="btn btn-sm" :class="{ 'btn-warn': !!policy?.delay_ms }" :aria-pressed="!!policy?.delay_ms" @click="togglePolicy('delay')">时延 800 ms{{ policy?.delay_ms ? '：开' : '' }}</button>
        <button class="btn btn-sm btn-danger" @click="cut()"><Scissors aria-hidden="true" />掐线</button>
      </div>
      <p class="faint xs">下行黑洞：PUBACK 等回程报文全部丢失；掐线：不发 DISCONNECT 直接断 TCP。策略按链路键保存，重连后依然生效。</p>
    </div>
  </section>
</template>

<style scoped>
.url {
  padding: 6px 10px;
  background: var(--bg);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  color: var(--text-2);
}
.tight {
  gap: var(--sp-2) var(--sp-3);
}
.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.will {
  padding: var(--sp-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  gap: var(--sp-2);
}
.check {
  flex-wrap: wrap;
}
.connack {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: var(--sp-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
}
.props {
  font-size: var(--fs-xs);
  gap: 3px 12px;
}
.chaos {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-3) var(--sp-4);
  border-top: 1px solid var(--border);
}
</style>
