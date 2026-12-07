// 实验 10：下行指令、持久会话与消息过期
import type { CommandRecord } from '@/lib/types'
import { check, info, result } from './helpers'
import type { LabCtx, LabDef } from './types'

const STATE_TEXT: Record<string, string> = { sending: '发送中', sent: '已发出，等待应答', ok: '执行成功', rejected: '车端拒绝', expired: '已过期' }
const cmdOf = async (ctx: LabCtx, id: string): Promise<CommandRecord | undefined> => (await ctx.api.commands(ctx.vehicleId(), 30)).find((c) => c.cmd_id === id)
const describe = (c: CommandRecord | undefined) => (c ? `${STATE_TEXT[c.state] ?? c.state}${c.latency_ms != null ? `，耗时 ${c.latency_ms} ms` : ''}${c.reply?.detail ? `（${c.reply.detail}）` : ''}` : '查不到这条指令')
const emqxSession = async (ctx: LabCtx) => (await ctx.api.emqxClient(ctx.vehicleId()).catch(() => null))?.client
/** 等车辆恢复在线并清空故障 */
const waitOnline = (ctx: LabCtx, ms: number) => ctx.waitFor(() => { const d = ctx.device(); return d && d.state === 'online' && Object.keys(d.faults).length === 0 ? d : null }, ms, 250)

