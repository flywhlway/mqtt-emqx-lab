// 实验 3：QoS 1 会重复、QoS 2 恰好一次
import { check, info, PROMISE_TEXT, rc, result, track } from './helpers'
import type { LabCtx, LabDef, StepResult } from './types'

const LINK = 'lab-qos'
const KEY = `ws:${LINK}`

/** 开下行黑洞后发布：发布者的确认回不来，但消息已经到了 Broker 并转给订阅者 */
async function publishIntoBlackhole(ctx: LabCtx, qos: 1 | 2): Promise<StepResult> {
  const pub = ctx.get('pub')
  const sub = ctx.get('sub')
  const topic = ctx.store.topic as string
  const payload = `qos${qos}-${ctx.uid}`
  await ctx.api.chaosSet(KEY, { drop_s2c: true })
  ctx.say(`已对链路 ${KEY} 开启下行黑洞（drop_s2c）`)
  const from = ctx.log.entries.value.at(-1)?.seq ?? 0
  const pending = track(pub.publish(topic, payload, { qos }))
  ctx.store[`pending${qos}`] = pending
  ctx.store[`from${qos}`] = from
  const got = () => sub.messages.value.filter((m) => m.text === payload).length
  await ctx.waitFor(() => got() >= 1, 3000, 30)
  await ctx.sleep(1200) // 再等一会儿，确认回程的确认报文确实没到
  const sent = ctx.packets((p) => p.seq > from && p.client === 'pub' && p.type === 'PUBLISH' && p.dir === 'out')[0]
  ctx.store[`pid${qos}`] = sent?.packetId
  const acks = ctx.packets((p) => p.seq > from && p.client === 'pub' && p.dir === 'in')
  const ackName = qos === 1 ? 'PUBACK' : 'PUBREC'
  return result([
    check('发布者发出了 PUBLISH', !!sent && !sent.dup, sent ? `QoS ${sent.qos}，报文标识符 ${sent.packetId}，DUP=${sent.dup ? 1 : 0}` : '没有抓到'),
    check(`发布者没收到 ${ackName}`, acks.length === 0, acks.length === 0 ? `1.2 秒内没有任何下行报文（被代理丢弃）` : `收到了 ${acks.map((a) => a.type).join('、')}`),
    check('发布调用的状态', pending.state === 'pending', PROMISE_TEXT[pending.state], '仍在等待（确认没回来）'),
    check('订阅者已经收到', got() === 1, `${got()} 条`, '1 条'),
  ], {
    note: qos === 1
      ? '此刻发布者不知道消息到没到：它没收到 PUBACK。而 Broker 其实已经收下并转发了。'
      : 'EMQX 在收到 QoS 2 的 PUBLISH 时就向订阅者转发，不等 PUBREL；同时它记住了这个报文标识符。',
  })
}

/** 清除策略并掐线 */
async function cut(ctx: LabCtx): Promise<StepResult> {
  const pub = ctx.get('pub')
  await ctx.api.chaosClear(KEY)
  const r = await ctx.api.chaosCut(KEY)
  await ctx.waitFor(() => pub.state.value === 'closed', 3000, 30)
  await ctx.waitFor(async () => (await ctx.api.emqxClient(pub.opts.clientId).catch(() => null))?.client?.connected === false, 2500, 200)
  const info2 = await ctx.api.emqxClient(pub.opts.clientId).catch(() => null)
  return result([
    check('代理掐断的连接数', r.links_cut === 1, String(r.links_cut), '1'),
    check('发布者的连接状态', pub.state.value === 'closed', pub.state.value, 'closed'),
    check('EMQX 仍保留发布者的会话', info2?.client?.connected === false, info2 ? `connected=${info2.client.connected}，expiry_interval=${info2.client.expiry_interval} 秒` : '查不到会话', 'connected=false（会话过期间隔 120 秒）'),
  ])
}

