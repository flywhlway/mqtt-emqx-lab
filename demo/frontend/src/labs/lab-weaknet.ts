// 实验 9：弱网、重连与离线补偿（车端）。这个实验的主角是后端的车辆模拟器，浏览器只负责下发故障和观察。
import { STATE_LABEL } from '@/lib/format'
import { check, info, result } from './helpers'
import type { LabCtx, LabDef } from './types'

const TUNNEL_S = 20

async function lateDropped(ctx: LabCtx): Promise<number | null> {
  const fromLive = ctx.live.pipeline?.flink?.jobs?.[0]?.late_records_dropped
  if (typeof fromLive === 'number') return fromLive
  const s = await ctx.api.pipelineStats().catch(() => null)
  return s?.flink?.jobs?.[0]?.late_records_dropped ?? null
}
/** 查这辆车最近一次下线事件的原因（事件经 Kafka 落到 ClickHouse，要等一两秒） */
async function oldConnReason(ctx: LabCtx): Promise<string> {
  const since = ctx.store.injectAt as number
  const ev = await ctx.waitFor(async () => (await ctx.api.connEvents({ clientid: ctx.vehicleId(), limit: 6 })).find((e) => e.event === 'disconnected' && e.ts >= since) ?? null, 8000, 1000)
  return ev ? `reason=${ev.reason}` : '8 秒内没有查到下线事件'
}
const qualityRow = async (ctx: LabCtx) => (await ctx.api.quality(30)).find((q) => q.device_id === ctx.vehicleId())

