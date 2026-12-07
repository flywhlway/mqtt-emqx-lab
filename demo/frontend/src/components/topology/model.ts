// 拓扑图的静态部分：节点坐标、边的路径、每个组件的讲解文案。实时数字在 useTopo.ts 里另算。
// 画布是 988 × 520 的 viewBox，坐标都是这个坐标系里的像素。

export interface NodeDef {
  id: string
  x: number
  y: number
  w: number
  h: number
  title: string
  /** 容器节点：只画外框和标题，里面还有子节点 */
  group?: boolean
  /** 详情面板用哪份文案（几个设备类型共用一份） */
  detail: string
}

export const VIEW = { w: 988, h: 520 }

export const NODES: NodeDef[] = [
  { id: 'devices', x: 16, y: 30, w: 124, h: 284, title: '设备', group: true, detail: 'devices' },
  { id: 'veh', x: 26, y: 64, w: 104, h: 70, title: '车辆', detail: 'devices' },
  { id: 'pile', x: 26, y: 146, w: 104, h: 70, title: '充电桩', detail: 'devices' },
  { id: 'sensor', x: 26, y: 228, w: 104, h: 70, title: '传感器', detail: 'devices' },
  { id: 'proxy', x: 182, y: 110, w: 108, h: 140, title: '故障注入代理', detail: 'proxy' },
  { id: 'emqx', x: 332, y: 30, w: 216, h: 332, title: 'EMQX', group: true, detail: 'emqx' },
  { id: 'listener', x: 346, y: 66, w: 188, h: 58, title: '监听器', detail: 'listener' },
  { id: 'auth', x: 346, y: 140, w: 188, h: 58, title: '认证与 ACL', detail: 'auth' },
  { id: 'session', x: 346, y: 214, w: 188, h: 58, title: '会话与路由', detail: 'session' },
  { id: 'rules', x: 346, y: 288, w: 188, h: 58, title: '规则引擎', detail: 'rules' },
  { id: 'svc', x: 620, y: 36, w: 150, h: 80, title: '云端业务服务', detail: 'svc' },
  { id: 'kafka', x: 620, y: 252, w: 150, h: 118, title: 'Kafka', detail: 'kafka' },
  { id: 'flink', x: 840, y: 176, w: 132, h: 80, title: 'Flink', detail: 'flink' },
  { id: 'clickhouse', x: 840, y: 300, w: 132, h: 80, title: 'ClickHouse', detail: 'clickhouse' },
  { id: 'api', x: 620, y: 430, w: 150, h: 72, title: '后端 API', detail: 'api' },
  { id: 'browser', x: 346, y: 430, w: 188, h: 72, title: '浏览器（本页面）', detail: 'browser' },
]

export interface EdgeDef {
  id: string
  /** SVG 路径，方向就是消息流动的方向 */
  d: string
  /** up 上行（青）/ down 下行（琥珀）/ query 查询与推送（中性） */
  dir: 'up' | 'down' | 'query'
  /** 速率标签的中心点；不给就不显示标签 */
  lx?: number
  ly?: number
}

export const EDGES: EdgeDef[] = [
  { id: 'dev_proxy', d: 'M140,150 H180', dir: 'up', lx: 161, ly: 132 },
  { id: 'proxy_emqx', d: 'M290,150 C320,150 312,95 344,95', dir: 'up', lx: 311, ly: 72 },
  { id: 'in1', d: 'M440,124 V138', dir: 'up' },
  { id: 'in2', d: 'M440,198 V212', dir: 'up' },
  { id: 'in3', d: 'M440,272 V286', dir: 'up' },
  { id: 'session_svc', d: 'M534,228 C578,228 570,58 618,58', dir: 'up', lx: 573, ly: 132 },
  { id: 'rules_kafka', d: 'M534,317 H618', dir: 'up', lx: 577, ly: 317 },
  { id: 'kafka_flink', d: 'M770,268 C808,268 794,200 838,200', dir: 'up', lx: 803, ly: 222 },
  { id: 'flink_kafka', d: 'M840,240 C808,240 818,296 772,296', dir: 'up', lx: 812, ly: 276 },
  { id: 'kafka_ch', d: 'M770,345 H838', dir: 'up', lx: 805, ly: 345 },
  { id: 'ch_api', d: 'M906,380 V466 H772', dir: 'query', lx: 906, ly: 426 },
  { id: 'api_browser', d: 'M620,466 H536', dir: 'query', lx: 577, ly: 466 },
  { id: 'svc_session', d: 'M620,98 C592,98 604,258 536,258', dir: 'down', lx: 598, ly: 196 },
  { id: 'emqx_proxy', d: 'M346,243 C314,243 322,212 292,212', dir: 'down', lx: 311, ly: 262 },
  { id: 'proxy_dev', d: 'M182,212 H142', dir: 'down', lx: 161, ly: 230 },
]

