// 实验 1：连接生命周期与心跳
import { DISCONNECT_REASON } from '@/lib/format'
import { check, field, info, rc, result } from './helpers'
import type { LabDef } from './types'

export const lifecycle: LabDef = {
  id: 'lifecycle',
  no: 1,
  title: '连接生命周期与心跳',
  goal: '看清一条 MQTT 连接从建立、保活到正常断开的全部报文，并和 EMQX 侧记录的会话信息逐项对上。',
  concepts: ['CONNECT / CONNACK', 'Keep Alive', 'PINGREQ / PINGRESP', 'DISCONNECT'],
  seconds: 12,
  view: 'packets',
  steps: [
    {
      title: '以 Keep Alive = 5 秒建立连接',
      what: '创建一个 MQTT 5.0 客户端，Clean Start = 1，Keep Alive 设为 5 秒，经 WebSocket 连到 EMQX。',
      why: 'CONNECT 是连接上的第一个报文，Keep Alive、Clean Start、会话过期间隔都在这里声明；CONNACK 的原因码为 0 才算连上。',
      async run(ctx) {
        const c = ctx.client('client', { keepalive: 5 })
        await c.connect()
        const connect = ctx.packets((p) => p.type === 'CONNECT')[0]
        const ack = c.connack.value
        const props = Object.entries(ack?.properties ?? {}).map(([k, v]) => `${k}=${v}`).join('，')
        return result([
          check('CONNECT 里的 Keep Alive', field(connect, 'Keep Alive') === '5 秒', field(connect, 'Keep Alive'), '5 秒'),
          info('CONNECT 连接标志', field(connect, '连接标志')),
          info('CONNECT 报文长度', `${connect?.bytes.length} 字节`),
          check('CONNACK 原因码', ack?.reasonCode === 0, rc(ack?.reasonCode), '0x00 成功'),
          check('Session Present', ack?.sessionPresent === false, String(ack?.sessionPresent ? 1 : 0), '0（Clean Start=1，不会有旧会话）'),
          info('EMQX 在 CONNACK 里告知的能力', props || '（无属性）'),
        ])
      },
    },
    {
      title: '等一个心跳周期，抓到 PINGREQ / PINGRESP',
      what: '什么都不发，等待约 5 秒，观察客户端自动发出的 PINGREQ 和 EMQX 回的 PINGRESP。',
      why: '连接空闲时客户端必须在 Keep Alive 时间内发点什么，否则 EMQX 会在 1.5 倍 Keep Alive 后判定对端已死并断开。心跳各只有 2 个字节。',
      async run(ctx) {
        const ack = ctx.get('client').connack.value!
        const req = await ctx.waitFor(() => ctx.packets((p) => p.type === 'PINGREQ')[0], 9000)
        const resp = await ctx.waitFor(() => ctx.packets((p) => p.type === 'PINGRESP')[0], 3000)
        return result([
          check('抓到 PINGREQ', !!req, req ? `CONNACK 之后 ${req.ts - ack.ts} ms 发出，${req.bytes.length} 字节` : '9 秒内没有抓到', '约 5000 ms 后'),
          check('抓到 PINGRESP', !!resp, resp && req ? `${resp.ts - req.ts} ms 后返回，${resp.bytes.length} 字节` : '没有抓到'),
        ], { note: 'mqtt.js 在连接空闲满一个 Keep Alive 周期时发送 PINGREQ；期间只要发过别的报文，计时就会重置。' })
      },
    },
    {
      title: '到 EMQX 侧核对这条连接',
      what: '调用 EMQX 的客户端查询接口，读取它记录的 keepalive、协议版本、clean_start 和在线状态。',
      why: '报文里声明的参数要以服务端实际采纳的为准（EMQX 可以用「服务端 Keep Alive」属性改写客户端的值）。',
      async run(ctx) {
        const id = ctx.get('client').opts.clientId
        const { client: c } = await ctx.api.emqxClient(id)
        return result([
          check('keepalive', c.keepalive === 5, `${c.keepalive} 秒`, '5 秒'),
          check('proto_ver', c.proto_ver === 5, String(c.proto_ver), '5'),
          check('clean_start', c.clean_start === true, String(c.clean_start), 'true'),
          check('connected', c.connected === true, String(c.connected), 'true'),
          info('会话过期间隔 expiry_interval', `${c.expiry_interval} 秒`),
          info('EMQX 统计的收 / 发报文数', `recv_pkt=${c.recv_pkt}，send_pkt=${c.send_pkt}`),
        ])
      },
    },
    {
      title: '正常断开，核对断开原因',
      what: '发送 DISCONNECT 后关闭连接，再到 ClickHouse 里查 EMQX 规则引擎落下来的连接事件。',
      why: '正常断开（有 DISCONNECT）和异常掉线（没有）在服务端是两种处理：前者丢弃遗嘱，后者发布遗嘱。事件经 Kafka 写入 ClickHouse，要等 1～3 秒才查得到。',
      async run(ctx) {
        const c = ctx.get('client')
        const id = c.opts.clientId
        await c.disconnect()
        const disc = ctx.packets((p) => p.type === 'DISCONNECT' && p.dir === 'out').at(-1)
        const gone = (await ctx.api.emqxClients({ like: id })).data.every((x) => x.clientid !== id)
        const ev = await ctx.waitFor(async () => (await ctx.api.connEvents({ clientid: id, limit: 10 })).find((e) => e.event === 'disconnected'), 10000, 700)
        const up = (await ctx.api.connEvents({ clientid: id, limit: 10 })).find((e) => e.event === 'connected')
        return result([
          check('发出了 DISCONNECT', !!disc, disc ? `原因码 ${rc(disc.reasonCode ?? 0)}，${disc.bytes.length} 字节` : '没有抓到'),
          check('EMQX 已清掉这个会话', gone, gone ? 'EMQX 客户端列表里已查不到这个 Client ID' : '会话还在', '会话过期间隔为 0，断开即清除'),
          check('查到 connected 事件', !!up, up ? `keepalive=${up.keepalive}，clean_start=${up.clean_start}，proto_ver=${up.proto_ver}` : '没有查到'),
          check('查到 disconnected 事件', !!ev, ev ? `reason=${ev.reason}${DISCONNECT_REASON[ev.reason] ? `（${DISCONNECT_REASON[ev.reason]}）` : ''}` : '10 秒内没有查到'),
        ], {
          note: ev?.reason === 'normal'
            ? 'reason=normal：EMQX 确认这是带 DISCONNECT 的正常断开。'
            : `实测结果与教科书不同：这台 EMQX 6.3.3 对 WebSocket 监听器上的正常断开，记录的 reason 是 ${ev?.reason ?? '（未知）'}，而不是 normal；同一套环境里走 TCP 的车端设备正常断开记录的是 normal。也就是说，区分「正常 / 异常」不能只看这个字段，要结合是否触发遗嘱（见实验 5）。`,
        })
      },
    },
  ],
  takeaways: [
    'CONNECT 声明参数，CONNACK 的原因码和 Session Present 才是最终结论；EMQX 还会在 CONNACK 属性里告诉客户端接收最大值、主题别名最大值等能力。',
    'Keep Alive 是客户端的承诺：空闲满一个周期就发 2 字节的 PINGREQ；服务端 1.5 倍周期内没收到任何报文就断开。',
    '正常断开要发 DISCONNECT。服务端据此丢弃遗嘱；会话是否保留取决于会话过期间隔。',
    'EMQX 记录的断开原因随监听器类型不同：本环境里 WebSocket 正常断开记为 internal_error，TCP 记为 normal。',
  ],
}
