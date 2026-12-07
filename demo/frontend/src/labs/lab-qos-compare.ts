// 实验 2：QoS 0 / 1 / 2 报文对比
import type { WirePacket } from '@/lib/mqttx'
import { check, flow, info, result, sumBytes } from './helpers'
import type { LabCtx, LabDef, StepResult } from './types'

const PAYLOAD = JSON.stringify({ speed: 62.4, soc: 78.5, note: 'qos-compare' })
const EXPECT: Record<number, string> = { 0: 'PUBLISH→', 1: 'PUBLISH→ ←PUBACK', 2: 'PUBLISH→ ←PUBREC PUBREL→ ←PUBCOMP' }

async function publishWith(ctx: LabCtx, qos: 0 | 1 | 2): Promise<StepResult> {
  const pub = ctx.get('pub')
  const sub = ctx.get('sub')
  const topic = ctx.store.topic as string
  const from = ctx.log.entries.value.at(-1)?.seq ?? 0
  const got0 = sub.messages.value.length
  const t0 = performance.now()
  await pub.publish(topic, PAYLOAD, { qos })
  const ms = performance.now() - t0
  await ctx.waitFor(() => sub.messages.value.length > got0, 3000, 30)
  // QoS 2 时订阅者一侧还要走完 PUBREC / PUBREL / PUBCOMP
  await ctx.waitFor(() => qos < 2 || ctx.packets((p) => p.seq > from && p.client === 'sub' && p.type === 'PUBCOMP').length > 0, 2000, 30)
  await ctx.sleep(80)
  const mine = (name: string) => ctx.packets((p: WirePacket) => p.seq > from && p.client === name)
  const pp = mine('pub')
  const sp = mine('sub')
  const out = pp.filter((p) => p.dir === 'out')
  const inn = pp.filter((p) => p.dir === 'in')
  const msg = sub.messages.value.at(-1)
  ctx.store.rows = { ...(ctx.store.rows ?? {}), [qos]: { packets: pp.length, flow: flow(pp), up: sumBytes(out), down: sumBytes(inn), ms, subFlow: flow(sp) } }
  return result([
    check('发布者一侧的报文', flow(pp) === EXPECT[qos], flow(pp), EXPECT[qos]),
    info('发布者线上字节', `上行 ${sumBytes(out)} B + 下行 ${sumBytes(inn)} B = ${sumBytes(pp)} B（其中载荷 ${PAYLOAD.length} B）`),
    info('发布调用耗时', qos === 0 ? `${ms.toFixed(1)} ms（写出即返回，不等任何确认）` : `${ms.toFixed(1)} ms（等确认流程走完）`),
    check('订阅者收到的 QoS', msg?.qos === qos, `QoS ${msg?.qos}`, `QoS ${qos}（取发布 QoS 与订阅 QoS 的较小值）`),
    info('订阅者一侧的报文', flow(sp)),
  ])
}

export const qosCompare: LabDef = {
  id: 'qos-compare',
  no: 2,
  title: 'QoS 0 / 1 / 2 报文对比',
  goal: '用同一条消息分别以三种 QoS 发布，数清每种 QoS 多出来的握手报文和字节数。',
  concepts: ['QoS 0 最多一次', 'QoS 1 至少一次', 'QoS 2 恰好一次', '报文标识符'],
  seconds: 5,
  view: 'packets',
  steps: [
    {
      title: '准备一个发布者和一个订阅者',
      what: '两个客户端都直连 EMQX；订阅者以 QoS 2 订阅实验主题。',
      why: '订阅 QoS 是「上限」：订阅者最终收到的 QoS = min(发布 QoS, 订阅 QoS)。订成 2 才能原样看到三种 QoS。',
      async run(ctx) {
        const topic = (ctx.store.topic = ctx.topic('msg'))
        const pub = ctx.client('pub')
        const sub = ctx.client('sub')
        await Promise.all([pub.connect(), sub.connect()])
        const granted = await sub.subscribe(topic, { qos: 2 })
        return result([
          info('实验主题', topic),
          check('SUBACK 授予的 QoS', granted[0]?.qos === 2, `QoS ${granted[0]?.qos}`, 'QoS 2'),
          info('载荷', `${PAYLOAD}（${PAYLOAD.length} 字节）`),
        ])
      },
    },
    {
      title: '以 QoS 0 发布',
      what: '发布一条 QoS 0 消息。',
      why: 'QoS 0 没有报文标识符、没有确认：发出去就算完，丢了谁也不知道。',
      run: (ctx) => publishWith(ctx, 0),
    },
    {
      title: '以 QoS 1 发布',
      what: '同样的载荷，以 QoS 1 发布。',
      why: 'QoS 1 多一个 PUBACK。发布者在收到 PUBACK 之前要一直保存这条消息，超时或重连后会重发，所以可能重复。',
      run: (ctx) => publishWith(ctx, 1),
    },
    {
      title: '以 QoS 2 发布',
      what: '同样的载荷，以 QoS 2 发布。',
      why: 'QoS 2 用四次握手：PUBREC 表示「收到了」，PUBREL / PUBCOMP 表示「可以忘掉这个标识符了」。Broker 靠报文标识符去重，实现恰好一次。',
      run: (ctx) => publishWith(ctx, 2),
    },
    {
      title: '生成对比表',
      what: '把前三步真实抓到的报文按 QoS 汇总。',
      why: '可靠性是用报文数、字节数和往返次数换来的，选 QoS 就是在做这个取舍。',
      async run(ctx) {
        const rows = ctx.store.rows as Record<number, { packets: number; flow: string; up: number; down: number; ms: number; subFlow: string }>
        const r = [0, 1, 2].map((q) => rows[q])
        return result([
          check('线上字节数 QoS 0 < QoS 1 < QoS 2', r[0].up + r[0].down < r[1].up + r[1].down && r[1].up + r[1].down < r[2].up + r[2].down,
            r.map((x, q) => `QoS ${q}: ${x.up + x.down} B`).join('，')),
          check('报文数 1 / 2 / 4', r[0].packets === 1 && r[1].packets === 2 && r[2].packets === 4, r.map((x) => x.packets).join(' / '), '1 / 2 / 4'),
        ], {
          table: {
            head: ['QoS', '发布者报文', '报文数', '上行字节', '下行字节', '合计', '发布耗时'],
            rows: r.map((x, q) => [`QoS ${q}`, x.flow, String(x.packets), `${x.up} B`, `${x.down} B`, `${x.up + x.down} B`, `${x.ms.toFixed(1)} ms`]),
          },
          note: 'QoS 1 的 PUBLISH 比 QoS 0 多 2 字节的报文标识符；EMQX 回给发布者的 PUBACK / PUBREC / PUBCOMP 各 6 字节（带原因码和属性长度）。',
        })
      },
    },
  ],
  takeaways: [
    'QoS 0：1 个报文，没有确认；QoS 1：2 个报文；QoS 2：4 个报文，往返两次。',
    '订阅者收到的 QoS 是发布 QoS 和订阅 QoS 的较小值，两段链路各自独立做确认。',
    '遥测这类高频、可丢的数据用 QoS 0 或 1；指令、计费这类不能重复执行的才值得用 QoS 2（或 QoS 1 + 业务幂等）。',
  ],
}
