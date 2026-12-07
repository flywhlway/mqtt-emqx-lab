<script setup lang="ts">
// 规则工作台：同一段 SQL，先拿一条样例消息试跑（不会真的发消息），满意了再存成带「重发布」动作的规则。
import { Play, Plus } from 'lucide-vue-next'
import { reactive, ref } from 'vue'
import { api } from '@/lib/api'
import { useApp } from '@/stores/app'

const emit = defineEmits<{ created: [] }>()
const app = useApp()

interface Example {
  label: string
  sql: string
  topic: string
  payload: string
  name: string
  target: string
  template: string
}
const EXAMPLES: Example[] = [
  {
    label: '示例：车速超过 100',
    sql: 'SELECT payload.speed as speed, clientid FROM "iov/v1/+/veh/+/up/telemetry" WHERE payload.speed > 100',
    topic: 'iov/v1/demo/veh/LSVLAB00000000001/up/telemetry',
    payload: '{"ts": 1700000000000, "seq": 1, "speed": 120, "soc": 55, "battery_temp": 35}',
    name: 'speed_over_100', target: 'lab/alerts/overspeed', template: '{"device":"${clientid}","speed":${speed}}',
  },
  {
    label: '示例：从主题拆出设备 ID，筛低电量',
    sql: 'SELECT nth(5, split(topic, \'/\')) as device_id, payload.soc as soc, payload.ts as ts FROM "iov/v1/+/veh/+/up/telemetry" WHERE payload.soc < 30',
    topic: 'iov/v1/demo/veh/LSVLAB00000000002/up/telemetry',
    payload: '{"ts": 1700000000000, "seq": 1, "speed": 40, "soc": 18.5, "battery_temp": 31}',
    name: 'soc_below_30', target: 'lab/alerts/low_soc', template: '{"device":"${device_id}","soc":${soc},"ts":${ts}}',
  },
]
const form = reactive({ sql: EXAMPLES[0].sql, topic: EXAMPLES[0].topic, payload: EXAMPLES[0].payload })
const rule = reactive({ name: EXAMPLES[0].name, target: EXAMPLES[0].target, qos: 0 as 0 | 1 | 2, template: EXAMPLES[0].template })
type TestResult = Awaited<ReturnType<typeof api.ruleTest>>
const result = ref<TestResult | null>(null)
const testing = ref(false)
const creating = ref(false)

function fill(e: Example) {
  Object.assign(form, { sql: e.sql, topic: e.topic, payload: e.payload })
  Object.assign(rule, { name: e.name, target: e.target, template: e.template })
  result.value = null
}
function loadSql(sql: string) {
  form.sql = sql
  result.value = null
  app.toast('SQL 已填入右侧工作台，配一条样例消息就能试跑', 'info')
}
defineExpose({ loadSql })

async function test() {
  testing.value = true
  result.value = null
  const r = await app.run(() => api.ruleTest({ sql: form.sql, topic: form.topic, payload: form.payload }))
  testing.value = false
  if (r) result.value = r
}
const errText = (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : JSON.stringify(e))

