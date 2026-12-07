// 实验 4：持久会话与离线消息
import { check, info, result } from './helpers'
import type { LabDef } from './types'

export const session: LabDef = {
  id: 'session',
  no: 4,
  title: '持久会话与离线消息',
  goal: '订阅者离线期间的消息由 EMQX 代存；重连时靠 Session Present 判断会话是否还在，并收到积压的消息。',
  concepts: ['Clean Start', '会话过期间隔', 'Session Present', '消息队列 mqueue'],
  seconds: 6,
  view: 'packets',
  steps: [
    {
      title: '订阅者建立持久会话，订阅后离线',
      what: '订阅者以 Clean Start = 0、会话过期间隔 300 秒连接，用 QoS 1 订阅实验主题，然后正常断开。',
      why: '会话过期间隔大于 0，EMQX 才会在断开后继续保留订阅关系并为它排队消息。',
      async run(ctx) {
        const topic = (ctx.store.topic = ctx.topic('inbox'))
        const sub = ctx.client('sub', { clean: false, sessionExpiry: 300 })
        await sub.connect()
        const granted = await sub.subscribe(topic, { qos: 1 })
        await sub.disconnect()
        const { client: c, subscriptions } = await ctx.api.emqxClient(sub.opts.clientId)
        return result([
          info('订阅者 Client ID', sub.opts.clientId),
          check('SUBACK 授予 QoS', granted[0]?.qos === 1, `QoS ${granted[0]?.qos}`, 'QoS 1'),
          check('断开后 EMQX 仍保留会话', c.connected === false, `connected=${c.connected}，expiry_interval=${c.expiry_interval} 秒`, 'connected=false，会话仍可查到'),
          check('订阅关系还在', subscriptions.length === 1, subscriptions.map((s: any) => `${s.topic}（QoS ${s.qos}）`).join('，') || '（无）'),
        ])
      },
    },
    {
      title: '订阅者离线期间，发布 3 条 QoS 1 和 1 条 QoS 0',
      what: '另一个客户端向同一主题发布 4 条消息，然后查看 EMQX 为离线订阅者排了多少条。',
      why: 'mqueue_len 是 EMQX 里这个会话的待投递队列长度，能直接证明消息被代存了。',
      async run(ctx) {
        const topic = ctx.store.topic as string
        const pub = ctx.client('pub')
        await pub.connect()
        for (let i = 1; i <= 3; i++) await pub.publish(topic, `离线消息 ${i}（QoS 1）`, { qos: 1 })
        await pub.publish(topic, '离线消息 4（QoS 0）', { qos: 0 })
        await ctx.sleep(300)
        const { client: c } = await ctx.api.emqxClient(ctx.get('sub').opts.clientId)
        const zone = await ctx.api.emqxRaw('configs/global_zone').catch(() => null)
        ctx.store.storeQos0 = zone?.mqtt?.mqueue_store_qos0
        return result([
          check('订阅者仍离线', c.connected === false, `connected=${c.connected}`),
          check('排队消息数 mqueue_len', c.mqueue_len === 4, String(c.mqueue_len), '4（3 条 QoS 1 + 1 条 QoS 0）'),
          info('队列上限 mqueue_max', String(c.mqueue_max)),
          info('EMQX 配置 mqtt.mqueue_store_qos0', String(ctx.store.storeQos0 ?? '（读取失败）')),
        ], { note: '按 MQTT 规范，离线期间的 QoS 0 消息可以不保存。EMQX 默认 mqueue_store_qos0 = true，所以 QoS 0 也被排进了队列。' })
      },
    },
    {
      title: '订阅者重连，收到离线消息',
      what: '用同一个 Client ID、Clean Start = 0 重新连接，不重新订阅。',
      why: 'CONNACK 的 Session Present = 1 表示 EMQX 找到了旧会话。客户端据此决定要不要重新订阅。',
      async run(ctx) {
        const old = ctx.get('sub')
        const sub = ctx.client('sub', { clean: false, sessionExpiry: 300 })
        await sub.connect()
        await ctx.waitFor(() => sub.messages.value.length >= 4, 2500, 30)
        await ctx.sleep(200)
        const msgs = sub.messages.value
        const { client: c } = await ctx.api.emqxClient(old.opts.clientId)
        return result([
          check('Session Present', sub.sessionPresent.value === true, String(sub.sessionPresent.value ? 1 : 0), '1'),
          check('没有重新订阅就收到消息', msgs.length === 4, `${msgs.length} 条：${msgs.map((m) => `QoS ${m.qos}`).join('、')}`, '4 条'),
          check('其中 QoS 0 那条', msgs.some((m) => m.qos === 0), msgs.some((m) => m.qos === 0) ? '也收到了（EMQX 默认代存 QoS 0）' : '没有收到', '以 mqueue_store_qos0 配置为准'),
          check('队列已清空', c.mqueue_len === 0, `mqueue_len=${c.mqueue_len}`, '0'),
        ])
      },
    },
    {
      title: '对照组：再攒两条，然后用 Clean Start = 1 连接',
      what: '订阅者再次离线，发布者再发 2 条 QoS 1；随后同一个 Client ID 改用 Clean Start = 1 连接。',
      why: 'Clean Start = 1 要求服务端丢弃旧会话：订阅关系和排队消息一起消失。',
      async run(ctx) {
        const topic = ctx.store.topic as string
        await ctx.get('sub').disconnect()
        const pub = ctx.get('pub')
        await pub.publish(topic, '对照消息 1', { qos: 1 })
        await pub.publish(topic, '对照消息 2', { qos: 1 })
        await ctx.sleep(200)
        const id = ctx.get('sub').opts.clientId
        const before = (await ctx.api.emqxClient(id)).client
        const fresh = ctx.client('sub', { clean: true, sessionExpiry: 0 })
        await fresh.connect()
        await ctx.sleep(800)
        const after = await ctx.api.emqxClient(id)
        return result([
          info('连接前 EMQX 里的积压', `mqueue_len=${before.mqueue_len}`),
          check('Session Present', fresh.sessionPresent.value === false, String(fresh.sessionPresent.value ? 1 : 0), '0'),
          check('收到的消息', fresh.messages.value.length === 0, `${fresh.messages.value.length} 条`, '0 条（旧会话连同积压一起被丢弃）'),
          check('订阅关系', after.subscriptions.length === 0, `${after.subscriptions.length} 条`, '0 条（需要重新订阅）'),
        ])
      },
    },
  ],
  takeaways: [
    '持久会话 = Clean Start 0 + 会话过期间隔 > 0。两者缺一，断开后会话就没了。',
    'Session Present = 1 时不用重新订阅；= 0 时必须重新订阅，否则什么也收不到。',
    '离线消息排在 EMQX 的 mqueue 里，有上限（本环境 1000 条），满了之后最旧的消息会被挤掉。',
    'EMQX 默认连 QoS 0 的离线消息也代存，这是实现的选择，不是规范的要求。',
  ],
}
