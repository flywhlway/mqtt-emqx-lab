// 实验 7：MQTT 5.0 特性——消息过期、请求/响应、用户属性
import { check, info, result } from './helpers'
import type { LabDef } from './types'

const P_EXPIRY = '消息过期间隔(秒)'
const P_RESP = '响应主题'
const P_CORR = '关联数据'
const P_USER = '用户属性'
const P_CT = '内容类型'

export const mqtt5: LabDef = {
  id: 'mqtt5',
  no: 7,
  title: 'MQTT 5.0 特性',
  goal: '用真实报文验证三个最常用的 5.0 能力：消息过期间隔、请求/响应模式、用户属性透传。',
  concepts: ['消息过期间隔', '响应主题', '关联数据', '用户属性'],
  seconds: 8,
  view: 'packets',
  steps: [
    {
      title: '订阅者建立持久会话后离线',
      what: '订阅者以 Clean Start = 0、会话过期 120 秒连接，QoS 1 订阅，然后正常断开。',
      why: '消息过期只对「还没投递出去」的消息有意义，所以先让订阅者离线，让消息在 EMQX 里排队。',
      async run(ctx) {
        const topic = (ctx.store.exp = ctx.topic('expiry'))
        const sub = ctx.client('sub', { clean: false, sessionExpiry: 120 })
        await sub.connect()
        const g = await sub.subscribe(topic, { qos: 1 })
        await sub.disconnect()
        return result([check('订阅成功后离线', g[0]?.qos === 1, `授予 QoS ${g[0]?.qos}，已正常断开`), info('主题', topic)])
      },
    },
    {
      title: '各发一条 2 秒过期和 60 秒过期的消息，等 4 秒',
      what: '发布者发两条 QoS 1 消息，消息过期间隔分别是 2 秒和 60 秒，然后等待 4 秒。',
      why: '过期间隔写在 PUBLISH 的属性里，由 Broker 负责计时。',
      async run(ctx) {
        const topic = ctx.store.exp as string
        const pub = ctx.client('pub')
        await pub.connect()
        await pub.publish(topic, '2 秒后过期', { qos: 1, properties: { messageExpiryInterval: 2 } })
        await pub.publish(topic, '60 秒后过期', { qos: 1, properties: { messageExpiryInterval: 60 } })
        ctx.store.sentAt = Date.now()
        const sent = ctx.packets((p) => p.client === 'pub' && p.type === 'PUBLISH' && p.dir === 'out')
        await ctx.sleep(4000)
        const { client: c } = await ctx.api.emqxClient(ctx.get('sub').opts.clientId)
        return result([
          check('两条 PUBLISH 里的过期间隔', sent.length === 2 && sent[0].properties?.[P_EXPIRY] === 2 && sent[1].properties?.[P_EXPIRY] === 60, sent.map((p) => `${p.properties?.[P_EXPIRY]} 秒`).join(' 和 '), '2 秒 和 60 秒'),
          info('4 秒后 EMQX 队列长度 mqueue_len', `${c.mqueue_len}（过期的那条要等出队时才被检查并丢弃）`),
        ])
      },
    },
    {
      title: '订阅者重连：只收到没过期的那条',
      what: '订阅者用同一个 Client ID 重连。',
      why: '已过期的消息不会投递；没过期的消息投递时，过期间隔会被改写成「剩余秒数」。',
      async run(ctx) {
        const sub = ctx.client('sub', { clean: false, sessionExpiry: 120 })
        await sub.connect()
        await ctx.waitFor(() => sub.messages.value.length >= 1, 2000, 30)
        await ctx.sleep(400)
        const msgs = sub.messages.value
        const waited = ((Date.now() - (ctx.store.sentAt as number)) / 1000).toFixed(1)
        const left = msgs[0]?.properties?.[P_EXPIRY] as number | undefined
        const { client: c } = await ctx.api.emqxClient(sub.opts.clientId)
        return result([
          check('Session Present', sub.sessionPresent.value === true, String(sub.sessionPresent.value ? 1 : 0), '1'),
          check('收到的消息', msgs.length === 1 && msgs[0].text === '60 秒后过期', msgs.map((m) => `「${m.text}」`).join('、') || '（无）', '只有「60 秒后过期」'),
          check('收到时的剩余过期间隔', left !== undefined && left < 60 && left >= 50, `${left} 秒（发布后过了 ${waited} 秒）`, '小于 60'),
          check('EMQX 统计的过期丢弃 send_msg.dropped.expired', c['send_msg.dropped.expired'] === 1, String(c['send_msg.dropped.expired']), '1'),
        ])
      },
    },
    {
      title: '请求 / 响应：响应主题 + 关联数据',
      what: '新建一个扮演服务端的客户端 server，订阅请求主题；请求方沿用上一步的 sub。server 收到请求后把结果发到请求里指定的响应主题，并原样带回关联数据。',
      why: 'MQTT 本身是发布订阅，没有「回复」。5.0 用这两个属性约定了应答去哪、对应哪次请求。车联网的下行指令和应答就是这么做的。',
      async run(ctx) {
        const reqTopic = ctx.topic('rpc/request')
        const respTopic = ctx.topic(`rpc/response/${ctx.uid}`)
        const srv = ctx.client('server')
        await srv.connect()
        await srv.subscribe(reqTopic, { qos: 1 })
        // 服务端逻辑：读请求里的响应主题和关联数据，处理后发回去（mqtt.js 的 message 事件给出原始属性）
        srv.client!.on('message', (_t, payload, packet) => {
          const p = packet.properties
          if (!p?.responseTopic) return
          srv.client!.publish(p.responseTopic, JSON.stringify({ result: 'ok', echo: payload.toString() }), {
            qos: 1, properties: { correlationData: p.correlationData, userProperties: { 'handled-by': 'server' } },
          })
        })
        const cli = ctx.get('sub')
        await cli.subscribe(respTopic, { qos: 1 })
        const corr = `req-${ctx.uid}`
        const n0 = cli.messages.value.length
        const t0 = performance.now()
        await cli.publish(reqTopic, JSON.stringify({ action: 'find_car' }), {
          qos: 1,
          properties: {
            responseTopic: respTopic, correlationData: new TextEncoder().encode(corr) as unknown as Buffer,
            contentType: 'application/json', userProperties: { 'trace-id': `t-${ctx.uid}`, tenant: ctx.meta.tenant },
          },
        })
        const resp = await ctx.waitFor(() => cli.messages.value.slice(n0).find((m) => m.topic === respTopic), 3000, 20)
        const ms = performance.now() - t0
        const seen = srv.messages.value.at(-1)
        ctx.store.seen = seen
        ctx.store.resp = resp
        ctx.store.trace = `t-${ctx.uid}`
        return result([
          check('服务端收到的响应主题', seen?.properties?.[P_RESP] === respTopic, String(seen?.properties?.[P_RESP] ?? '（无）'), respTopic),
          check('服务端收到的关联数据', seen?.properties?.[P_CORR] === corr, String(seen?.properties?.[P_CORR] ?? '（无）'), corr),
          check('请求方在响应主题上收到应答', !!resp, resp ? `${resp.text}，往返 ${ms.toFixed(1)} ms` : '3 秒内没有收到'),
          check('应答带回了同一个关联数据', resp?.properties?.[P_CORR] === corr, String(resp?.properties?.[P_CORR] ?? '（无）'), corr),
        ])
      },
    },
    {
      title: '用户属性与内容类型原样透传',
      what: '检查上一步的请求和应答里携带的用户属性、内容类型。',
      why: '用户属性是放在报文头里的键值对，Broker 不解释、原样转发。适合放 trace-id、租户、签发方这类元数据，不必改载荷格式。',
      async run(ctx) {
        const seen = ctx.store.seen as { properties?: Record<string, any> } | undefined
        const resp = ctx.store.resp as { properties?: Record<string, any> } | undefined
        const up = seen?.properties?.[P_USER] as Record<string, string> | undefined
        const rp = resp?.properties?.[P_USER] as Record<string, string> | undefined
        return result([
          check('服务端收到的 trace-id', up?.['trace-id'] === ctx.store.trace, String(up?.['trace-id'] ?? '（无）'), ctx.store.trace),
          check('服务端收到的 tenant', up?.tenant === ctx.meta.tenant, String(up?.tenant ?? '（无）'), ctx.meta.tenant),
          check('内容类型', seen?.properties?.[P_CT] === 'application/json', String(seen?.properties?.[P_CT] ?? '（无）'), 'application/json'),
          check('应答里服务端加的用户属性', rp?.['handled-by'] === 'server', JSON.stringify(rp ?? {}), '{"handled-by":"server"}'),
        ], { note: '点右侧时序图里的 PUBLISH 报文，可以在「属性」区段看到这些字段各自占的字节。' })
      },
    },
  ],
  takeaways: [
    '消息过期间隔让「过时就没用」的消息自动作废，比如远程开锁指令；Broker 投递时会把它改成剩余时间。',
    '过期由 Broker 在消息出队时检查，所以 mqueue_len 里会暂时包含已过期的消息。',
    '响应主题 + 关联数据是 MQTT 上做请求/响应的标准写法：请求方自己决定应答发到哪。',
    '用户属性不进载荷，Broker 原样透传，适合放链路追踪和路由用的元数据。',
  ],
}