export interface NodeDoc {
  title: string
  /** 这个组件在链路里负责什么（2～3 句） */
  role: string
  /** 相关配置要点 */
  config: string[]
  /** 去哪个页面动手试 */
  links: Array<{ to: string; label: string }>
}

export const DOCS: Record<string, NodeDoc> = {
  devices: {
    title: '设备（模拟器）',
    role: '每台车辆、充电桩、传感器都是后端里一个独立的 MQTT 5 客户端，按上报间隔采样并发布遥测。断网时把数据攒进离线缓存（最多 900 条），重连后补传，补传的消息带 replay=1 和原始采集时间。',
    config: [
      'Client ID 与用户名都是设备 ID，ACL 只允许它碰自己的 up / down 主题',
      'Clean Start = 0、Session Expiry = 3600 秒：断线期间 Broker 为它保留订阅和待投递的指令',
      'Keep Alive 20 秒；遗嘱消息发到 up/status，内容是 offline',
      '重连用指数退避加随机抖动，避免大量设备同时重连',
    ],
    links: [{ to: '/devices', label: '去设备模拟器：改参数、注入故障' }],
  },
  proxy: {
    title: '故障注入代理',
    role: '夹在设备和 EMQX 之间的一层 TCP 转发，平时原样透传。需要演示弱网时，它按设备做手脚：加时延、丢上行、丢下行，或者直接掐断连接。设备和 Broker 都不知道它的存在，所以看到的就是真实的网络故障表现。',
    config: [
      '掐线（cut）：直接关 TCP，没有 DISCONNECT，Broker 会发遗嘱',
      '进隧道（tunnel）：双向丢包，心跳超时后两端各自判定掉线',
      '确认丢失（ack_loss）：只丢下行，消息到了但 PUBACK 回不来，设备重发造成重复',
      '弱网（weak）：每个报文加固定时延',
    ],
    links: [
      { to: '/devices', label: '去设备模拟器：对单台设备注入网络故障' },
      { to: '/labs', label: '去分步实验：跟着步骤做弱网实验' },
    ],
  },
  emqx: {
    title: 'EMQX 6.3',
    role: 'MQTT Broker，整条链路的枢纽。它维持所有设备的长连接，按主题把消息路由给订阅者，同时让规则引擎把数据送进 Kafka。图里把它内部拆成四层，点各层看细节。',
    config: [
      '认证用内置数据库（用户名 + 密码），授权用文件 ACL，未匹配一律拒绝',
      '会话队列上限 1000 条，Keep Alive 超时倍数 1.5',
      '保留消息开启：设备的在线状态用保留消息，后来的订阅者也能马上拿到',
    ],
    links: [
      { to: '/topics', label: '去主题与订阅：看路由表与保留消息' },
      { to: '/client', label: '去 MQTT 客户端：自己连上来收发' },
    ],
  },
  listener: {
    title: '监听器',
    role: '接受连接的入口。同一个 Broker 开了三种监听：明文 TCP、TLS、WebSocket，协议都是 MQTT，只是承载方式不同。设备走 TCP（经代理），浏览器里的客户端只能走 WebSocket。',
    config: ['TCP 1883、TLS 8883、WebSocket 8083（路径 /mqtt），映射到宿主机的端口见「MQTT 客户端」页', 'TLS 监听器配了实验用 CA，可做单向和双向认证', '单监听器最大连接数 20000'],
    links: [{ to: '/client', label: '去 MQTT 客户端：用 WebSocket 连接' }],
  },
  auth: {
    title: '认证与 ACL',
    role: 'CONNECT 时校验用户名密码（认证），之后每次发布、订阅都查 ACL（授权）。设备只能发布到自己的 up 分支、订阅自己的 down 分支，一台设备被攻破也碰不到别的车。失败事件由规则引擎通过 Webhook 推给后端做审计。',
    config: [
      'ACL 规则：allow publish iov/v1/+/+/${username}/up/#，allow subscribe iov/v1/+/+/${username}/down/#，其余 deny',
      '越权时的动作是 ignore：消息被悄悄丢弃，连接不断开',
      'ACL 判定结果缓存 1 分钟',
    ],
    links: [{ to: '/labs', label: '去分步实验：做一次越权访问实验' }],
  },
  session: {
    title: '会话与路由',
    role: '路由表记录「哪个主题过滤器被谁订阅」，消息来了按主题匹配后投递。会话保存每个客户端的订阅、未确认的 QoS 1/2 消息和离线期间排队的消息；持久会话让设备掉线重连后不丢指令。',
    config: [
      '云端业务服务订阅 iov/v1/+/+/+/up/#（QoS 1），所以每条上行消息都会投给它',
      '设备订阅自己的 down/cmd；设备离线时，指令在它的会话队列里等，直到消息过期',
      'CONNACK 里的 Session Present 告诉设备旧会话还在不在',
    ],
    links: [
      { to: '/topics', label: '去主题与订阅：看谁订阅了什么' },
      { to: '/devices', label: '去设备模拟器：掐线后观察 Session Present' },
    ],
  },
  rules: {
    title: '规则引擎',
    role: '用 SQL 处理流经 Broker 的消息和事件：FROM 写主题过滤器，SELECT 取字段，WHERE 做筛选，命中后执行动作。这里用它把遥测打平写进 Kafka、对电池温度和电量做即时阈值告警、把上下线事件和安全事件送出去。',
    config: [
      '遥测规则把 JSON 载荷里的字段取成列，连同 Broker 收到时间一起写入 iov.telemetry.raw',
      '告警规则 WHERE payload.battery_temp >= 55：逐条判断，延迟只有毫秒级',
      'Kafka 动作用设备 ID 做消息键，保证同一设备进同一分区',
    ],
    links: [{ to: '/pipeline?tab=rules', label: '去规则引擎：看 SQL、试跑、新建规则' }],
  },
  svc: {
    title: '云端业务服务 svc-backend',
    role: '后端进程里的一个 MQTT 客户端，代表「云端应用」。它订阅全部上行主题，维护每台设备的最新状态（云端视角），按序号数出丢失和重复；也负责下发指令并用关联数据对上应答。',
    config: [
      'Client ID 是 svc-backend-live，用超级用户身份连接，不受设备 ACL 限制',
      '下发指令时带 Response Topic、Correlation Data、Message Expiry Interval 三个 MQTT 5 属性',
      '设备页里「云端实收」那几列就是它数出来的',
    ],
    links: [
      { to: '/devices', label: '去设备模拟器：下发指令、对照云端实收' },
      { to: '/', label: '去总览大屏：看它收到的位置与状态' },
    ],
  },
  kafka: {
    title: 'Kafka',
    role: 'Broker 和后面的计算、存储之间的缓冲带。规则引擎只管把数据写进来；Flink 和 ClickHouse 各自按自己的速度消费，谁慢了、挂了，数据都还在 Kafka 里等着，不会反过来拖住 MQTT 这一侧。',
    config: [
      '5 个主题：iov.telemetry.raw（明细）、iov.telemetry.agg10s（窗口结果）、iov.alerts、iov.events.dtc、iov.conn.events',
      '按设备 ID 分区，单车有序',
      'Flink 与 ClickHouse 用不同的消费组，互不影响；积压（lag）反映各自的消费进度',
    ],
    links: [{ to: '/pipeline', label: '去管道总览：看位点、速率、积压' }],
  },
  flink: {
    title: 'Flink',
    role: '流计算。按事件时间（车端采集时间）把遥测切成 10 秒的滚动窗口，算每辆车的平均和最高车速、最高电池温度、最低电量，结果写回 Kafka。窗口平均车速超过 120 km/h 就产生「持续超速」告警——这种要看一段时间的判断，规则引擎逐条处理做不了。',
    config: [
      '水位线 = 事件时间 − 5 秒：允许数据晚到 5 秒，再晚的算迟到',
      '离线补传的数据事件时间太旧，所属窗口已关闭，会被计入「迟到丢弃」',
      '检查点保证作业重启后从上次位点继续，不丢不重',
    ],
    links: [
      { to: '/pipeline', label: '去管道总览：看作业、水位线、迟到丢弃' },
      { to: '/devices', label: '去设备模拟器：注入「持续超速」等窗口告警' },
    ],
  },
  clickhouse: {
    title: 'ClickHouse',
    role: '落库与查询。用 Kafka 引擎表消费各主题，经物化视图写进 MergeTree 表。总览页的历史曲线、延迟统计、数据质量，都是对它做 SQL 查询得到的。',
    config: [
      '遥测明细表用 ReplacingMergeTree，按（设备、采集时间、序号）去重',
      '重复行在后台合并时才删，查询加 FINAL 才是去重后的结果',
      '每行带三个时间戳：车端采集、Broker 收到、落库，延迟分解就是它们相减',
    ],
    links: [
      { to: '/pipeline?tab=quality', label: '去数据质量：看重复、补传、迟到' },
      { to: '/pipeline?tab=trace', label: '去链路追踪：查一条消息的落库时间' },
    ],
  },
  api: {
    title: '后端 API',
    role: 'FastAPI 进程。对浏览器提供 REST 接口（查 ClickHouse、调 EMQX 管理接口、操作模拟器），并通过一条 WebSocket 每秒推送一帧全局快照和各类事件。设备模拟器、故障注入代理、云端业务服务也都跑在这个进程里。',
    config: ['REST 走 /api，实时通道走 /ws/live', '快照每秒一帧，管道统计每 3 秒一次', '它只是观察和操作的入口，不在遥测的数据通路上'],
    links: [{ to: '/', label: '去总览大屏' }],
  },
  browser: {
    title: '浏览器（本页面）',
    role: '你现在看到的界面。所有数字都来自后端 API：实时部分走 WebSocket，历史部分走 REST 查询。「MQTT 客户端」页则不同——那是浏览器直接用 WebSocket 连 EMQX，本身就是一个 MQTT 客户端。',
    config: ['全应用共用一条 WebSocket，断了会按指数退避自动重连', '顶栏的「实时」指示灯就是这条通道的状态'],
    links: [{ to: '/client', label: '去 MQTT 客户端：让浏览器直接当一个客户端' }],
  },
}