async function create() {
  if (!rule.name.trim() || !rule.target.trim()) {
    app.toast('规则名称和目标主题都要填', 'warn')
    return
  }
  creating.value = true
  const r = await app.run(() => api.createRule({
    name: rule.name.trim(), sql: form.sql, description: `自建规则：${rule.name.trim()}`, republish_topic: rule.target.trim(), republish_qos: rule.qos,
    payload_template: rule.template || undefined,
  }))
  creating.value = false
  if (r) {
    app.toast(`规则已创建：${r.id ?? rule.name}。命中的消息会重发布到 ${rule.target}`, 'ok', 6000)
    emit('created')
  }
}
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>SQL 工作台</h2>
      <span class="xs muted">先试跑，再存成规则</span>
    </div>
    <div class="panel-body col">
      <div class="row-wrap">
        <button v-for="e in EXAMPLES" :key="e.label" class="btn btn-sm" type="button" @click="fill(e)">{{ e.label }}</button>
      </div>
      <div class="field">
        <label for="lab-sql">规则 SQL</label>
        <textarea id="lab-sql" v-model="form.sql" class="textarea" rows="4" spellcheck="false" />
        <span class="hint">FROM 后面是主题过滤器（可用通配符）；payload.xxx 直接取 JSON 载荷里的字段。</span>
      </div>

      <div class="step">
        <div class="step-title"><span class="n">1</span>试跑：拿一条样例消息过一遍 SQL</div>
        <div class="field">
          <label for="lab-topic">样例消息的主题</label>
          <input id="lab-topic" v-model="form.topic" class="input mono" spellcheck="false" />
        </div>
        <div class="field">
          <label for="lab-payload">样例消息的载荷</label>
          <textarea id="lab-payload" v-model="form.payload" class="textarea payload" rows="2" spellcheck="false" />
        </div>
        <div class="row">
          <button class="btn btn-primary" type="button" :disabled="testing || !form.sql.trim()" @click="test"><Play aria-hidden="true" />{{ testing ? '试跑中…' : '试跑' }}</button>
          <span class="xs muted">调用 EMQX 的规则测试接口，不会真的发布消息</span>
        </div>
        <div v-if="result" aria-live="polite">
          <div v-if="result.error" class="note danger wrap-any">SQL 有问题：{{ errText(result.error) }}</div>
          <div v-else-if="!result.matched" class="note warn">未命中：{{ result.reason ?? '这条样例消息没有满足 SQL 的条件' }}。改一下载荷里的数值再试。</div>
          <template v-else>
            <div class="note ok">命中。下面是 SELECT 的输出，也就是动作能用 ${字段名} 引用到的内容：</div>
            <pre class="code out">{{ JSON.stringify(result.output, null, 2) }}</pre>
          </template>
        </div>
      </div>

      <div class="step">
        <div class="step-title"><span class="n">2</span>存成规则：命中后重发布到另一个主题</div>
        <div class="grid two">
          <div class="field">
            <label for="lab-name">规则名称</label>
            <input id="lab-name" v-model="rule.name" class="input mono" spellcheck="false" />
            <span class="hint">只留字母数字下划线，ID 会加 user_ 前缀</span>
          </div>
          <div class="field">
            <label for="lab-target">目标主题</label>
            <input id="lab-target" v-model="rule.target" class="input mono" spellcheck="false" />
            <span class="hint">别和 FROM 的过滤器重叠，否则会循环触发</span>
          </div>
        </div>
        <div class="field">
          <label for="lab-tpl">载荷模板</label>
          <input id="lab-tpl" v-model="rule.template" class="input mono" spellcheck="false" />
          <span class="hint">用 ${字段名} 引用 SELECT 的输出；留空则原样转发整个输出</span>
        </div>
        <div class="row-wrap">
          <span class="field-label xs muted">重发布 QoS</span>
          <div class="seg" role="group" aria-label="重发布 QoS">
            <button v-for="q in [0, 1, 2] as const" :key="q" type="button" :aria-pressed="rule.qos === q" @click="rule.qos = q">QoS {{ q }}</button>
          </div>
          <span class="spacer" />
          <button class="btn" type="button" :disabled="creating || !form.sql.trim()" @click="create"><Plus aria-hidden="true" />新建规则</button>
        </div>
        <p class="xs muted">建好后可以去「MQTT 客户端」订阅目标主题，看规则重发布出来的消息；自建规则能在左侧列表里停用或删除。</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.step {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding-top: var(--sp-3);
  border-top: 1px dashed var(--border);
}
.step-title {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  font-size: var(--fs-sm);
  font-weight: 600;
}
.n {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
}
.payload {
  min-height: 56px;
}
.out {
  margin-top: var(--sp-2);
  max-height: 260px;
}
.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
@media (max-width: 480px) {
  .two {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
