// 实验 6：共享订阅的负载均衡
import { check, info, result } from './helpers'
import type { LabDef } from './types'

const GROUP = 'lab-g'
const CONSUMERS = ['worker-1', 'worker-2', 'worker-3']

export const shared: LabDef = {
  id: 'share',
  no: 6,
  title: '共享订阅的负载均衡',
  goal: '同一个共享组里的消费者分摊消息，每条只给其中一个；普通订阅者则每条都收。',
  concepts: ['$share/{组}/{过滤器}', '消费组', '分发策略', '水平扩展'],
  seconds: 5,
  view: 'packets',
  steps: [
    {
      title: '3 个消费者加入共享组，另有 1 个普通订阅者',
      what: `三个客户端订阅 $share/${GROUP}/{主题}，一个客户端直接订阅 {主题}。`,
      why: '共享订阅的过滤器以 $share/组名/ 开头，后面才是真正的主题过滤器。组名相同的订阅者构成一个消费组。',
      async run(ctx) {
        const topic = (ctx.store.topic = ctx.topic('jobs'))
        const filter = `$share/${GROUP}/${topic}`
        const grants: string[] = []
        for (const name of CONSUMERS) {
          const c = ctx.client(name)
          await c.connect()
          const g = await c.subscribe(filter, { qos: 1 })
          grants.push(`${name}: QoS ${g[0]?.qos}`)
        }
        const normal = ctx.client('audit')
        await normal.connect()
        await normal.subscribe(topic, { qos: 1 })
        const subs = await ctx.api.emqxSubscriptions({ match_topic: topic, limit: 50 })
        const mine = subs.data.filter((s) => String(s.clientid).endsWith(ctx.uid))
        const zone = await ctx.api.emqxRaw('configs/global_zone').catch(() => null)
        ctx.store.strategy = zone?.mqtt?.shared_subscription_strategy
        return result([
          info('共享订阅过滤器', filter),
          check('三个消费者的 SUBACK', grants.length === 3, grants.join('，')),
          check('EMQX 订阅表里匹配该主题的订阅', mine.length === 4, mine.map((s) => s.topic.startsWith('$share') ? '共享' : '普通').join(' / '), '3 条共享 + 1 条普通'),
          info('EMQX 分发策略 shared_subscription_strategy', String(ctx.store.strategy ?? '（读取失败）')),
        ])
      },
    },
    {
      title: '发布 12 条消息，统计每个消费者收到几条',
      what: '发布者向 {主题} 依次发布 job-1 … job-12（QoS 1）。',
      why: '发布者不需要知道有没有共享组，照常发布到主题即可；分给谁由 Broker 按策略决定。',
      async run(ctx) {
        const topic = ctx.store.topic as string
        const pub = ctx.client('pub')
        await pub.connect()
        for (let i = 1; i <= 12; i++) await pub.publish(topic, `job-${i}`, { qos: 1 })
        const audit = ctx.get('audit')
        await ctx.waitFor(() => audit.messages.value.length >= 12 && CONSUMERS.reduce((n, c) => n + ctx.get(c).messages.value.length, 0) >= 12, 3000, 30)
        await ctx.sleep(200)
        const per = CONSUMERS.map((name) => ({ name, jobs: ctx.get(name).messages.value.map((m) => m.text.replace('job-', '')) }))
        const total = per.reduce((n, p) => n + p.jobs.length, 0)
        const all = per.flatMap((p) => p.jobs)
        ctx.store.before = Object.fromEntries(per.map((p) => [p.name, p.jobs.length]))
        return result([
          check('共享组合计收到', total === 12, `${total} 条`, '12 条'),
          check('没有任何一条被两个消费者同时收到', new Set(all).size === all.length, `${new Set(all).size} 个不同的任务 / 共 ${all.length} 次投递`),
          check('普通订阅者收到', audit.messages.value.length === 12, `${audit.messages.value.length} 条`, '12 条（每条都收）'),
          info('消费者收到消息时的主题', ctx.get(CONSUMERS[0]).messages.value[0]?.topic ?? '（该消费者没收到）'),
        ], {
          table: { head: ['消费者', '收到条数', '收到的任务编号'], rows: [...per.map((p) => [p.name, String(p.jobs.length), p.jobs.join(', ') || '—']), ['audit（普通订阅）', String(audit.messages.value.length), '1 … 12 全部']] },
          note: `本环境 EMQX 的策略是 ${ctx.store.strategy ?? 'round_robin'}：按发布者轮流分给组内成员，所以单个发布者连续发布时分布是均匀的。消费者收到的主题是原主题，不带 $share 前缀。`,
        })
      },
    },
    {
      title: '一个消费者下线，再发 6 条',
      what: 'worker-3 正常断开，然后发布 job-13 … job-18。',
      why: '组成员变化时 Broker 自动在剩下的成员间分发，这就是共享订阅能做水平扩缩容的原因。',
      async run(ctx) {
        const topic = ctx.store.topic as string
        const before = ctx.store.before as Record<string, number>
        await ctx.get('worker-3').disconnect()
        await ctx.sleep(200)
        const pub = ctx.get('pub')
        for (let i = 13; i <= 18; i++) await pub.publish(topic, `job-${i}`, { qos: 1 })
        await ctx.waitFor(() => ctx.get('audit').messages.value.length >= 18, 3000, 30)
        await ctx.sleep(200)
        const delta = CONSUMERS.map((name) => ({ name, n: ctx.get(name).messages.value.length - before[name], jobs: ctx.get(name).messages.value.slice(before[name]).map((m) => m.text.replace('job-', '')) }))
        return result([
          check('worker-1 + worker-2 新收到', delta[0].n + delta[1].n === 6, `${delta[0].n} + ${delta[1].n} 条`, '合计 6 条'),
          check('已下线的 worker-3 新收到', delta[2].n === 0, `${delta[2].n} 条`, '0 条'),
        ], { table: { head: ['消费者', '新收到', '任务编号'], rows: delta.map((d) => [d.name, String(d.n), d.jobs.join(', ') || '—']) } })
      },
    },
  ],
  takeaways: [
    '共享订阅让多个消费者分摊同一主题的消息，每条消息在组内只投递一次。',
    '不同组之间、共享组与普通订阅之间互不影响：各自都会收到全量。',
    '车联网里云端服务消费海量上行（遥测、事件）时，几乎都用共享订阅做水平扩展。',
    '共享订阅不保证同一设备的消息总落到同一个消费者；需要按设备保序时，把策略换成按 Client ID 或主题哈希。',
  ],
}