export interface TourStep {
  title: string
  text: string
  nodes: string[]
  edges: string[]
}
export interface Tour {
  key: string
  label: string
  dir: 'up' | 'down'
  steps: TourStep[]
}

export const TOURS: Tour[] = [
  {
    key: 'up', label: '一条遥测的上行之旅', dir: 'up',
    steps: [
      {
        title: '车端采集', nodes: ['veh'], edges: [],
        text: '车辆按上报间隔采一次样：车速、SOC、电池温度、位置。每条样本打上采集时间 ts 和递增的序号 seq——后面判断丢没丢、重没重，靠的就是这个序号。',
      },
      {
        title: 'CONNECT 与鉴权', nodes: ['veh', 'proxy', 'listener', 'auth'], edges: ['dev_proxy', 'proxy_emqx', 'in1'],
        text: '发数据之前要先有连接。设备经代理向 EMQX 的 TCP 监听器发 CONNECT：Client ID、用户名密码、Keep Alive、Clean Start、Session Expiry、遗嘱。认证通过后 CONNACK 带回 Session Present，告诉设备旧会话还在不在。',
      },
      {
        title: 'PUBLISH', nodes: ['veh', 'proxy', 'listener', 'auth'], edges: ['dev_proxy', 'proxy_emqx', 'in1'],
        text: '遥测发布到 iov/v1/{租户}/veh/{设备ID}/up/telemetry，QoS 1。Broker 先查 ACL：这个用户只能发到自己的 up 分支。设备留着这条消息等 PUBACK，超时没等到就放进离线缓存，之后补传。',
      },
      {
        title: '路由与投递', nodes: ['auth', 'session', 'svc'], edges: ['in2', 'session_svc'],
        text: 'EMQX 拿主题去路由表里找订阅者。云端业务服务订阅了 iov/v1/+/+/+/up/#，于是消息投给它；Broker 同时给设备回 PUBACK。到这一步，「云端收到了」已经成立，耗时通常只有几毫秒。',
      },
      {
        title: '规则引擎 SQL', nodes: ['session', 'rules'], edges: ['in3'],
        text: '同一条消息还会经过规则引擎。FROM 能匹配上这个主题的规则逐条执行：一条把 JSON 载荷里的字段取成列，另外两条判断电池温度和电量的阈值，命中就立刻产生告警。',
      },
      {
        title: '写入 Kafka 分区', nodes: ['rules', 'kafka'], edges: ['rules_kafka'],
        text: '规则的动作把结果写进 Kafka 主题 iov.telemetry.raw，用设备 ID 做消息键。同一辆车的数据永远落在同一个分区，所以单车的数据在 Kafka 里是有序的。',
      },
      {
        title: 'Flink 窗口', nodes: ['kafka', 'flink'], edges: ['kafka_flink', 'flink_kafka'],
        text: 'Flink 按车端采集时间把数据切成 10 秒一个窗口，算出每辆车的平均车速等指标，写回 Kafka 的 iov.telemetry.agg10s。窗口要等水位线越过窗口结束时间才关闭，所以结果比原始数据晚十来秒。',
      },
      {
        title: 'ClickHouse 落库与查询', nodes: ['kafka', 'clickhouse', 'api', 'browser'], edges: ['kafka_ch', 'ch_api', 'api_browser'],
        text: 'ClickHouse 从 Kafka 攒批消费，写入明细表和聚合表，从车端采集到落库通常不到 1 秒。总览页的历史曲线就是后端 API 从这里查出来、再交给浏览器画的。',
      },
    ],
  },
  {
    key: 'down', label: '一条指令的下行之旅', dir: 'down',
    steps: [
      {
        title: '业务发起', nodes: ['browser', 'api', 'svc'], edges: [],
        text: '你在设备页点「锁车」。浏览器调后端 API，后端里的云端业务服务生成一个指令 ID，准备通过 MQTT 发给车辆。',
      },
      {
        title: '带响应主题与过期时间的 PUBLISH', nodes: ['svc', 'session'], edges: ['svc_session'],
        text: '业务服务向 iov/v1/{租户}/veh/{设备ID}/down/cmd 发布一条 QoS 1 消息，带三个 MQTT 5 属性：Response Topic（应答发到哪）、Correlation Data（指令 ID）、Message Expiry Interval（多少秒后作废）。',
      },
      {
        title: '会话队列代存', nodes: ['session'], edges: [],
        text: '车辆在线就立刻投递。离线也不要紧：车辆用的是持久会话，EMQX 把指令放进它的会话队列，等它重连。但如果超过了过期时间还没投出去，Broker 会直接丢弃——免得车辆半小时后上线，执行一条早就过时的「解锁」。',
      },
      {
        title: '车端执行', nodes: ['session', 'listener', 'proxy', 'veh'], edges: ['emqx_proxy', 'proxy_dev'],
        text: '指令经代理到达车辆。车端交给车内总线执行，要花几百毫秒；也可能拒绝，比如行驶中不允许解锁。',
      },
      {
        title: '应答', nodes: ['veh', 'proxy', 'listener', 'session', 'svc'], edges: ['dev_proxy', 'proxy_emqx', 'in1', 'in2', 'session_svc'],
        text: '车辆把执行结果发布到指令里指定的 Response Topic（自己的 up/reply），并原样带回 Correlation Data。应答走的是普通的上行路径。',
      },
      {
        title: '关联数据对账', nodes: ['svc', 'api', 'browser'], edges: ['api_browser'],
        text: '业务服务用 Correlation Data 找到对应的那条指令，把状态从「已发出」改成「成功」或「被拒」，并算出耗时。过期时间内一直没等到应答，就标记为「过期」。结果经 WebSocket 推到浏览器。',
      },
    ],
  },
]