export const command: LabDef = {
  id: 'command',
  no: 10,
  title: '下行指令、持久会话与消息过期',
  goal: '给车下发指令：在线时秒回；车辆离线时，短时效的指令过期作废，长时效的指令由持久会话在它回来后补投。同样是「过期」，有两条不同的路：Broker 在队列里丢弃，或者车端收到后自己拒绝。',
  concepts: ['请求 / 响应', '持久会话补投', '消息过期间隔', '飞行窗口 inflight', '车端二次校验'],
  seconds: 75,
  view: 'vehicle',
  steps: [
    {
      title: '车辆在线时下发「寻车」',
      what: '通过后端接口给选中的车下发 find_car 指令，等待应答。',
      why: '指令走 down/cmd 主题（QoS 1），带响应主题、关联数据和消息过期间隔；车端执行后把结果发到 up/reply。',
      async run(ctx) {
        if (!(await waitOnline(ctx, 5000))) throw new Error('这辆车当前不在线或还有故障在生效，等它恢复后重试，或重置实验换一辆车')
        const sent = await ctx.api.sendCommand({ device_id: ctx.vehicleId(), type: 'find_car' })
        const done = await ctx.waitFor(async () => { const c = await cmdOf(ctx, sent.cmd_id); return c && c.state !== 'sent' && c.state !== 'sending' ? c : null }, 8000, 300)
        return result([
          info('指令主题', sent.topic),
          info('响应主题 / 过期间隔', `${sent.response_topic} / ${sent.expiry_s} 秒`),
          check('指令状态', done?.state === 'ok', describe(done ?? await cmdOf(ctx, sent.cmd_id)), '执行成功'),
          check('往返耗时', (done?.latency_ms ?? 1e9) < 5000, done?.latency_ms != null ? `${done.latency_ms} ms（其中车端执行 ${done.reply?.exec_ms} ms）` : '（无）', '几百毫秒量级'),
        ])
      },
    },
    {
      title: '让车正常下线（熄火停车），会话保留',
      what: '停止这辆车的模拟器：它先发一条 offline 状态，再发 DISCONNECT。然后查询 EMQX，确认连接已断开而会话还在。',
      why: '下一步要验证「离线期间下发」，所以要让 EMQX 确切知道它离线了：此后发给它的消息才会进入会话的排队队列。正常下线时 Broker 立刻就知道；如果是进隧道那种「假活」，Broker 要等 1.5 倍 Keep Alive 才发现（见最后一步）。',
      async run(ctx) {
        const t0 = Date.now()
        const id = ctx.vehicleId()
        ctx.onCleanup(async () => { await ctx.api.startDevice(id); await ctx.api.clearFaults(id) }) // 重置实验时把车重新拉起来
        await ctx.api.stopDevice(id)
        ctx.store.offAt = t0
        const off = await ctx.waitFor(async () => { const c = await emqxSession(ctx); return c && c.connected === false ? c : null }, 8000, 300)
        return result([
          check('EMQX 认为这辆车已断开', !!off, off ? `${((Date.now() - t0) / 1000).toFixed(1)} 秒后 connected=false` : '8 秒内 EMQX 仍认为它在线'),
          check('会话仍被保留', !!off && off.expiry_interval > 0, off ? `expiry_interval=${off.expiry_interval} 秒，订阅 ${off.subscriptions_cnt} 条` : '（无）', '持久会话'),
          info('此刻排队消息数', `mqueue_len=${off?.mqueue_len ?? '—'}`),
        ], { note: '车辆连接时声明了会话过期间隔 3600 秒，所以断开后 EMQX 继续保留它的订阅，并替它接收发往 down/# 的消息。' })
      },
    },
    {
      title: '离线期间下发两条指令：5 秒过期和 60 秒过期',
      what: '连续下发 find_car（过期 5 秒）和 door_lock（过期 60 秒），然后查看 EMQX 为这辆车排了几条消息。',
      why: '车不在线，两条指令都进了 EMQX 的会话队列，各自开始倒计时。',
      async run(ctx) {
        const a = await ctx.api.sendCommand({ device_id: ctx.vehicleId(), type: 'find_car', expiry_s: 5 })
        const b = await ctx.api.sendCommand({ device_id: ctx.vehicleId(), type: 'door_lock', expiry_s: 60 })
        ctx.store.shortId = a.cmd_id
        ctx.store.longId = b.cmd_id
        ctx.store.sentAt = Date.now()
        await ctx.sleep(400)
        const c = await emqxSession(ctx)
        return result([
          info('已下发', `find_car #${a.cmd_id.slice(0, 6)}（5 秒过期），door_lock #${b.cmd_id.slice(0, 6)}（60 秒过期）`),
          check('车辆仍离线', c?.connected === false, `connected=${c?.connected}`, 'false'),
          check('EMQX 队列里的消息', c?.mqueue_len === 2, `mqueue_len=${c?.mqueue_len}`, '2'),
        ])
      },
    },
    {
      title: '车辆重新上线：短的被 Broker 丢弃，长的补投成功',
      what: '等 5 秒那条指令过期，再启动这辆车，看两条指令各自的结局。',
      why: '重连时 EMQX 把队列里的消息逐条出队：已过期的直接丢弃并计数，车端根本收不到；没过期的照常投递。',
      async run(ctx) {
        const waitMs = Math.max(0, (ctx.store.sentAt as number) + 6500 - Date.now())
        if (waitMs) ctx.say(`再等 ${(waitMs / 1000).toFixed(1)} 秒，让 5 秒那条在队列里过期`)
        await ctx.sleep(waitMs)
        await ctx.api.startDevice(ctx.vehicleId())
        const back = await waitOnline(ctx, 30000)
        const long = await ctx.waitFor(async () => { const c = await cmdOf(ctx, ctx.store.longId); return c && c.state !== 'sent' ? c : null }, 10000, 400)
        const short = await ctx.waitFor(async () => { const c = await cmdOf(ctx, ctx.store.shortId); return c && c.state !== 'sent' ? c : null }, 10000, 400)
        const c = await emqxSession(ctx)
        const dropped = c?.['send_msg.dropped.expired'] ?? 0
        return result([
          check('车辆恢复在线', !!back, back ? `下线 ${((Date.now() - (ctx.store.offAt as number)) / 1000).toFixed(1)} 秒后重新上线，Session Present=${back.session_present ? 1 : 0}` : '30 秒内没有恢复'),
          check('5 秒过期的 find_car', short?.state === 'expired', describe(short ?? await cmdOf(ctx, ctx.store.shortId)), '已过期'),
          check('它有没有到过车端', !!short && short.reply === null, short?.reply ? `车端回复了：${short.reply.result}` : '没有任何车端应答（reply 为空）', '没有：在 Broker 的队列里就被丢弃了'),
          check('60 秒过期的 door_lock', long?.state === 'ok', describe(long ?? await cmdOf(ctx, ctx.store.longId)), '恢复后补投并执行成功'),
          check('EMQX 本次连接内因过期丢弃的消息', dropped === 1, `send_msg.dropped.expired=${dropped}`, '1'),
        ], { note: 'door_lock 的耗时就是车辆离线的时长：指令一直在 EMQX 的会话队列里等它回来。send_msg.dropped.expired 是按连接统计的，每次重连从 0 开始。' })
      },
    },
    {
      title: '对照：链路刚不通、EMQX 还以为车在线时下发',
      what: '再次注入 15 秒隧道，但这次只等 1 秒就下发一条 5 秒过期的 find_car，然后等车恢复。',
      why: '此时 EMQX 认为连接正常，消息被立即写进 TCP（随后被黑洞吞掉）并进入飞行窗口等 PUBACK。消息过期间隔只管还没开始投递的消息；会话恢复时 EMQX 会原样重发飞行窗口里的消息，哪怕它早已过期。最后一道防线在车端：指令载荷里带着 expire_at，车端收到后自己再校验一次。',
      async run(ctx) {
        if (!(await waitOnline(ctx, 20000))) throw new Error('车辆还没完全恢复，稍后重试这一步')
        await ctx.sleep(1500)
        await ctx.api.injectFault(ctx.vehicleId(), { fault: 'tunnel', duration_s: 15 })
        await ctx.sleep(1000)
        const s1 = await emqxSession(ctx)
        const sent = await ctx.api.sendCommand({ device_id: ctx.vehicleId(), type: 'find_car', expiry_s: 5 })
        await ctx.sleep(400)
        const s2 = await emqxSession(ctx)
        ctx.say(`下发 #${sent.cmd_id.slice(0, 6)} 时 EMQX 侧：connected=${s1?.connected}；下发后 inflight_cnt=${s2?.inflight_cnt}，mqueue_len=${s2?.mqueue_len}`)
        await ctx.sleep(3000)
        const back = await waitOnline(ctx, 60000)
        // 云端先按超时把它标成 expired（此时 reply 为空），车端迟来的应答到了之后才带上 reply，所以要等到 reply 出现
        const fin = await ctx.waitFor(async () => { const c = await cmdOf(ctx, sent.cmd_id); return c && c.reply ? c : null }, 10000, 400) ?? await cmdOf(ctx, sent.cmd_id)
        const dropped = (await emqxSession(ctx))?.['send_msg.dropped.expired'] ?? 0
        const stale = fin?.reply?.result === 'stale'
        return result([
          check('下发时 EMQX 仍认为车在线', s1?.connected === true, `connected=${s1?.connected}`, 'true'),
          check('消息进了飞行窗口而不是队列', (s2?.inflight_cnt ?? 0) >= 1 && s2?.mqueue_len === 0, `inflight_cnt=${s2?.inflight_cnt}，mqueue_len=${s2?.mqueue_len}`, 'inflight_cnt ≥ 1，mqueue_len=0'),
          check('车辆恢复在线', !!back, back ? '已恢复' : '60 秒内没有恢复'),
          check('过期的指令仍被 EMQX 重发到了车端', !!fin?.reply, fin?.reply ? `下发 ${fin.latency_ms} ms 后车端给出应答（过期间隔只有 5000 ms）` : '车端没有应答', '车端收到并应答'),
          check('车端的处理', stale, fin?.reply ? `result=${fin.reply.result}：${fin.reply.detail}` : '（无应答）', 'result=stale，拒绝执行'),
          check('指令最终状态', fin?.state === 'expired', STATE_TEXT[fin?.state ?? ''] ?? String(fin?.state), '已过期'),
          check('EMQX 本次连接内因过期丢弃的消息', dropped === 0, `send_msg.dropped.expired=${dropped}`, '0（Broker 没有拦下它）'),
        ], {
          note: '两条 5 秒指令的最终状态都是「已过期」，但走的路完全不同。第 4 步那条在 Broker 的队列里被丢弃，车端从未见过它（reply 为空）；这一条已经在飞行窗口里，Broker 照常重发，是车端按载荷里的 expire_at 自己拒绝的（reply.result=stale）。如果车端不做这次校验，过期的「寻车」就会在十几秒后被执行。',
        })
      },
    },
  ],
  takeaways: [
    '下行指令 = QoS 1 + 持久会话 + 响应主题 / 关联数据。车不在线时，指令在 EMQX 的会话队列里等它。',
    '每条指令都要设消息过期间隔：寻车、开锁这类指令过了时效再执行，轻则打扰，重则有安全问题。',
    'Broker 的过期检查只覆盖还在队列里的消息。链路「假活」期间发出的消息已经在飞行窗口里，会话恢复后会被原样重发。',
    '所以指令载荷里要带绝对过期时间（expire_at），车端收到后再校验一次；云端不能把「Broker 会帮我过期」当成唯一防线。',
  ],
}
