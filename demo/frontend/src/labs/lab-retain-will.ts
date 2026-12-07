// 实验 5：保留消息与遗嘱消息
import { check, info, result } from './helpers'
import type { LabDef } from './types'

const LINK = 'lab-will'
const KEY = `ws:${LINK}`

export const retainWill: LabDef = {
  id: 'retain-will',
  no: 5,
  title: '保留消息与遗嘱消息',
  goal: '保留消息让新订阅者立刻拿到「最新状态」；遗嘱消息让 Broker 在客户端异常掉线时代它说一句话。两者合起来就是在线状态的标准做法。',
  concepts: ['RETAIN', '清除保留消息', 'Will Message', 'Will Delay Interval'],
  seconds: 12,
  view: 'packets',
  steps: [
    {
      title: '发布一条保留消息',
      what: '发布者向状态主题发布一条 RETAIN = 1 的 QoS 1 消息。',
      why: 'Broker 会为每个主题保存最后一条保留消息。此时还没有任何订阅者。',
      async run(ctx) {
        const topic = (ctx.store.state = ctx.topic('state'))
        ctx.trackRetained(topic)
        const pub = ctx.client('pub')
        await pub.connect()
        await pub.publish(topic, JSON.stringify({ online: true, ts: Date.now() }), { qos: 1, retain: true })
        const sent = ctx.packets((p) => p.type === 'PUBLISH' && p.dir === 'out').at(-1)
        const stored = await ctx.waitFor(async () => (await ctx.api.emqxRetained()).data.find((r) => r.topic === topic), 2000, 200)
        return result([
          check('PUBLISH 的 RETAIN 标志', sent?.retain === true, `RETAIN=${sent?.retain ? 1 : 0}`, '1'),
          check('EMQX 保留消息表里有这个主题', !!stored, stored ? `${stored.topic}，来自 ${stored.from_clientid}，QoS ${stored.qos}` : '没有查到'),
        ])
      },
    },
    {
      title: '新订阅者一订阅就收到',
      what: '一个全新的客户端连接后订阅该主题（发布早已结束）。',
      why: 'Broker 向新订阅补发保留消息，并把 RETAIN 置 1，告诉订阅者「这是存货，不是刚发生的」。',
      async run(ctx) {
        const topic = ctx.store.state as string
        const sub = ctx.client('observer')
        await sub.connect()
        await sub.subscribe(ctx.topic('#'), { qos: 1 })
        const suback = ctx.packets((p) => p.client === 'observer' && p.type === 'SUBACK').at(-1)
        await ctx.waitFor(() => sub.messages.value.length > 0, 2000, 20)
        const m = sub.messages.value[0]
        return result([
          check('订阅后立刻收到', !!m && m.topic === topic, m && suback ? `SUBACK 之后 ${m.ts - suback.ts} ms 收到 ${m.text}` : '2 秒内没有收到'),
          check('收到时的 RETAIN 标志', m?.retain === true, `RETAIN=${m?.retain ? 1 : 0}`, '1'),
        ])
      },
    },
    {
      title: '用空载荷清除保留消息',
      what: '向同一主题发布一条 RETAIN = 1、载荷为空的消息，再查 EMQX 的保留消息表。',
      why: '「保留 + 空载荷」是规范规定的删除方式。不清除的话，设备退役多年后新订阅者仍会收到它的旧状态。',
      async run(ctx) {
        const topic = ctx.store.state as string
        const sub = ctx.get('observer')
        const n0 = sub.messages.value.length
        await ctx.get('pub').publish(topic, '', { qos: 1, retain: true })
        const gone = await ctx.waitFor(async () => !(await ctx.api.emqxRetained()).data.some((r) => r.topic === topic), 2000, 200)
        await ctx.waitFor(() => sub.messages.value.length > n0, 1000, 20)
        const live = sub.messages.value.at(-1)
        return result([
          check('EMQX 保留消息表', !!gone, gone ? '已查不到这个主题' : '主题还在', '已删除'),
          info('在线订阅者收到的这条空消息', live && sub.messages.value.length > n0 ? `载荷 ${live.payload.length} 字节，RETAIN=${live.retain ? 1 : 0}（实时转发的消息不带保留标志）` : '没有收到'),
        ])
      },
    },
    {
      title: '遗嘱：异常掉线会触发',
      what: '一个带遗嘱的客户端经故障注入代理连接，随后让代理直接掐断它的 TCP 连接。',
      why: '遗嘱在 CONNECT 里预先交给 Broker。连接没有以 DISCONNECT 结束，Broker 就替它发布。',
      async run(ctx) {
        ctx.trackChaos(KEY)
        await ctx.api.chaosClear(KEY).catch(() => undefined)
        const topic = (ctx.store.will = ctx.topic('will'))
        const obs = ctx.get('observer')
        const dev = ctx.client('device-a', { via: 'chaos', link: LINK, will: { topic, payload: 'device-a 掉线了', qos: 1 } })
        await dev.connect()
        const connect = ctx.packets((p) => p.client === 'device-a' && p.type === 'CONNECT').at(-1)
        const n0 = obs.messages.value.length
        const t0 = Date.now()
        const r = await ctx.api.chaosCut(KEY)
        const got = await ctx.waitFor(() => obs.messages.value.slice(n0).find((m) => m.topic === topic), 3000, 20)
        return result([
          info('CONNECT 里带了遗嘱', connect?.summary ?? ''),
          check('代理掐断的连接数', r.links_cut === 1, String(r.links_cut), '1'),
          check('观察者收到遗嘱', !!got, got ? `掐线后 ${got.ts - t0} ms 收到「${got.text}」` : '3 秒内没有收到'),
        ])
      },
    },
    {
      title: '对照：正常断开不触发遗嘱',
      what: '另一个带同样遗嘱的客户端直连，然后发送 DISCONNECT 正常断开。',
      why: '收到原因码为 0 的 DISCONNECT 后，Broker 必须丢弃遗嘱。',
      async run(ctx) {
        const topic = ctx.store.will as string
        const obs = ctx.get('observer')
        const dev = ctx.client('device-b', { will: { topic, payload: 'device-b 掉线了', qos: 1 } })
        await dev.connect()
        const n0 = obs.messages.value.length
        await dev.disconnect()
        await ctx.sleep(1500)
        const got = obs.messages.value.slice(n0).filter((m) => m.topic === topic)
        const disc = ctx.packets((p) => p.client === 'device-b' && p.type === 'DISCONNECT').at(-1)
        return result([
          check('发出了 DISCONNECT', !!disc, disc ? disc.summary : '没有抓到'),
          check('1.5 秒内观察者收到的遗嘱', got.length === 0, `${got.length} 条`, '0 条'),
        ])
      },
    },
    {
      title: '遗嘱延迟：5 秒内重连，遗嘱被取消',
      what: '第三个客户端设置遗嘱延迟 5 秒、会话过期 30 秒。掐线后 1.5 秒让它重连，再等到第 6.5 秒。',
      why: '遗嘱延迟给短暂的网络抖动留了余地：在延迟到期前用同一个 Client ID 连回来，遗嘱就不发了，下游不会看到一次「假离线」。',
      async run(ctx) {
        const topic = ctx.store.will as string
        const obs = ctx.get('observer')
        const dev = ctx.client('device-c', { via: 'chaos', link: LINK, clean: false, sessionExpiry: 30, will: { topic, payload: 'device-c 掉线了', qos: 1, delay: 5 } })
        await dev.connect()
        const n0 = obs.messages.value.length
        const t0 = Date.now()
        const r = await ctx.api.chaosCut(KEY)
        await ctx.sleep(1500)
        dev.client!.reconnect()
        await ctx.waitFor(() => dev.state.value === 'connected', 3000, 30)
        ctx.say(`掐线后 ${Date.now() - t0} ms 已重新连上，继续等到遗嘱延迟到期之后`)
        await ctx.sleep(Math.max(0, 6500 - (Date.now() - t0)))
        const got = obs.messages.value.slice(n0).filter((m) => m.topic === topic)
        return result([
          check('代理掐断的连接数', r.links_cut === 1, String(r.links_cut), '1'),
          check('重连成功且会话恢复', dev.state.value === 'connected' && dev.sessionPresent.value === true, `状态 ${dev.state.value}，Session Present=${dev.sessionPresent.value ? 1 : 0}`),
          check(`掐线后 ${((Date.now() - t0) / 1000).toFixed(1)} 秒内观察者收到的遗嘱`, got.length === 0, `${got.length} 条`, '0 条（遗嘱被取消）'),
        ], { note: '另外两种情况的实测结果：延迟设为 3 秒且不重连，遗嘱在掐线后 3.0 秒发出；会话过期间隔为 0 时遗嘱延迟不起作用，掐线后约 0.1 秒就发出，因为会话一结束遗嘱就必须发布。' })
      },
    },
  ],
  takeaways: [
    '保留消息是「主题的最新状态」，每个主题只留一条；新订阅者收到时 RETAIN = 1。',
    '清除保留消息：向该主题发布 RETAIN = 1 的空载荷。',
    '遗嘱只在异常掉线时发布：网络断开、心跳超时、被踢。正常 DISCONNECT 不会触发。',
    '在线状态的常见做法：上线发保留的 online，遗嘱设为保留的 offline；再加几秒遗嘱延迟过滤网络抖动。',
  ],
}