/** 让同一个 mqtt.js 客户端对象重连，观察重发 */
async function reconnect(ctx: LabCtx, qos: 1 | 2): Promise<StepResult> {
  const pub = ctx.get('pub')
  const sub = ctx.get('sub')
  const payload = `qos${qos}-${ctx.uid}`
  const pid = ctx.store[`pid${qos}`] as number
  const from = ctx.log.entries.value.at(-1)?.seq ?? 0
  const c = pub.client!
  // mqtt.js 的 reconnect() 不带参数会新建出站存储，未确认的报文就丢了；这里把原来的存储传回去
  c.reconnect({ incomingStore: c.incomingStore, outgoingStore: c.outgoingStore })
  const endType = qos === 1 ? 'PUBACK' : 'PUBCOMP'
  await ctx.waitFor(() => ctx.packets((p) => p.seq > from && p.client === 'pub' && p.type === endType && p.packetId === pid).length > 0, 6000, 30)
  await ctx.sleep(500)
  const after = ctx.packets((p) => p.seq > from && p.client === 'pub')
  const connack = after.find((p) => p.type === 'CONNACK')
  const resent = after.find((p) => p.type === 'PUBLISH' && p.dir === 'out')
  const acks = after.filter((p) => p.dir === 'in' && p.packetId === pid)
  const got = sub.messages.value.filter((m) => m.text === payload)
  const pending = ctx.store[`pending${qos}`] as { state: 'pending' | 'resolved' | 'rejected' }
  const checks = [
    check('CONNACK 的 Session Present', connack?.sessionPresent === true, String(connack?.sessionPresent ? 1 : 0), '1（会话还在，双方都记得未完成的报文）'),
    check('重发的 PUBLISH', !!resent && resent.dup === true && resent.packetId === pid, resent ? `DUP=${resent.dup ? 1 : 0}，报文标识符 ${resent.packetId}（原报文是 ${pid}）` : '没有重发', 'DUP=1，标识符不变'),
    check('这次确认回来了', acks.length > 0, acks.map((a) => `${a.type} ${rc(a.reasonCode ?? 0)}`).join('，') || '没有收到'),
    info('最初那次发布调用', PROMISE_TEXT[pending.state]),
  ]
  if (qos === 1) {
    checks.push(check('订阅者一共收到', got.length === 2, `${got.length} 条相同载荷「${payload}」`, '2 条（重复了）'))
    checks.push(info('第二份到订阅者时的 DUP 标志', `DUP=${got[1]?.dup ? 1 : 0}，报文标识符 ${got.map((m) => m.packetId).join(' / ')}`))
  } else {
    checks.push(check('订阅者一共收到', got.length === 1, `${got.length} 条载荷「${payload}」`, '1 条（没有重复）'))
  }
  return result(checks, {
    note: qos === 1
      ? 'Broker 无法分辨「重发的旧消息」和「新消息」，QoS 1 下只能再投递一次。注意订阅者收到的第二份 DUP=0：DUP 只描述「发布者→Broker」这一跳的重传，Broker 转发给订阅者时用的是新的报文标识符。'
      : 'EMQX 发现这个报文标识符的 PUBLISH 已经收过（还在等 PUBREL），于是只回 PUBREC、不再转发。四次握手走完后双方才释放这个标识符。',
  })
}