export const weaknet: LabDef = {
  id: 'weaknet',
  no: 9,
  title: '弱网、重连与离线补偿（车端）',
  goal: '让一辆车「进隧道」20 秒：看车端如何发现断网、退避重连、把离线期间的数据缓存下来并在恢复后补传，以及补传的数据在下游管道里是什么样子。',
  concepts: ['链路探活', '指数退避', '离线缓存与补传', '事件时间与迟到数据'],
  seconds: 55,
  view: 'vehicle',
  steps: [
    {
      title: '记录基线',
      what: '确认选中的车在线，记下它当前的补传计数、连接次数，以及数据管道里这辆车的补传行数和 Flink 的迟到丢弃数。',
      why: '后面每一步都是和这组基线比较增量。',
      async run(ctx) {
        const d = await ctx.waitFor(() => ctx.device(), 3000, 200)
        if (!d) throw new Error('还没有收到这辆车的实时数据，请确认实时通道已连接')
        const q = await qualityRow(ctx)
        const late = await lateDropped(ctx)
        ctx.store.base = { replayed: d.counters.replayed, buffered: d.counters.buffered, connects: d.counters.connects, replayRows: q?.replay_rows ?? 0, lateOver5s: q?.late_over_5s ?? 0, late }
        ctx.mark('记录基线', 'info')
        return result([
          check('车端状态', d.state === 'online', STATE_LABEL[d.state] ?? d.state, '在线'),
          info('连接参数', `QoS ${d.config.qos}，Clean Start=${d.config.clean_start ? 1 : 0}，会话过期 ${d.config.session_expiry_s} 秒，Keep Alive ${d.config.keepalive} 秒，每 ${d.config.interval_s} 秒上报一次`),
          info('车端计数', `累计补传 replayed=${d.counters.replayed}，连接次数 connects=${d.counters.connects}，当前缓存 ${d.buffer_len} 条`),
          info('ClickHouse 里这辆车近 30 分钟', q ? `原始 ${q.rows_raw} 行，其中补传 ${q.replay_rows} 行，重复 ${q.duplicates} 行` : '还没有数据'),
          info('Flink 迟到丢弃数 late_records_dropped', late === null ? '（读取失败）' : String(late)),
        ])
      },
    },
    {
      title: `注入「进隧道」故障 ${TUNNEL_S} 秒`,
      what: '让故障注入代理对这辆车的链路做双向黑洞：TCP 连接还在，但两个方向的数据都被丢弃。然后等车端自己发现。',
      why: '隧道、地库里的典型现象不是「连接断开」，而是「连接还在但不通」。TCP 不会立刻报错，车端只能靠应用层超时来发现：这里是连续等不到 PUBACK。',
      async run(ctx) {
        const t0 = Date.now()
        const id = ctx.vehicleId()
        ctx.onCleanup(() => ctx.api.clearFaults(id)) // 重置实验时顺手撤掉还没到期的故障
        await ctx.api.injectFault(id, { fault: 'tunnel', duration_s: TUNNEL_S })
        ctx.store.injectAt = t0
        const left = await ctx.waitFor(() => { const d = ctx.device(); return d && d.state !== 'online' ? d : null }, 16000, 200)
        const detectMs = Date.now() - t0
        // 车端已经放弃旧连接，但它发出的 DISCONNECT 和 TCP 关闭信号都被黑洞吞掉了：看看 EMQX 和云端此刻知不知道
        await ctx.sleep(1500)
        const c = (await ctx.api.emqxClient(id).catch(() => null))?.client
        const sh = ctx.shadow()
        const d = ctx.device()
        return result([
          check('车端发现链路不通', !!left, left ? `${(detectMs / 1000).toFixed(1)} 秒后离开在线状态 → ${STATE_LABEL[left.state] ?? left.state}` : '16 秒内仍显示在线'),
          info('车端给出的原因', d?.last_error || '（无）'),
          check('EMQX 仍以为它在线', c?.connected === true, `connected=${c?.connected}，Keep Alive ${c?.keepalive} 秒`, 'true：黑洞里 Broker 收不到任何关闭信号'),
          check('云端影子也还显示在线', sh?.online !== false, `online=${sh?.online}`, '在线：遗嘱要等 EMQX 判定掉线之后才会发布'),
          info('此刻离线缓存', `${d?.buffer_len ?? 0} 条`),
        ], { note: `车端关闭旧连接时发出的 DISCONNECT 到不了 EMQX。Broker 只能等 1.5 × Keep Alive（这里是 ${Math.round((c?.keepalive ?? 20) * 1.5)} 秒）收不到任何报文，才判定掉线并发布遗嘱。这次隧道只有 ${TUNNEL_S} 秒，所以云端全程不知道这辆车失联过。这段盲区就是 Keep Alive 要权衡的：设短了费流量和电量，设长了发现得晚。` })
      },
    },
    {
      title: '观察退避重连和缓存增长，直到恢复',
      what: '持续采样这辆车的状态，直到它重新在线。',
      why: '重连失败后等待时间逐次拉长（指数退避 + 随机抖动），避免成千上万辆车在基站恢复的瞬间同时冲击 Broker。断网期间采集并不停止，数据进本地缓存。',
      async run(ctx) {
        const attempts = new Map<number, number>()
        let peak = 0
        const t0 = Date.now()
        const back = await ctx.waitFor(() => {
          const d = ctx.device()
          if (!d) return null
          if (d.attempt > 0) attempts.set(d.attempt, d.retry_in_s)
          peak = Math.max(peak, d.buffer_len)
          return d.state === 'online' ? d : null
        }, 70000, 250)
        const seq = [...attempts.entries()].sort((a, b) => a[0] - b[0])
        const waits = seq.map(([, s]) => s)
        const increasing = waits.every((w, i) => i === 0 || w >= waits[i - 1])
        ctx.store.peak = peak
        ctx.store.backAt = Date.now()
        ctx.store.offlineS = (Date.now() - (ctx.store.injectAt as number)) / 1000
        return result([
          check('重新在线', !!back, back ? `注入故障后 ${ctx.store.offlineS.toFixed(1)} 秒恢复（本步等待 ${((Date.now() - t0) / 1000).toFixed(1)} 秒）` : '70 秒内没有恢复'),
          check('经历的重试', seq.length >= 1, seq.map(([n, s]) => `第 ${n} 次等 ${s} 秒`).join(' → ') || '没有观察到重试'),
          check('退避间隔逐次变长', seq.length < 2 || increasing, waits.join(' → ') + ' 秒', seq.length < 2 ? '只重试了一次，无从比较' : '递增'),
          check('离线缓存峰值', peak > 0, `${peak} 条`, '大于 0'),
        ], { note: `故障只持续 ${TUNNEL_S} 秒，但恢复时刻取决于下一次重试落在哪：退避越长，恢复得越晚。这是用恢复速度换 Broker 安全。` })
      },
    },
    {
      title: '恢复后：会话还在，缓存补传完毕',
      what: '检查重连时的 Session Present、补传计数和剩余缓存。',
      why: '车端用持久会话（Clean Start = 0），重连后 EMQX 里的订阅和排队的下行消息都还在；车端则把缓存的遥测按原始采集时间补发出去。',
      async run(ctx) {
        const base = ctx.store.base as { replayed: number; connects: number }
        const drained = await ctx.waitFor(() => { const d = ctx.device(); return d && d.state === 'online' && d.buffer_len === 0 ? d : null }, 20000, 250)
        const d = ctx.device()!
        const s = ctx.shadow()
        ctx.store.replayedDelta = d.counters.replayed - base.replayed
        return result([
          check('Session Present', d.session_present === true, String(d.session_present ? 1 : 0), '1'),
          check('缓存已清空', !!drained, `buffer_len=${d.buffer_len}`, '0'),
          check('补传条数', ctx.store.replayedDelta > 0, `replayed 增加 ${ctx.store.replayedDelta} 条（缓存峰值 ${ctx.store.peak} 条）`, '大于 0'),
          check('连接次数', d.counters.connects - base.connects === 1, `增加 ${d.counters.connects - base.connects} 次`, '增加 1 次'),
          info('云端按序号统计（影子 recv）', s?.recv ? `去重后 ${s.recv.unique} 条，重复 ${s.recv.duplicates} 条，缺失 ${s.recv.missing} 条，其中补传 ${s.recv.replayed} 条` : '（无）'),
          info('旧连接在 EMQX 侧的结局', await oldConnReason(ctx)),
        ], { note: '重连用的是同一个 Client ID。如果 EMQX 那头的旧连接还「活着」，新连接会接管会话并把旧连接踢掉，原因记为 takenover；如果断网比 1.5 倍 Keep Alive 还久，EMQX 会先一步按 keepalive_timeout 关掉旧连接并发布遗嘱。上面显示的是这次实际查到的原因。' })
      },
    },
    {
      title: '到 ClickHouse 里核对补传的数据',
      what: '查询数据质量接口，看这辆车新增了多少行「补传」数据、序号有没有缺口、有没有重复行。',
      why: '补传的消息带 replay 标记和原始采集时间。QoS 1 的补传可能重复，落库时要靠（设备 ID，序号）去重。',
      async run(ctx) {
        const base = ctx.store.base as { replayRows: number; lateOver5s: number }
        const want = ctx.store.replayedDelta as number
        const q = await ctx.waitFor(async () => { const r = await qualityRow(ctx); return r && r.replay_rows - base.replayRows >= Math.max(1, want) ? r : null }, 20000, 1500) ?? await qualityRow(ctx)
        const delta = (q?.replay_rows ?? 0) - base.replayRows
        const missing = q?.missing
        return result([
          check('ClickHouse 新增的补传行数', delta > 0, `${delta} 行（车端自报补传 ${want} 条）`, '大于 0'),
          check('序号缺口 missing', missing === 0, missing === undefined ? '接口没有返回这个字段' : `${missing}（序号 ${q?.min_seq} … ${q?.max_seq}，去重后 ${q?.rows_unique} 行）`, '0（断网期间的数据一条不少）'),
          info('重复行数 duplicates', `${q?.duplicates ?? 0} 行（原始 ${q?.rows_raw} 行）`),
          info('到达时已迟到超过 5 秒的行', `新增 ${(q?.late_over_5s ?? 0) - base.lateOver5s} 行，最大延迟 ${q?.max_lag_ms} ms`),
        ], { note: '统计范围是这辆车最近一次启动以来的数据。重复行数不为 0 也属正常：QoS 1 补传时如果 PUBACK 丢了就会重发，所以落库后要按（设备，序号）去重。' })
      },
    },
    {
      title: 'Flink 窗口：迟到的数据进不去',
      what: '把断网那段时间按 10 秒窗口切开，逐个比较：ClickHouse 明细里这辆车有几条，Flink 实时聚合结果里统计到几条。',
      why: 'Flink 按事件时间开 10 秒滚动窗口，水位线 = 已见到的最大事件时间 − 5 秒；水位线越过窗口末尾，窗口就关闭并输出。补传的数据带着十几秒前的时间戳到达，它所属的窗口早已关闭，只能被丢弃。',
      async run(ctx) {
        const base = (ctx.store.base as { late: number | null }).late
        const id = ctx.vehicleId()
        const W = 10000
        const from = Math.floor((ctx.store.injectAt as number) / W) * W
        const to = Math.ceil((ctx.store.backAt as number) / W) * W
        // 最后一个窗口要等水位线（事件时间 − 5 秒）越过窗口末尾才输出，再加上写入下游的时间
        const waitMs = Math.max(0, to + 9000 - Date.now())
        ctx.say(`等 ${(waitMs / 1000).toFixed(1)} 秒，让断网时段的最后一个窗口关闭并写入下游`)
        await ctx.sleep(waitMs)
        const loadAgg = async () => (await ctx.api.aggHistory(id, 5)).filter((a) => a.device_id === id && a.window_start >= from && a.window_start < to)
        const agg = await ctx.waitFor(async () => { const a = await loadAgg(); return a.some((x) => x.window_start === to - W) ? a : null }, 12000, 1500) ?? await loadAgg()
        const raw = (await ctx.api.telemetryHistory(id, 5, 1200)).filter((r) => r.ts >= from && r.ts < to)
        const seqs = new Map<number, Set<number>>()
        const replays = new Map<number, number>()
        for (const r of raw) {
          const w = Math.floor(r.ts / W) * W
          if (!seqs.has(w)) seqs.set(w, new Set())
          if (!seqs.get(w)!.has(r.seq) && r.replay) replays.set(w, (replays.get(w) ?? 0) + 1)
          seqs.get(w)!.add(r.seq)
        }
        const aggBy = new Map(agg.map((a) => [a.window_start, a.msg_count]))
        const clock = (ms: number) => new Date(ms).toTimeString().slice(0, 8)
        const rows: string[][] = []
        let sumRaw = 0
        let sumAgg = 0
        for (let w = from; w < to; w += W) {
          const n = seqs.get(w)?.size ?? 0
          const m = aggBy.get(w) ?? 0
          sumRaw += n
          sumAgg += m
          rows.push([`${clock(w)} – ${clock(w + W)}`, String(n), String(replays.get(w) ?? 0), aggBy.has(w) ? String(m) : '窗口没有输出', String(n - m)])
        }
        const late = await lateDropped(ctx)
        return result([
          check('断网时段内，明细库里的条数', sumRaw > 0, `${sumRaw} 条（${rows.length} 个窗口）`),
          check('同一时段 Flink 窗口统计到的条数', sumAgg < sumRaw, `${sumAgg} 条，比明细少 ${sumRaw - sumAgg} 条`, '少于明细（补传的数据没能进窗口）'),
          info('Flink 作业的 late_records_dropped', late === null || base === null ? '读取失败' : `${base} → ${late}`),
        ], {
          table: { head: ['窗口（事件时间）', '明细条数', '其中补传', 'Flink 统计条数', '差'], rows },
          note: '补传的数据到达时，所属窗口已经关闭的被丢弃，还没关闭的仍会被计入，所以各窗口差的条数不一样。明细数据在 ClickHouse 里一条不少，实时聚合里却少了一部分：离线补传的数据要靠明细重算，不能指望实时窗口。late_records_dropped 取自 Flink 的算子指标，更新有滞后，这里只作参考；可靠的证据是上面这张逐窗口对比表。',
        })
      },
    },
  ],
  takeaways: [
    '弱网下连接「假活」很常见：TCP 没断但数据不通。车端要靠应用层超时（等不到 PUBACK / PINGRESP）来发现；Broker 一侧只能等 1.5 倍 Keep Alive。',
    '重连必须退避并加抖动；断网期间的数据先进本地缓存，容量有限时要有丢弃策略。',
    '持久会话让重连后不必重新订阅，也不会丢离线期间的下行消息。',
    '补传的数据带原始采集时间：明细库按（设备，序号）去重后是完整的；实时窗口则会把它当作迟到数据丢弃。',
  ],
}
