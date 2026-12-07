// 实验 8：认证、ACL 与 TLS
import { check, errText, info, rc, result } from './helpers'
import type { LabDef } from './types'

const TLS_EXPECT: Array<[string, string, boolean]> = [
  ['one_way', '单向认证', true],
  ['mutual', '双向认证', true],
  ['untrusted_ca', '客户端不信任 CA', false],
  ['rogue_client_cert', '伪造的客户端证书', false],
]

export const security: LabDef = {
  id: 'security',
  no: 8,
  title: '认证、ACL 与 TLS',
  goal: '看 EMQX 如何在三个环节拦人：连接时的身份认证、发布订阅时的主题授权、传输层的证书校验；以及这些拒绝怎样变成审计事件。',
  concepts: ['CONNACK 0x86', 'PUBACK / SUBACK 0x87', 'deny_action', '安全审计', 'TLS / mTLS'],
  seconds: 14,
  view: 'packets',
  extra: 'tls',
  steps: [
    {
      title: '用错误的密码连接',
      what: '用 lab 账号加一个错误的密码发起连接。',
      why: '认证失败时 EMQX 仍会回一个 CONNACK，用原因码说明为什么拒绝，然后关闭连接。',
      async run(ctx) {
        const c = ctx.client('wrong-pass', { password: `wrong-${ctx.uid}` })
        const err = await c.connect().then(() => '', (e) => errText(e))
        const ack = c.connack.value
        return result([
          check('连接被拒绝', !!err, err || '竟然连上了'),
          check('CONNACK 原因码', ack?.reasonCode === 0x86, rc(ack?.reasonCode), '0x86 用户名或密码错误'),
          info('CONNACK 报文长度', `${ack?.bytes.length ?? 0} 字节`),
        ])
      },
    },
    {
      title: 'guest 在自己的主题下收发：允许',
      what: 'guest 账号连接，订阅 lab/guest/#，再以 QoS 1 发布到 lab/guest/ 下的一个主题。',
      why: 'ACL 文件里 guest 只被允许 lab/guest/#。这一步确认「该放行的放行」。',
      async run(ctx) {
        const g = ctx.client('guest', { account: 'guest' })
        await g.connect()
        const granted = await g.subscribe('lab/guest/#', { qos: 1 })
        const topic = `lab/guest/${ctx.uid}`
        const from = ctx.log.entries.value.at(-1)?.seq ?? 0
        const err = await g.publish(topic, 'guest 的消息', { qos: 1 }).then(() => '', (e) => errText(e))
        const ack = ctx.packets((p) => p.seq > from && p.client === 'guest' && p.type === 'PUBACK')[0]
        await ctx.waitFor(() => g.messages.value.some((m) => m.topic === topic), 1500, 20)
        return result([
          check('订阅 lab/guest/#', granted[0]?.qos === 1, `SUBACK 授予 QoS ${granted[0]?.qos}`),
          check(`发布到 ${topic}`, !err && ack?.reasonCode === 0, `PUBACK ${rc(ack?.reasonCode ?? 0)}`, '0x00 成功'),
          check('自己订阅的主题收到了这条消息', g.messages.value.some((m) => m.topic === topic), g.messages.value.some((m) => m.topic === topic) ? '收到' : '没有收到'),
        ])
      },
    },
    {
      title: 'guest 发布到别人的主题：拒绝',
      what: 'guest 分别以 QoS 1 和 QoS 0 发布到本实验的主题（不在 lab/guest/ 下）；一个 lab 账号的观察者订阅着该主题。',
      why: 'QoS 1 有 PUBACK，可以带回原因码；QoS 0 没有任何回执，被拒绝了发布者也不知道。本环境 deny_action = ignore：只丢消息，不断连接。',
      async run(ctx) {
        const topic = (ctx.store.denied = ctx.topic('private'))
        const obs = ctx.client('observer')
        await obs.connect()
        await obs.subscribe(topic, { qos: 1 })
        const g = ctx.get('guest')
        const from = ctx.log.entries.value.at(-1)?.seq ?? 0
        const err = await g.publish(topic, 'guest 想越权（QoS 1）', { qos: 1 }).then(() => '', (e) => errText(e))
        const ack = ctx.packets((p) => p.seq > from && p.client === 'guest' && p.type === 'PUBACK')[0]
        const err0 = await g.publish(topic, 'guest 想越权（QoS 0）', { qos: 0 }).then(() => '', (e) => errText(e))
        await ctx.sleep(600)
        return result([
          check('QoS 1：PUBACK 原因码', ack?.reasonCode === 0x87, rc(ack?.reasonCode), '0x87 未授权'),
          info('QoS 1：mqtt.js 的发布调用', err ? `被拒绝：${err}` : '正常返回'),
          check('QoS 0：发布调用', !err0, err0 ? `报错：${err0}` : '正常返回，没有任何回执', '正常返回（发布者无从得知被拒）'),
          check('观察者收到的消息', obs.messages.value.length === 0, `${obs.messages.value.length} 条`, '0 条（两条都被 EMQX 丢弃）'),
          check('guest 的连接', g.state.value === 'connected', g.state.value, 'connected（deny_action = ignore，不断开）'),
        ])
      },
    },
    {
      title: 'guest 订阅 iov/#：拒绝',
      what: 'guest 尝试订阅全部车联网主题。',
      why: '订阅同样受 ACL 约束。SUBACK 为每个过滤器各返回一个原因码。',
      async run(ctx) {
        const g = ctx.get('guest')
        const from = ctx.log.entries.value.at(-1)?.seq ?? 0
        const err = await g.subscribe('iov/#', { qos: 1 }).then(() => '', (e) => errText(e))
        const ack = ctx.packets((p) => p.seq > from && p.client === 'guest' && p.type === 'SUBACK')[0]
        const subs = (await ctx.api.emqxClient(g.opts.clientId)).subscriptions
        return result([
          check('SUBACK 原因码', ack?.reasonCode === 0x87, rc(ack?.reasonCode), '0x87 未授权'),
          info('mqtt.js 的订阅调用', err ? `被拒绝：${err}` : '正常返回'),
          check('EMQX 里 guest 的实际订阅', subs.length === 1 && subs[0].topic === 'lab/guest/#', subs.map((s: any) => s.topic).join('，') || '（无）', '只有 lab/guest/#'),
        ])
      },
    },
    {
      title: '查看安全审计事件',
      what: '读取后端收到的安全事件：EMQX 规则引擎监听认证失败和授权拒绝事件，经 Webhook 推给后端。',
      why: '拒绝本身不够，还要留痕。谁、从哪个地址、对哪个主题、做什么被拒，都应该能查到。',
      async run(ctx) {
        const ids = [ctx.get('wrong-pass').opts.clientId, ctx.get('guest').opts.clientId]
        const mine = async () => (await ctx.api.securityEvents(100)).filter((e) => ids.includes(e.clientid))
        await ctx.waitFor(async () => (await mine()).length >= 4, 6000, 500)
        const evs = (await mine()).sort((a, b) => a.ts - b.ts)
        const authn = evs.filter((e) => e.event === 'client.check_authn_complete')
        const pubDeny = evs.filter((e) => e.action === 'publish' && e.result === 'deny')
        const subDeny = evs.filter((e) => e.action === 'subscribe' && e.result === 'deny')
        return result([
          check('认证失败事件', authn.length === 1, authn.map((e) => `${e.username}@${e.peername} ${e.reason_code}`).join('；') || '没有查到', '1 条'),
          check('发布被拒事件', pubDeny.length === 2, `${pubDeny.length} 条：${pubDeny.map((e) => e.topic).join('，')}`, '2 条（QoS 1 和 QoS 0 各一条）'),
          check('订阅被拒事件', subDeny.length === 1, `${subDeny.length} 条：${subDeny.map((e) => e.topic).join('，')}`, '1 条（iov/#）'),
        ], {
          table: {
            head: ['事件', '用户', '来源地址', '动作', '主题', '结果'],
            rows: evs.map((e) => [e.event.replace('client.check_', '').replace('_complete', ''), e.username, e.peername ?? '', e.action ?? '连接', e.topic ?? '—', e.result ?? e.reason_code ?? '']),
          },
          note: 'QoS 0 的越权发布对发布者是无声的，但在审计里同样留下了一条记录。',
        })
      },
    },
    {
      title: 'TLS：四种握手情形',
      what: '让后端分别用四种证书组合连接 EMQX 的 TLS 监听（8883）：单向、双向、客户端不信任 CA、伪造客户端证书。',
      why: '浏览器无法自由控制 TLS 证书，所以这一步由后端代为握手并返回真实结果。前两种应当成功，后两种应当失败。伪造证书那种要等约 6 秒超时。',
      async run(ctx) {
        const rows: string[][] = []
        const checks = []
        for (const [mode, label, expectOk] of TLS_EXPECT) {
          const r = await ctx.api.tlsCheck(mode)
          ctx.say(`${label}：${r.ok ? '握手成功' : '握手失败'}，${r.elapsed_ms} ms`)
          checks.push(check(label, r.ok === expectOk, r.ok ? `成功，${r.tls_version}，${r.cipher}` : `失败：${r.error}`, expectOk ? '握手成功' : '握手失败'))
          rows.push([label, r.ok ? '成功' : '失败', r.ok ? `${r.tls_version} / ${r.cipher}` : '—', r.ok ? `CN=${r.server_subject?.commonName}${r.client_cert_cn ? `，客户端 CN=${r.client_cert_cn}` : ''}` : r.explain, `${r.elapsed_ms} ms`])
        }
        return result(checks, { table: { head: ['情形', '结果', '协议 / 套件', '证书或失败解释', '耗时'], rows } })
      },
    },
  ],
  takeaways: [
    '认证失败：CONNACK 原因码 0x86（3.1.1 是返回码 4），随后连接被关闭。',
    '授权失败：QoS 1/2 的发布在 PUBACK / PUBREC 里返回 0x87，订阅在 SUBACK 里返回 0x87；QoS 0 的发布没有任何回执。',
    'deny_action = ignore 只丢弃越权操作；改成 disconnect 则直接断开连接，更严格但也更容易误伤。',
    '设备接入应当用 TLS 双向认证：服务端证书防伪基站 / 中间人，客户端证书把设备身份绑定到硬件里的私钥上。',
  ],
}