export const qosDup: LabDef = {
  id: 'qos-dup',
  no: 3,
  title: 'QoS 1 会重复，QoS 2 恰好一次',
  goal: '人为丢掉确认报文再让发布者重连重发，亲眼看到 QoS 1 的重复投递，以及 QoS 2 如何靠报文标识符去重。',
  concepts: ['PUBACK 丢失', 'DUP 标志', '出站存储重发', '报文标识符去重'],
  seconds: 12,
  view: 'packets',
  steps: [
    {
      title: '发布者走故障注入代理，订阅者直连',
      what: `发布者经代理连接（链路键 ${KEY}），Clean Start = 0、会话过期 120 秒、关闭自动重连；订阅者直连并以 QoS 2 订阅。`,
      why: '只有会话被保留，重连后双方才会继续未完成的 QoS 流程。走代理是为了能单独丢掉「Broker → 发布者」方向的数据。',
      async run(ctx) {
        ctx.trackChaos(KEY)
        await ctx.api.chaosClear(KEY).catch(() => undefined)
        const topic = (ctx.store.topic = ctx.topic('msg'))
        const pub = ctx.client('pub', { via: 'chaos', link: LINK, clean: false, sessionExpiry: 120, reconnectPeriod: 0 })
        const sub = ctx.client('sub')
        await Promise.all([pub.connect(), sub.connect()])
        const granted = await sub.subscribe(topic, { qos: 2 })
        return result([
          info('发布者连接地址', pub.opts.url),
          check('发布者 CONNACK', pub.connack.value?.reasonCode === 0, `${rc(pub.connack.value?.reasonCode)}，Session Present=${pub.sessionPresent.value ? 1 : 0}`),
          check('订阅者 SUBACK', granted[0]?.qos === 2, `授予 QoS ${granted[0]?.qos}`, 'QoS 2'),
          info('实验主题', topic),
        ])
      },
    },
    {
      title: '开启下行黑洞，以 QoS 1 发布',
      what: '让代理丢弃 Broker 发往发布者的全部数据，然后发布一条 QoS 1 消息（不等它完成）。',
      why: '模拟弱网里最常见的情况：消息送到了，但 PUBACK 在回程丢了。',
      run: (ctx) => publishIntoBlackhole(ctx, 1),
    },
    {
      title: '恢复链路并掐线',
      what: '清除黑洞策略，再让代理直接掐断发布者的 TCP 连接（不发 DISCONNECT）。',
      why: '现实里客户端等不到确认，最终会因超时或网络切换而断线重连。',
      run: cut,
    },
    {
      title: '同一个客户端重连：QoS 1 重发，订阅者收到两条',
      what: '让原来的 mqtt.js 客户端对象重新连接（带着它的出站存储），观察它自动重发未确认的报文。',
      why: 'mqtt.js 把未确认的 QoS 1/2 报文存在出站存储里，重连后重发并把 DUP 置 1。实测要点：reconnect() 不带参数会换一个新的存储，必须把原存储传回去才会重发。',
      run: (ctx) => reconnect(ctx, 1),
    },
    {
      title: '同样的故障，以 QoS 2 发布',
      what: '再次开启下行黑洞，这次发布一条 QoS 2 消息。',
      why: '这次丢的是 PUBREC。订阅者同样已经收到了一份。',
      run: (ctx) => publishIntoBlackhole(ctx, 2),
    },
    {
      title: '恢复链路并掐线',
      what: '清除策略并掐断发布者的连接。',
      why: '和第 3 步完全相同，保证两组对照只差一个 QoS。',
      run: cut,
    },
    {
      title: '重连：QoS 2 重发，但订阅者仍只有一条',
      what: '同一个客户端对象重连，重发 DUP=1 的 QoS 2 PUBLISH，然后走完 PUBREC / PUBREL / PUBCOMP。',
      why: 'QoS 2 的接收方在收到 PUBREL 之前会记住报文标识符，重复的 PUBLISH 不会被再次投递。',
      run: (ctx) => reconnect(ctx, 2),
    },
  ],
  takeaways: [
    'QoS 1 的「至少一次」是字面意思：确认丢了就会重发，Broker 会再投递一次。消费端必须按业务键做幂等。',
    'DUP=1 只说明「这是重传」，不保证对方之前收到过；它也只在一跳之内有意义，Broker 转发时不会原样带过去。',
    'QoS 2 用报文标识符 + 两阶段握手去重，代价是多一次往返和双方都要保存状态。',
    '重发依赖会话：Clean Start = 0 且会话没过期，重连后才能接着上次的 QoS 流程。',
  ],
}
