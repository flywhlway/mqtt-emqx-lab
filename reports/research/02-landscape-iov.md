# 02 · 产品格局与车联网领域事实清单

> 调研日期：2026-12-07。所有条目均为当日联网核实，版本号与配额会随时间变化，引用前请按来源 URL 复核。
> 约定：「官方数据」指厂商自己公布的压测或配额，未经第三方复现；「未核实」表示当日没有找到一手来源或来源互相矛盾。
> 取证方式：版本号优先取 GitHub Releases/Tags API 与官网下载页；功能边界取官方文档；法规标准取标准组织官网。

## A1. Eclipse Mosquitto（含 Cedalo Pro Edition 边界）

- 最新稳定版 2.1.4，发布公告日期 2026-11-17；同一公告还发布了 2.1.3（关键安全修复）和 2.0.23（2.0 分支安全修复），2.1.4 修的是 2.1.3 引入的旧式 sha512 密码校验回归。（来源：https://mosquitto.org/blog/ ，访问于 2026-12-07）
- 2.1.0 是 2.0 之后的首个功能版本，发布于 2026-01-29。（来源：https://mosquitto.org/blog/2026/01/version-2-1-0-released/ ，访问于 2026-12-07）
- 许可证为 EPL/EDL 双许可；实现 MQTT 5.0、3.1.1、3.1；官网定位是轻量、可运行于低功耗单板机到完整服务器。（来源：https://mosquitto.org/ ，访问于 2026-12-07）
- 实现语言为 C（GitHub 仓库主语言标注）。（来源：https://github.com/eclipse-mosquitto/mosquitto ，访问于 2026-12-07）
- 持久化：内置持久化默认关闭（`persistence false`），开启后写入单个文件 `mosquitto.db`，默认每 1800 秒自动落盘一次；2.1.0 新增 persist-sqlite 插件。（来源：https://mosquitto.org/man/mosquitto-conf-5.html ；https://mosquitto.org/blog/2026/01/version-2-1-0-released/ ，访问于 2026-12-07）
- 默认值（2.1 文档）：`max_queued_messages` 1000、`max_inflight_messages` 20、`max_packet_size` 2,000,000 字节（2.1.0 起由 MQTT 上限 256MB 改为该值）。（来源：https://mosquitto.org/man/mosquitto-conf-5.html ；https://mosquitto.org/blog/2026/01/version-2-1-0-released/ ，访问于 2026-12-07）
- 扩展机制：插件接口（`plugin` 配置项加载动态库，2.1.0 新增连接、订阅、出站消息等事件）与桥接（`connection` + `topic` 把主题同步到另一个 Broker）。（来源：https://mosquitto.org/man/mosquitto-conf-5.html ，访问于 2026-12-07）
- 2.1.0 起内置 WebSocket 实现（不再依赖 libwebsockets）、支持 PROXY protocol v1/v2、新增 `global_max_clients` / `global_max_connections`。（来源：https://mosquitto.org/blog/2026/01/version-2-1-0-released/ ，访问于 2026-12-07）
- 集群/高可用：官网把开源版功能列为「核心 MQTT 功能」，高可用、集成、REST API、持久化队列只出现在商业版 Pro Mosquitto 下；开源版没有集群能力，只能靠桥接互联。（来源：https://mosquitto.org/ ，访问于 2026-12-07）
- Cedalo Pro Mosquitto：商业产品，提供主备（active-passive）与双活（active-active）两种高可用模式、跨节点会话持久化、落盘的持久化队列，以及 Kafka、PostgreSQL、MongoDB、InfluxDB 等官方桥接。页面未给出连接数或吞吐数字，也未写明最大节点数。（来源：https://cedalo.com/mqtt-broker-pro-mosquitto/ ，访问于 2026-12-07）
- Cedalo 是 Mosquitto 开发的主要推动方，并提供商业支持。（来源：https://mosquitto.org/ ，访问于 2026-12-07）
- 官方公开规模数据：未核实。mosquitto.org 与 Cedalo 产品页当日均未见带条件的连接数或吞吐数字。

## A2. HiveMQ（Community Edition 与 Enterprise 边界）

- Community Edition（CE）最新发布 2026.5，GitHub 发布时间 2026-05-27；上一个版本 2025.5 发布于 2025-11-19。主干 README 与 `gradle.properties` 已经写成 2026.6，但该版本的发布页与下载包当日均不存在（404），不要把 2026.6 当成已发布版本。（来源：https://api.github.com/repos/hivemq/hivemq-community-edition/releases ；https://github.com/hivemq/hivemq-community-edition/releases/latest ，访问于 2026-12-07）
- CE 许可证 Apache-2.0，Java 实现；运行需 Java 11 及以上，编译与跑测试需 Java 21 及以上。（来源：https://github.com/hivemq/hivemq-community-edition ，访问于 2026-12-07）
- CE 支持 MQTT 3.1、3.1.1、5.0，README 称其为 HiveMQ 企业平台的基础。（来源：https://github.com/hivemq/hivemq-community-edition ，访问于 2026-12-07）
- CE 扩展机制：Java Extension SDK（认证、授权、报文拦截、客户端初始化等），另有可嵌入 Java 应用的 embedded 模式。（来源：https://github.com/hivemq/hivemq-community-edition ，访问于 2026-12-07）
- 集群仅商业版提供：HiveMQ 员工在官方论坛明确答复 CE 不支持集群，也没有加入计划（2021-09、2021-10 的答复），2023-02 的答复仍建议需要高可用和水平扩展时用企业版。该结论来自论坛而非当前版本的对比表，引用时注明年份。（来源：https://community.hivemq.com/t/cluster-support-in-community-edition-ce/737 ，访问于 2026-12-07）
- CE 没有 Control Center 管理界面；ACL 可通过开源 RBAC 扩展实现，mTLS 在 CE 可用。（来源：https://community.hivemq.com/t/frequently-asked-questions-about-hivemq-ce/2043 ，访问于 2026-12-07）
- CE 持久化：Wiki 配置页给出 `<persistence><mode>in-memory</mode></persistence>`，该模式下会话、排队消息、遗嘱、保留消息、订阅都只在内存，停机即丢。默认模式是否为文件持久化，该页未写明，记为未核实。（来源：https://github.com/hivemq/hivemq-community-edition/wiki/Configuration ，访问于 2026-12-07）
- 企业版（HiveMQ Platform）当前文档最新为 4.57（由升级指南「4.56 to 4.57」推断），LTS 版本有 4.9、4.28、4.55。（来源：https://docs.hivemq.com/hivemq/latest/upgrade/index.html ，访问于 2026-12-07）
- 企业版集群为无主架构，对外表现为一个逻辑 Broker，节点发现支持静态列表、组播、广播或自定义扩展。（来源：https://docs.hivemq.com/hivemq/latest/user-guide/cluster.html ，访问于 2026-12-07）
- 官方规模数据：2023-03-14 公布 2 亿并发连接压测，2000 万发布者 + 1.8 亿订阅者、2 亿个唯一主题、峰值 100 万 PUBLISH/秒、37 分钟匀速建连，运行在公有云集群上。新闻稿本身未写节点数与版本；「40 节点、AWS、HiveMQ 4.11」只在搜索摘要里看到，未在一手页面逐字核对。（来源：https://www.hivemq.com/news/hivemq-achieves-200-million-concurrent-connections-mqtt-platform/ ，访问于 2026-12-07）

## A3. NanoMQ（边缘场景）

- 最新发布 0.25.7，GitHub 发布时间 2026-10-21；发布说明自称是 0.25.7 的首个 beta，并宣布可运行于 Zephyr RTOS。0.25.x 之前的若干版本在 GitHub 上标记为 pre-release。（来源：https://api.github.com/repos/nanomq/nanomq/releases ，访问于 2026-12-07）
- 许可证 MIT，纯 C 实现，项目归属 LF Edge。（来源：https://github.com/nanomq/nanomq ，访问于 2026-12-07）
- 架构：基于 NNG 的异步 I/O 与内置 Actor 模型，多线程利用多核。（来源：https://nanomq.io/docs/en/latest/ ，访问于 2026-12-07）
- 协议：支持 MQTT 5.0、3.1.1、3.1；README 注明 MQTT 5.0 中的 Auth 与 Server Redirection 两项未支持。（来源：https://github.com/nanomq/nanomq ，访问于 2026-12-07）
- 多协议与网关：MQTT over QUIC、WebSocket、nanomsg/NNG、ZeroMQ 网关、DDS 代理（基于 CycloneDDS）、SOME/IP 网关。（来源：https://nanomq.io/docs/en/latest/ ；https://github.com/nanomq/nanomq ，访问于 2026-12-07）
- 数据集成：MQTT 桥接（含 AWS IoT Core 桥接、QUIC 桥接）、SQL 规则引擎、WebHook、HTTP API，可与 eKuiper 做边缘流处理。（来源：https://nanomq.io/docs/en/latest/ ，访问于 2026-12-07）
- 持久化：SQLite，用途是桥接的离线缓存和预置会话的 QoS 消息缓存；`disk_cache_size` 默认 102400 条，`flush_mem_threshold` 默认 100 条。（来源：https://nanomq.io/docs/en/latest/config-description/broker.html ，访问于 2026-12-07）
- 官方资源占用说法：最小功能集下启动占用小于 200KB。文档同时称可达「百万级 TPS」「多核上比 Mosquitto 快至 10 倍」，但未给硬件与负载条件，不宜当作可引用的基准。（来源：https://nanomq.io/docs/en/latest/ ，访问于 2026-12-07）
- 有条件的官方压测（EMQ 博客，2023-04-24，NanoMQ 0.17.0，单节点 AWS c5.4xlarge 16 vCPU/32GB，无 TLS 无认证）：100 万连接时最大内存 6.9G、平均发布到订阅时延 3.16 ms。版本已很旧，仅作量级参考。（来源：https://www.emqx.com/en/blog/open-mqtt-benchmarking-comparison-emqx-vs-nanomq ，访问于 2026-12-07）
- 集群：官方文档首页与 README 的功能列表均未出现集群；按「不支持集群，靠桥接向上汇聚」理解，但没有找到官方的否定性表述，记为未核实。

## A4. VerneMQ（许可证与维护现状）

- 最新稳定版 2.2.1，GitHub 发布时间 2026-09-17；2.2.0 发布于 2026-08-09。仓库当日仍有提交（最近推送 2026-12-06），未归档。（来源：https://api.github.com/repos/vernemq/vernemq/releases ；https://github.com/vernemq/vernemq ，访问于 2026-12-07）
- 源码许可证 Apache-2.0，Erlang 实现。（来源：https://github.com/vernemq/vernemq ，访问于 2026-12-07）
- 官方二进制包与 Docker 镜像自 1.10.0 起受 VerneMQ EULA 约束，需显式接受（`accept_eula = yes` 或环境变量 `DOCKER_VERNEMQ_ACCEPT_EULA=yes`），否则装得上但起不来。（来源：https://docs.vernemq.com/1.10.0/installation/accepting-the-vernemq-eula ，访问于 2026-12-07）
- 官方许可页写明：开源项目适用 Apache 2.0；商业发行版适用 VerneMQ EULA 或与 Octavo Labs AG 的商业协议。「商用官方包需付费订阅」的说法来自官方博客与下载页的搜索摘要，未逐字核对原文，写入正文前请复核。自行从源码构建则只受 Apache-2.0 约束。（来源：https://vernemq.com/vernemq-licenses.html ；https://www.vernemq.com/blog/2019/11/26/vernemq-end-user-license-agreement.html ，访问于 2026-12-07）
- 维护方：官网页脚主体为瑞士 Octavo Labs AG，提供商业支持。（来源：https://vernemq.com/ ，访问于 2026-12-07）
- 协议：实现 MQTT 3.1、3.1.1、5.0。（来源：https://github.com/vernemq/vernemq ，访问于 2026-12-07）
- 集群：开源版即带集群，客户端可连任意节点；节点间共享客户端与会话信息及集群元数据，支持网络分区后自动愈合。（来源：https://docs.vernemq.com/vernemq-clustering/introduction ，访问于 2026-12-07）
- 持久化：离线消息存储基于 LevelDB；默认消息存储后端不会把已持久化的 QoS 1/2 消息复制到其他节点，节点离开集群时其上的离线消息会丢。（来源：https://github.com/vernemq/vernemq ；https://docs.vernemq.com/vernemq-clustering/introduction ，访问于 2026-12-07）
- 扩展机制：Erlang 插件、内置 Lua 脚本引擎（带 Postgres、MySQL、MongoDB、Redis、Memcached 驱动）、WebHook。（来源：https://vernemq.com/ ，访问于 2026-12-07）
- 官方规模数据：官网只有「可处理百万以上连接」的定性说法，没有带条件的基准数字，记为未核实。（来源：https://vernemq.com/ ，访问于 2026-12-07）

## A5. RabbitMQ 的 MQTT 支持

- RabbitMQ 最新稳定版 4.4.1，GitHub 发布时间 2026-11-16；同日发布 4.3.8。（来源：https://api.github.com/repos/rabbitmq/rabbitmq-server/releases ，访问于 2026-12-07）
- MQTT 以随发行版附带的插件提供，需在所有节点执行 `rabbitmq-plugins enable rabbitmq_mqtt`；4.4 文档列出的协议版本为 3.1、3.1.1、5.0。（来源：https://www.rabbitmq.com/docs/mqtt ，访问于 2026-12-07）
- 原生 MQTT 从 3.12 开始：此前插件把 MQTT 转成 AMQP 0-9-1 再进核心，3.12 起直接解析 MQTT 并投递到队列。（来源：https://www.rabbitmq.com/blog/2023/03/21/native-mqtt ，访问于 2026-12-07）
- MQTT 5.0 从 3.13 开始支持。（来源：https://www.rabbitmq.com/blog/2023/07/21/mqtt5 ，访问于 2026-12-07）
- 不支持 QoS 2：MQTT 3.x 客户端以 QoS 2 发布会被降级为 QoS 1；MQTT 5.0 客户端会被断开（原因码 155），服务端通告 Maximum QoS = 1。（来源：https://www.rabbitmq.com/docs/mqtt ，访问于 2026-12-07）
- 其它限制（4.4 文档）：不支持共享订阅；保留消息只存本节点、不在集群内复制，且通配符订阅收不到保留消息；默认保留消息存储 DETS 每个 vhost 上限 2GB；不支持 MQTT 5 的 AUTH 重认证。（来源：https://www.rabbitmq.com/docs/mqtt ，访问于 2026-12-07）
- 主题映射：MQTT 的 `/` 会被转成 AMQP 路由键的 `.`，因此主题里应避免出现点号。（来源：https://www.rabbitmq.com/docs/mqtt ，访问于 2026-12-07）
- 队列类型：MQTT 订阅默认落在 classic queue；可选 quorum queue（需至少 3 副本，不适合连接频繁抖动或订阅者极多的场景）；clean session 的 QoS 0 订阅使用不落盘的 MQTT QoS 0 队列类型，过载时会丢消息（`mqtt.mailbox_soft_limit` 默认 200）。（来源：https://www.rabbitmq.com/docs/mqtt ，访问于 2026-12-07）
- 官方规模数据（2023-03-21 博客，3.12 对比 3.11，3 节点集群，连接只发保活，调小 TCP 缓冲并关闭管理端指标）：100 万连接内存由约 301.1 GiB 降到 18.7 GiB。（来源：https://www.rabbitmq.com/blog/2023/03/21/native-mqtt ，访问于 2026-12-07）
- 许可证：服务端及一级（核心）插件源码为 MPL 2.0。实现语言未在本次调研中逐字核对（通行说法为 Erlang）。（来源：https://raw.githubusercontent.com/rabbitmq/rabbitmq-server/main/LICENSE ，访问于 2026-12-07）

## A6. 云托管：AWS IoT Core 与阿里云

### AWS IoT Core

- 协议：基于 MQTT 3.1.1 与 MQTT 5.0 规范实现并有差异，支持两个版本的客户端互通；MQTT 3 与 MQTT 5 的持久会话不能互相恢复。（来源：https://docs.aws.amazon.com/iot/latest/developerguide/mqtt.html ，访问于 2026-12-07）
- QoS：只支持 0 和 1，明确不支持 QoS 2。（来源：https://docs.aws.amazon.com/iot/latest/developerguide/mqtt.html ，访问于 2026-12-07）
- 单连接发布速率 100 次/秒、单连接吞吐 512 KB/秒、消息大小上限 128 KB，三项均不可调。（来源：https://docs.aws.amazon.com/general/latest/gr/iot-core.html ，访问于 2026-12-07）
- 主题长度 256 字节、主题最多 7 个斜杠、Client ID 128 字节、单连接订阅数 50（可调）、同一 Client ID 每秒 1 次 CONNECT。（来源：https://docs.aws.amazon.com/general/latest/gr/iot-core.html ，访问于 2026-12-07）
- 持久会话默认过期 3600 秒（可申请调高），会话过期后排队消息被丢弃但仍计费；保活上限 1200 秒，小于 30 秒按 30 秒处理。（来源：https://docs.aws.amazon.com/general/latest/gr/iot-core.html ；https://docs.aws.amazon.com/iot/latest/developerguide/mqtt.html ，访问于 2026-12-07）
- 账户级默认配额（多数区域，可调）：并发连接 500,000、入站发布 20,000 次/秒、建连 3,000 次/秒；部分区域默认值低一个量级。（来源：https://docs.aws.amazon.com/general/latest/gr/iot-core.html ，访问于 2026-12-07）
- 保留消息：支持，但通配符订阅在订阅时不会收到保留消息，必须精确匹配主题。（来源：https://docs.aws.amazon.com/iot/latest/developerguide/mqtt.html ，访问于 2026-12-07）

### 阿里云物联网平台

- 该产品文档在帮助中心标注为「文档停止维护」，MQTT 协议规范页最后更新于 2023-12-10，下列事实以该页为准。（来源：https://help.aliyun.com/zh/iot/user-guide/mqtt-protocol ，访问于 2026-12-07）
- 兼容 MQTT 5.0、3.1.1、3.1；使用 MQTT 5.0 需先购买企业版实例。（来源：https://help.aliyun.com/zh/iot/user-guide/mqtt-protocol ，访问于 2026-12-07）
- 支持 QoS 0 和 QoS 1，不支持 QoS 2；不支持订阅端 QoS，消息 QoS 以发布方为准。（来源：https://help.aliyun.com/zh/iot/user-guide/mqtt-protocol ，访问于 2026-12-07）
- 协议差异列表写明不支持 will 与 retain；但同页的 MQTT 5.0 订阅选项段落又解释了 Retain As Publish 与 Retain Handling（后者描述订阅时是否下发保留消息），遗嘱没有对应段落。保留消息在 MQTT 5.0 企业版实例上是否可用，页面前后表述不一致，记为存疑。（来源：https://help.aliyun.com/zh/iot/user-guide/mqtt-protocol ，访问于 2026-12-07）
- 单条消息大小、单设备限流等数值：使用限制页当日返回 404，未核实。

### 阿里云云消息队列 MQTT 版

- 使用限制页更新于 2026-10-28。（来源：https://help.aliyun.com/zh/apsaramq-for-mqtt/mqtt-upgraded/product-overview/limits ，访问于 2026-12-07）
- QoS 2 有条件支持：`cleanSession=true` 时 QoS 可为 0、1、2；`cleanSession=false` 时不支持 QoS 0 和 QoS 2，只能用 QoS 1。（来源：https://help.aliyun.com/zh/apsaramq-for-mqtt/mqtt-upgraded/product-overview/limits ，访问于 2026-12-07）
- 暂不支持遗嘱消息与保留消息。（来源：https://help.aliyun.com/zh/apsaramq-for-mqtt/mqtt-upgraded/product-overview/limits ，访问于 2026-12-07）
- 消息大小上限 64 KB，超限丢弃；Topic 总长 3～64 字符；Client ID 不超过 64 字符；单客户端最多订阅 30 个 Topic；最大心跳间隔 8 分钟。（来源：https://help.aliyun.com/zh/apsaramq-for-mqtt/mqtt-upgraded/product-overview/limits ，访问于 2026-12-07）
- 离线消息仅在 QoS=1 且 `cleanSession=false` 时保留，最长 3 天且不保证存满，每实例最多 100 万条，超出从最早的开始清理。（来源：https://help.aliyun.com/zh/apsaramq-for-mqtt/mqtt-upgraded/product-overview/limits ，访问于 2026-12-07）

## A 节对比表（只填已核实的格）

| 产品 | 最新稳定版（发布日期） | 许可证 | 语言 | MQTT 5.0 | 集群/高可用 | 持久化 | 扩展与集成 | 官方规模数据 |
|---|---|---|---|---|---|---|---|---|
| Mosquitto | 2.1.4（2026-11-17） | EPL/EDL | C | 支持 | 开源版无；Cedalo Pro 商业版有主备与双活 | 单文件 `mosquitto.db`（默认关）；2.1 起有 SQLite 插件 | 插件接口、桥接 | 未核实 |
| HiveMQ CE | 2026.5（2026-05-27） | Apache-2.0 | Java | 支持 | 无，仅商业版有 | 可配 in-memory；默认模式未核实 | Java Extension SDK | — |
| HiveMQ Platform（商业） | 4.57（日期未核实） | 商业 | Java | 支持 | 无主集群 | 未核实 | 企业扩展（CE 不可用） | 2 亿连接、100 万 PUBLISH/秒（2023-03，厂商压测） |
| NanoMQ | 0.25.7（2026-10-21） | MIT | C | 支持（缺 Auth、Server Redirection） | 未核实（功能列表未见） | SQLite 缓存 | 桥接、规则引擎、WebHook、多协议网关 | 100 万连接内存 6.9G（0.17.0，单节点 16C32G） |
| VerneMQ | 2.2.1（2026-09-17） | 源码 Apache-2.0；官方包受 EULA 约束 | Erlang | 支持 | 开源版自带集群 | LevelDB，离线消息不跨节点复制 | Erlang 插件、Lua、WebHook | 未核实 |
| RabbitMQ（MQTT 插件） | 4.4.1（2026-11-16） | MPL 2.0 | 未核实 | 3.13 起支持，无 QoS 2、无共享订阅 | 有（RabbitMQ 集群，保留消息不复制） | classic / quorum 队列 | RabbitMQ 交换机与插件体系 | 100 万连接 18.7 GiB（3.12，3 节点，仅保活） |
| AWS IoT Core | 托管服务 | 商业 | — | 支持（有差异），无 QoS 2 | 托管 | 持久会话默认 1 小时 | 规则引擎等（本次未展开） | 默认 50 万并发连接/账户（可调） |
| 阿里云物联网平台 | 托管服务（文档停止维护） | 商业 | — | 企业版实例支持，无 QoS 2 | 托管 | 未核实 | 未核实 | 未核实 |
| 阿里云 MQTT 版 | 托管服务 | 商业 | — | 未核实 | 托管 | 离线消息最长 3 天 | 未核实 | 未核实 |

参照：EMQX 当日 GitHub 最新发布为 6.3.3（标注 Enterprise LTS，2026-11-11），5.x 维护分支为 e5.9.4（2026-11-27）与 e5.8.12 LTS（2026-11-26）。（来源：https://api.github.com/repos/emqx/emqx/releases ，访问于 2026-12-07）

EMQX 许可证提示：仓库主干 LICENSE 为 Business Source License 1.1，适用范围写的是「EMQX 5.9.0 及之后版本」，附加授权条款从「允许单节点生产使用」起头（后续条款本次未展开阅读）。正文若写「EMQX 开源版可免费集群」需先复核版本。（来源：https://raw.githubusercontent.com/emqx/emqx/master/LICENSE ，访问于 2026-12-07）

## B. 协议定位对比

### B0. 各协议的基本定位

- MQTT：运行在有序、无损、双向的字节流连接之上（通常是 TCP）；固定报头最少 2 字节（1 字节类型与标志 + 1～4 字节变长的剩余长度），单个报文剩余长度上限 268,435,455 字节；QoS 三级分别是至多一次、至少一次、恰好一次。MQTT 5.0 于 2019-03-07 成为 OASIS 标准。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html ，访问于 2026-12-07）
- 「2 字节」只是固定报头下限，不是一条 PUBLISH 的总开销：PUBLISH 还要带主题名，QoS>0 时带报文标识符，MQTT 5.0 还有属性长度字段。EMQ 的示例里向 `topic/1` 发布 `HelloWorld` 的 MQTT 报文合计 24 字节，同内容的 HTTP POST 为 91 字节（该文表格内部的字节拆分有不自洽处，只宜引用量级）。（来源：https://www.emqx.com/en/blog/mqtt-vs-http ，访问于 2026-12-07）
- HTTP（请求/响应）：无状态，每次请求都要携带身份信息，服务端无法主动推送，取更新只能轮询；MQTT 则是客户端与 Broker 之间的长连接，有状态，可实时下推。该对比出自厂商文章，范围限定为传统请求/响应，不含 WebSocket 与 SSE。（来源：https://www.emqx.com/en/blog/mqtt-vs-http ，访问于 2026-12-07）
- WebSocket（RFC 6455，2011-12）：经 HTTP Upgrade 握手后在单条 TCP 连接上做双向通信；帧头基础 2 字节，客户端到服务端的帧另加 4 字节掩码；协议本身不定义 TCP 之外的投递保证，也没有主题、订阅、会话语义，这些要靠其上的子协议提供。（来源：https://www.rfc-editor.org/rfc/rfc6455 ，访问于 2026-12-07）
- AMQP 0-9-1：发布者发到交换机，交换机按绑定规则把消息路由到队列（direct、fanout、topic、headers 四类）；一条 TCP 连接上用 channel 复用多个逻辑连接；可靠性靠消费者确认与持久化队列加持久化消息，流控靠 channel 级 prefetch。（来源：https://www.rabbitmq.com/tutorials/amqp-concepts ，访问于 2026-12-07）
- AMQP 1.0（OASIS 标准，2012-10-29）：与 0-9-1 不是同一套模型。规范分为类型、传输、消息、事务、安全五部分，传输层是对等的二进制协议，线协议层面不区分客户端与 Broker，也不规定交换机/队列模型。（来源：https://docs.oasis-open.org/amqp/core/v1.0/os/amqp-core-overview-v1.0-os.html ，访问于 2026-12-07）
- Kafka：消费者主动拉取而非 Broker 推送，理由是消费跟不上时只会落后、不会被压垮；消息按保留策略留存而非消费即删，消费者自己管理位点，可回退重读；默认语义是至少一次。（来源：https://kafka.apache.org/44/design/design/ ，访问于 2026-12-07）
- 消息保留与回溯的差别：MQTT 的保留消息是每个主题只留最后一条，离线消息依附于会话；Kafka 是按时间或大小保留的日志，可任意位点重放。Kai Waehner 的对比把「不能重新处理事件」列为 MQTT 的短板，把「长期存储与缓冲、事件重放」列为 Kafka 的长处。（来源：https://www.kai-waehner.de/blog/2021/03/15/apache-kafka-mqtt-sparkplug-iot-blog-series-part-1-of-5-overview-comparison/ ，访问于 2026-12-07）
- AMQP 1.0 的投递保证（settlement 模式）与帧头大小：概览页没有给出，本次未核实。

### B1. Kafka 为什么不直接面向海量设备，以及「MQTT 接入 + Kafka 汇聚」

- Kai Waehner（2021-03-15，个人博客，系列文与 Confluent、HiveMQ 的联合演示相关）列出的 Kafka 短板有三条：不是为数万级以上的客户端连接而建、要求稳定网络和良好基础设施、没有保活与遗嘱这类物联网特性。同文明确写两者互补、通常不竞争。（来源：https://www.kai-waehner.de/blog/2021/03/15/apache-kafka-mqtt-sparkplug-iot-blog-series-part-1-of-5-overview-comparison/ ，访问于 2026-12-07）
- EMQ 官方博客（2024-03-26）给的三条理由：Kafka 客户端复杂且占资源，不适合受限设备；Kafka 处理海量主题有局限；Kafka 客户端需要稳定的 IP 连接，移动网络下难保证。（来源：https://www.emqx.com/en/blog/mqtt-and-kafka ，访问于 2026-12-07）
- 同文给出的互补架构：设备连 MQTT Broker，Broker 通过数据桥接把消息写入 Kafka，也可反向把 Kafka 消息下发给设备。列出的三种集成方式是 EMQX 的 Kafka 数据集成、Confluent MQTT Proxy（只支持 MQTT 3.1.1）、自研桥接服务。（来源：https://www.emqx.com/en/blog/mqtt-and-kafka ，访问于 2026-12-07）
- HiveMQ 官方博客（2026-02-27）的分工表述一致：设备数据先到 MQTT Broker 汇聚，再经桥接进 Kafka 做存储与处理；集成方式列了 HiveMQ Enterprise Extension for Kafka 和 Kafka Connect 的 MQTT 连接器，并建议用 Schema Registry 约束消息格式。（来源：https://www.hivemq.com/blog/mqtt-vs-kafka-real-time-bidirectional-data-processing/ ，访问于 2026-12-07）
- Kafka 官方设计文档本身没有「不适合设备接入」的表述，上面的理由全部出自厂商或从业者文章。能直接引用官方文档的只有拉模型、日志保留与位点这些设计事实。写正文时请把「推论」和「官方说法」分开。（来源：https://kafka.apache.org/44/design/design/ ，访问于 2026-12-07）
- 未找到 Confluent 官方博客里逐字论述「Kafka 不适合直连设备」的一手页面（搜索只命中 Confluent 的线上讲座与第三方转载），记为未核实。

### B2. MQTT over WebSocket 的规范依据

- MQTT 5.0 规范第 6 章规定：MQTT 控制报文必须放在 WebSocket 二进制帧里，收到其它类型的帧必须关闭连接（MQTT-6.0.0-1）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html ，访问于 2026-12-07）
- 一个 WebSocket 帧可以包含多个或不完整的 MQTT 报文，接收方不得假设报文与帧边界对齐（MQTT-6.0.0-2）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html ，访问于 2026-12-07）
- 客户端必须在所提供的 WebSocket 子协议列表里包含 `mqtt`（MQTT-6.0.0-3），服务端选定并返回的子协议名必须是 `mqtt`（MQTT-6.0.0-4）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html ，访问于 2026-12-07）
- IANA 的 WebSocket 子协议名注册表里登记了 `mqtt`，定义文档指向 MQTT 5.0 规范；注册表中没有 `mqttv3.1` 条目。（来源：https://www.iana.org/assignments/websocket/websocket.xml ，访问于 2026-12-07）
- 子协议协商机制本身来自 RFC 6455 的 `Sec-WebSocket-Protocol` 头：客户端按偏好列出，服务端选一个回显。（来源：https://www.rfc-editor.org/rfc/rfc6455 ，访问于 2026-12-07）
- MQTT 3.1.1 规范中对应条款的原文本次没有单独打开核对，记为未核实。

## C1. Apache Flink

- 最新稳定版 2.3.1，下载页标注发布日期 2026-12-05，并明确写它是当前最新稳定版；同日发布 1.20.6。（来源：https://flink.apache.org/downloads/ ，访问于 2026-12-07）
- 2.x 各次要版本首发日期：2.0.0 为 2025-03-24，2.1.0 为 2025-07-31，2.2.0 为 2025-12-04，2.3.0 为 2026-06-25；1.20.0 为 2024-08-02。（来源：https://flink.apache.org/downloads/ ，访问于 2026-12-07）
- 1.20 与 2.x 的关系：官网文档菜单把 1.20 标为 LTS、2.3 标为 stable，两条线并行发补丁版本。LTS 的支持期限在下载页和 2.0 发布公告已读部分都没有写明，记为未核实。（来源：https://flink.apache.org/downloads/ ，访问于 2026-12-07）
- 1.x 到 2.x 是不兼容升级：2.0 移除了 DataSet API、Scala 版 DataStream/DataSet API、SourceFunction/SinkFunction 与 Sink V1、旧的 TableSource/TableSink、per-job 部署模式、旧 `flink-conf.yaml`，最低 Java 版本升到 11；官方明确不保证 1.x 与 2.x 之间的状态兼容。（来源：https://flink.apache.org/2025/03/24/apache-flink-2.0.0-a-new-era-of-real-time-data-processing/ ，访问于 2026-12-07）
- Kafka SQL connector 最新版本 5.1.0，Maven 坐标 `org.apache.flink:flink-sql-connector-kafka`，Maven Central 上的版本串为 `5.1.0-2.3` 与 `5.1.0-2.2`（上传于 2026-10-26，下载页标注发布日期 2026-11-24）。（来源：https://repo1.maven.org/maven2/org/apache/flink/flink-sql-connector-kafka/ ；https://flink.apache.org/downloads/ ，访问于 2026-12-07）
- 连接器与 Flink 的对应（按 Maven Central 已发布的版本串）：`3.3.0-1.19` / `3.3.0-1.20`、`3.4.0-1.20`（1.20 线最新）、`4.0.0-2.0` / `4.0.1-2.0`、`5.0.0-2.1` / `5.0.0-2.2`、`5.1.0-2.2` / `5.1.0-2.3`。注意没有 `4.x-2.1` 或 `3.x-2.x` 这样的组合。（来源：https://repo1.maven.org/maven2/org/apache/flink/flink-sql-connector-kafka/ ，访问于 2026-12-07）
- 连接器不随 Flink 二进制发行版附带，需要单独引入；2.3 文档给的依赖是 `flink-connector-kafka` 5.1.0-2.3，SQL 客户端用 `flink-sql-connector-kafka-5.1.0-2.3.jar`。（来源：https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/table/kafka/ ，访问于 2026-12-07）
- SQL 侧投递保证由 `sink.delivery-guarantee` 控制，取值 `none`、`at-least-once`、`exactly-once`，默认 `at-least-once`；选 `exactly-once` 时必须设置 `sink.transactional-id-prefix`。（来源：https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/table/kafka/ ，访问于 2026-12-07）
- DataStream 侧 KafkaSink 默认是 `DeliveryGuarantee.NONE`，与 SQL 侧默认值不同；`AT_LEAST_ONCE` 和 `EXACTLY_ONCE` 都要求开启 checkpoint。（来源：https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/datastream/kafka/ ，访问于 2026-12-07）
- exactly-once 的前提：记录写在 Kafka 事务里，checkpoint 完成时提交事务；下游消费者必须把 `isolation.level` 设为 `read_committed` 才看不到未提交数据，代价是数据要等 checkpoint 提交后才可见，端到端延迟至少一个 checkpoint 周期。（来源：https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/datastream/kafka/ ，访问于 2026-12-07）
- 事务超时陷阱：`transaction.timeout.ms` 必须明显大于「最长 checkpoint 时长 + 最长重启时长」，否则 Kafka 会把未提交事务超时中止，造成数据丢失。Kafka 4.4 生产者该参数默认 60000 毫秒。（来源：https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/datastream/kafka/ ；https://kafka.apache.org/44/configuration/producer-configs/ ，访问于 2026-12-07）
- Source 侧容错不依赖提交到 Kafka 的位点，而是依赖 checkpoint 里保存的位点；checkpoint 完成时顺带把位点提交回 Kafka，只用于暴露消费进度。（来源：https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/datastream/kafka/ ，访问于 2026-12-07）
- 同一 Kafka 集群上的每个作业要用互不相同的 `transactionalIdPrefix`，避免事务互相干扰。（来源：https://nightlies.apache.org/flink/flink-docs-stable/docs/connectors/datastream/kafka/ ，访问于 2026-12-07）

## C2. ClickHouse

- 摄入方式：Kafka 引擎表本身是消费者，不存数据；另建 MergeTree 系目标表，再建物化视图从 Kafka 表 SELECT 写入目标表，视图挂上后在后台持续消费。一张 Kafka 表可以挂多个物化视图，停止消费的办法是 DETACH 视图。（来源：https://clickhouse.com/docs/engines/table-engines/integrations/kafka ，访问于 2026-12-07）
- 官方对语义的说法是至少一次，集成指南原文为 "The Kafka table engine has at-least-once semantics."（来源：https://clickhouse.com/docs/integrations/kafka/kafka-table-engine ，访问于 2026-12-07）
- 重复产生的场景：数据块已写入 ClickHouse，但提交新位点前与 Kafka 的连接断开，重试时同一块会被再次插入；Kafka 再均衡在少数情况下会让重试的块与原块不一致。（来源：https://clickhouse.com/docs/integrations/kafka/kafka-table-engine ，访问于 2026-12-07）
- 位点在一批数据推送给所有依赖的物化视图之后才提交；默认配置下如果目标 part 尚未 fsync 而页缓存丢失，仍可能丢行，可通过目标表的 `fsync_after_insert = 1`、`fsync_part_directory = 1` 缩小窗口。（来源：https://clickhouse.com/docs/engines/table-engines/integrations/kafka ，访问于 2026-12-07）
- 目标表用 Distributed 或 ReplicatedMergeTree 时可以去掉重复块，但这依赖重试块逐字节相同，只是降低概率。（来源：https://clickhouse.com/docs/integrations/kafka/kafka-table-engine ，访问于 2026-12-07）
- 参数：`kafka_num_consumers` 默认 1，总数不应超过分区数和物理核数；`kafka_handle_error_mode` 可取 `default`（解析失败抛异常）、`stream`（错误写入 `_error` 与 `_raw_message` 虚拟列）、`dead_letter_queue`。（来源：https://clickhouse.com/docs/engines/table-engines/integrations/kafka ，访问于 2026-12-07）
- 直接 SELECT Kafka 表只适合调试，因为每条消息只能读一次。（来源：https://clickhouse.com/docs/engines/table-engines/integrations/kafka ，访问于 2026-12-07）
- 把位点存到 ClickHouse Keeper 的模式（`allow_kafka_offsets_storage_in_keeper`、`kafka_keeper_path`、`kafka_replica_name`）仍标注为实验特性，文档没有为它声明恰好一次。（来源：https://clickhouse.com/docs/engines/table-engines/integrations/kafka ，访问于 2026-12-07）
- ClickHouse Cloud 上官方推荐用 ClickPipes 而不是 Kafka 引擎。（来源：https://clickhouse.com/docs/engines/table-engines/integrations/kafka ，访问于 2026-12-07）
- ReplacingMergeTree 按排序键（ORDER BY，而不是 PRIMARY KEY）去重，去重只发生在后台合并时，合并时机不可知，因此任一时刻表里都可能存在重复行。（来源：https://clickhouse.com/docs/engines/table-engines/mergetree-family/replacingmergetree ，访问于 2026-12-07）
- 官方明确该引擎的用途是后台清理重复以节省空间，不保证没有重复；要在查询时得到去重结果需加 `FINAL`，不建议依赖 `OPTIMIZE`（会读写大量数据）。（来源：https://clickhouse.com/docs/engines/table-engines/mergetree-family/replacingmergetree ，访问于 2026-12-07）
- 版本列 `ver` 可选：不指定时保留同键最后插入的行，指定时保留版本最大的行，版本相同则保留最后插入的。`is_deleted` 列必须与 `ver` 一起使用。（来源：https://clickhouse.com/docs/engines/table-engines/mergetree-family/replacingmergetree ，访问于 2026-12-07）
- 版本参照：GitHub 当日最新 stable 标签为 v26.11.12.3-stable。（来源：https://api.github.com/repos/ClickHouse/ClickHouse/tags ，访问于 2026-12-07）

## C3. StarRocks

- Routine Load 的官方语义表述是恰好一次，原文为 "A Routine Load job supports exactly-once delivery semantics to guarantee the data loaded into StarRocks is neither lost nor duplicated."（来源：https://docs.starrocks.io/docs/loading/kafka/RoutineLoad/ ，访问于 2026-12-07）
- 实现方式：FE 把作业拆成多个导入任务，每个任务是一个独立事务；BE 写完后向 FE 汇报，FE 据此生成后续任务或重试失败任务。（来源：https://docs.starrocks.io/docs/loading/kafka/RoutineLoad/ ，访问于 2026-12-07）
- 这个保证的边界是「Kafka 位点到 StarRocks 表」这一段，由 StarRocks 自己记录消费进度并与导入事务一起提交。它不覆盖上游（例如 MQTT 到 Kafka 的桥接本身产生的重复），也不等于每条 Kafka 记录都会变成一行：被过滤或格式错误的行会按错误容忍参数处理。这一条是依据官方机制描述做的推论，文档没有逐字这样写。（来源：https://docs.starrocks.io/docs/loading/kafka/RoutineLoad/ ；https://docs.starrocks.io/docs/sql-reference/sql-statements/loading_unloading/routine_load/CREATE_ROUTINE_LOAD/ ，访问于 2026-12-07）
- 支持 CSV、JSON、Avro 三种格式，Avro 自 v3.0.1 起支持，需要配置 Schema Registry 地址。（来源：https://docs.starrocks.io/docs/loading/kafka/RoutineLoad/ ，访问于 2026-12-07）
- 关键参数默认值：`desired_concurrent_number` 3（实际并发还受存活 BE 数、分区数、`max_routine_load_task_concurrent_num` 默认 5 约束）；`max_batch_interval` 10 秒（范围 5～60）；`max_batch_rows` 200000；`max_error_number` 0；`max_filter_ratio` 1（等于不检查，文档建议设 0）；`strict_mode` false。（来源：https://docs.starrocks.io/docs/sql-reference/sql-statements/loading_unloading/routine_load/CREATE_ROUTINE_LOAD/ ，访问于 2026-12-07）
- 起始位点：`kafka_offsets` 可填具体位点、`OFFSET_BEGINNING` 或 `OFFSET_END`；不指定 `property.group.id` 时自动生成 `{job_name}_{随机 uuid}`。（来源：https://docs.starrocks.io/docs/sql-reference/sql-statements/loading_unloading/routine_load/CREATE_ROUTINE_LOAD/ ，访问于 2026-12-07）
- 主键表（Primary Key table）：主键唯一且非空，新行主键已存在时替换旧行；写入采用 Delete+Insert（主键索引加 DelVector），查询只读每个主键的最新行，不需要读时合并。（来源：https://docs.starrocks.io/docs/table_design/table_types/primary_key_table/ ，访问于 2026-12-07）
- 用于幂等更新的依据：同一主键重复写入是覆盖而不是追加，所以重放同一批数据不会产生重复行。文档没有使用「幂等」一词，这是由替换语义得出的结论。（来源：https://docs.starrocks.io/docs/table_design/table_types/primary_key_table/ ，访问于 2026-12-07）
- 乱序保护：Routine Load 的 `merge_condition` 指定一个非主键列，只有新值大于等于现值时才更新，仅主键表可用；`partial_update` 默认 FALSE。车端补传数据晚到时需要它来避免旧值覆盖新值。（来源：https://docs.starrocks.io/docs/sql-reference/sql-statements/loading_unloading/routine_load/CREATE_ROUTINE_LOAD/ ，访问于 2026-12-07）
- 主键表约束：主键列须排在其它列之前；编码后主键长度默认上限 128 字节；主键必须包含分区列和分桶列；只支持哈希分桶；建表后主键不可改、主键值不可更新。（来源：https://docs.starrocks.io/docs/table_design/table_types/primary_key_table/ ，访问于 2026-12-07）
- 内存：`enable_persistent_index` 默认 true，主键索引大部分落盘；文档示例为 12 字节主键、1000 万热数据行、3 副本约需 945 MB。（来源：https://docs.starrocks.io/docs/table_design/table_types/primary_key_table/ ，访问于 2026-12-07）
- 版本参照：GitHub 当日最新发布为 4.1.8（2026-11-24）与 4.0.18（2026-12-01）。（来源：https://api.github.com/repos/StarRocks/starrocks/releases ，访问于 2026-12-07）

## C4. Apache Kafka

- 最新稳定版 4.4.0，发布于 2026-10-22；当前受支持的发行线为 4.4.0、4.3.2（2026-10-23）、4.2.2（2026-09-29）。项目目标是一年 3 个版本。（来源：https://kafka.apache.org/downloads/ ，访问于 2026-12-07）
- 4.0.0 发布于 2025-03-18。（来源：https://kafka.apache.org/downloads/ ，访问于 2026-12-07）
- 4.0 起只支持 KRaft，升级说明原文为 "Apache Kafka 4.0 only supports KRaft mode - ZooKeeper mode has been removed."（来源：https://kafka.apache.org/40/getting-started/upgrade/ ，访问于 2026-12-07）
- 升级路径：ZooKeeper 模式的集群必须先迁移到 KRaft 才能升 4.0；KRaft 集群低于 3.3.x 的要先升到 3.9.x。（来源：https://kafka.apache.org/40/getting-started/upgrade/ ，访问于 2026-12-07）
- 4.0 的 Java 要求：客户端与 Kafka Streams 需 Java 11，Broker、Connect、工具需 Java 17；移除 Scala 2.12 支持。（来源：https://kafka.apache.org/40/getting-started/upgrade/ ，访问于 2026-12-07）
- 4.0 移除了旧版协议 API（KIP-896），Broker 与 Java 客户端须先在 2.1 及以上；新的消费者再均衡协议（KIP-848）在 4.0 正式可用。（来源：https://kafka.apache.org/40/getting-started/upgrade/ ，访问于 2026-12-07）
- 幂等生产者自 0.11.0.0 引入：Broker 给每个生产者分配 ID，生产者随每条消息带序列号，Broker 据此去重，保证重发不会在日志里产生重复。（来源：https://kafka.apache.org/44/design/design/ ，访问于 2026-12-07）
- 4.4 生产者默认值：`enable.idempotence` 为 true，`acks` 为 all；幂等要求 `max.in.flight.requests.per.connection` 不大于 5、`retries` 大于 0、`acks=all`，配置冲突且未显式开启时幂等会被关闭。（来源：https://kafka.apache.org/44/configuration/producer-configs/ ，访问于 2026-12-07）
- 跨生产者会话的可靠性语义需要配置 `transactional.id` 走事务，配置说明里明确它用于保证同一 TransactionalId 的旧事务先完成。「幂等只在单会话、单分区内生效」是通行说法，本次没有在 4.4 文档里逐字核到。（来源：https://kafka.apache.org/44/configuration/producer-configs/ ，访问于 2026-12-07）
- 事务同样自 0.11.0.0 引入，可对多个主题分区原子写入；消费者 `isolation.level` 设为 `read_committed` 时只读到已提交事务的消息，默认 `read_uncommitted` 会读到已中止事务的消息。（来源：https://kafka.apache.org/44/design/design/ ，访问于 2026-12-07）
- 消费侧恰好一次的条件：把消费位点与处理结果放进同一个事务，或把位点与结果一起存到目标系统；Kafka 之外的端到端恰好一次需要目标系统配合。Kafka 默认语义是至少一次。（来源：https://kafka.apache.org/44/design/design/ ，访问于 2026-12-07）

## D1. EMQX 官方车联网方案与客户案例

官网当日确有独立案例页的车企只核到上汽大众与吉利两家；蔚来、理想、广汽未找到案例页，不收录。以下数字全部是厂商自述。

- 方案页的架构分层：车端（T-Box、IVI、DHU、OBD-II、V2X 单元）→ EMQX 集群（MQTT 接入与消息）→ 规则引擎与数据集成 → 下游的车辆服务（车队管理、手机 App、OTA）、TSP 与远程诊断、Kafka 与数据湖分析。（来源：https://www.emqx.com/zh/solutions/internet-of-vehicles ，访问于 2026-12-07）
- 方案页的规模口径：50 多家车企、100 多款车型、2500 万以上网联车、日消息 10 亿条以上；页面没有给统计口径和时间范围。同页客户卡片写上汽大众「截至 2026 年车辆数 200 万以上、每秒消息 10 万」，路特斯「全球延迟小于 10ms、可靠性 99.99%」。（来源：https://www.emqx.com/zh/solutions/internet-of-vehicles ，访问于 2026-12-07）
- 方案页对 QoS、会话、离线的原则性建议：按遥测、告警、指令分别选择 QoS 与会话设置；遥测与指令分开授权；持久会话在过期时间与队列上限之内为离线车辆排队；车辆离线期间自己产生的数据要靠车端本地缓冲保留。页面没有给具体 QoS 等级或 Topic 规范。（来源：https://www.emqx.com/zh/solutions/internet-of-vehicles ，访问于 2026-12-07）
- 方案页的 Logo 墙出现通用、宝马、一汽-大众、斯堪尼亚、斯柯达、广汽埃安、Lucid、吉利、小米、极氪，但只有 Logo，没有合作细节，不能当作案例引用。（来源：https://www.emqx.com/zh/solutions/internet-of-vehicles ，访问于 2026-12-07）
- 上汽大众案例页：2018 年设计新一代车联网系统并选用基于 MQTT 的 EMQX 企业版；业务含车机数据上报、POI 下发、文件推送、配置下发、消息推送等；2020 年上线时接入车辆「数十万」，页面写的「2021 年底有望突破百万」是预期；「千万级车机连接」描述的是方案能力而非该客户实际接入量。（来源：https://www.emqx.com/zh/customers/saic-volkswagen ，访问于 2026-12-07）
- 上汽大众案例的架构要点：多节点分布式集群，规则引擎做持久化并桥接 Kafka 供后端异步消费，南向消息缓存，TLS/DTLS 安全接入，用心跳、遗嘱、QoS、离线消息做可靠性保障；页面没有披露 Topic 设计、QoS 等级、节点数和吞吐。（来源：https://www.emqx.com/zh/customers/saic-volkswagen ，访问于 2026-12-07）
- 吉利案例页：场景是 TSP 平台，需求写的是车载信息娱乐系统「百万级并发连接」；采用以 EMQX Enterprise 为核心的混合云架构，车载 TCU 经 MQTT 接入云端集群，规则引擎把数据分发到 AutoMQ（兼容 Kafka），再进入吉利数据管理平台与数据湖；安全上要求「一机一密」认证；离线消息在接入层存储，车辆重连后投递。页面没有吞吐数字。（来源：https://www.emqx.com/zh/customers/geely ，访问于 2026-12-07）
- Topic 设计（EMQ 博客，2022-04-14）：上行与下行分开定义；按车型区分；车控这类高安全业务用带 VIN 的一车一通道；高频大流量主题与低频主题分开；层级一般不超过 5 层，因为多层通配匹配很耗资源。示例形如 `<车型>/<车辆唯一标识>/<业务>/<子业务>`。（来源：https://www.emqx.com/en/blog/mqtt-topic-design-for-internet-of-vehicles ，访问于 2026-12-07）
- 同文的规模说法：3 节点、每节点 16 核 32GB 的 EMQX 集群可支撑百万级主题同时运行（未给版本与负载细节）。（来源：https://www.emqx.com/en/blog/mqtt-topic-design-for-internet-of-vehicles ，访问于 2026-12-07）
- QoS 选择（EMQ 博客，2022-04-29）：QoS 1 用于「大多数车联网场景」，点名车控消息、新能源国标与企标的上报数据、交通安全预警；QoS 0 用于可容忍丢失的数据，如天气、娱乐类；QoS 2 在车联网里很少用，个别车企用于充电桩告警与计费消息。订阅 QoS 低于发布 QoS 时会发生降级。（来源：https://www.emqx.com/en/blog/mqtt-qos-design-for-internet-of-vehicles ，访问于 2026-12-07）
- 千万连接压测（EMQ 博客，EMQX 4.3.4，10 节点每节点 64 核 128G，4 节点 Kafka，43 台压测机，内网、TCP 不加 TLS）：1000 万并发连接，其中 700 万只保持连接、300 万每 15 秒发一条 100 字节 QoS 0 消息并桥接到 Kafka，无积压；20 万条/秒 QoS 0 时平均响应 1.5ms；20 万条/秒 QoS 2 时平均响应 51.4ms；300 万客户端约 3 分钟内完成建连。（来源：https://www.emqx.com/en/blog/mqtt-messaging-platform-for-internet-of-vehicles ，访问于 2026-12-07）
- 百万吞吐架构（EMQ 博客，2022-05-17）：100 万模拟设备、每设备一个主题、每秒一条，10 个 EMQX 节点经规则引擎写 Kafka，每节点约 10 万条/秒、合计约 100 万条/秒，压测 12 小时；文中未给 EMQX 版本、机型和时延。同文给的车联网经验区间是上报间隔 100ms～30s、报文约 500 字节到几十 KB。（来源：https://www.emqx.com/en/blog/million-level-message-throughput-architecture-design-for-internet-of-vehicles ，访问于 2026-12-07）

## D2. GB/T 32960（电动汽车远程服务与管理系统技术规范）

- 现行版本与日期（全国标准信息公共服务平台）：第 1 部分总则 GB/T 32960.1-2025，2025-05-30 发布、2025-12-01 实施；第 2 部分车载终端 GB/T 32960.2-2025，2025-08-01 发布、2026-02-01 实施；第 3 部分通信协议及数据格式 GB/T 32960.3-2025，2025-04-25 发布、2025-11-01 实施；第 4 部分一致性测试 GB/T 32960.4-2025，2025-05-30 发布、2025-12-01 实施。三个部分的实施日期各不相同。（来源：https://std.samr.gov.cn/gb/search/gbQueryPage?searchText=32960 ，访问于 2026-12-07）
- 2016 版三个部分（GB/T 32960.1/.2/.3-2016）均为 2016-08-29 发布、2016-10-01 实施，当前状态为废止；2016 版没有第 4 部分。（来源：https://std.samr.gov.cn/gb/search/gbQueryPage?searchText=32960 ，访问于 2026-12-07）
- 第 3 部分为推荐性国标，全部代替 2016 版，归口全国汽车标准化技术委员会（TC114），主管部门工业和信息化部，第一起草单位中国汽车技术研究中心。（来源：https://std.samr.gov.cn/gb/search/gbDetailed?id=33D40F1160B75D92E06397BE0A0A5B93 ，访问于 2026-12-07）
- 它规定的不是 MQTT：协议以 TCP/IP 作为底层承载，在其上自定义数据包结构、登入登出、实时信息上报、补发、心跳等，2016 版与 2025 版都在 4.1 条这样规定。适用对象是平台之间以及车载终端到平台的通信。（来源：https://codeofchina.com/standard/GBT32960.3-2016.html ；https://www.sohu.com/a/907055470_121493058 ，访问于 2026-12-07。两者均为第三方转载或译文摘录，非官方全文）
- 2025 版上报要求（5.2.5 与附录 B）：上报周期可调，最大不超过 30 s；出现 3 级、4 级报警时，要上报故障发生前 30 s 至报警解除期间的全部数据项，采样周期不大于 1 s，故障前的数据以补发形式传输。参数表里正常上报周期可设 1 s～30 s。（来源：https://www.sohu.com/a/907055470_121493058 ，访问于 2026-12-07，第三方转载）
- 2016 版的对应要求：正常上报周期最大不超过 30 s，3 级报警时上报故障点前后 30 s 的数据且采样与上报周期不大于 1 s，链路异常时本地存储、恢复后补发。这一条只在搜索摘要里看到对 gov.cn 附件的转述，原文附件无法解析，未在一手全文中逐字核对。
- 2025 版相对 2016 版的主要变化（前言所列，条款号取自转载）：新增平台间、终端与平台间的通信安全要求（5.1）；新增下高压后与热事件报警期间的数据传输要求（5.2.4）；新增协议版本号区分（6.2）；新增签名信息、激活信息及应答（7.2.1、7.2.2）；「可充电储能装置」相关数据更名为「动力蓄电池最小并联单元电压」「动力蓄电池温度」；新增燃料电池电堆、超级电容器数据；新增热事件报警等级与标识位（转载的 5.2.5 条文里出现了 4 级报警）；调整车速、总电压、总电流范围。（来源：https://www.sohu.com/a/907055470_121493058 ，访问于 2026-12-07，第三方转载）
- 下高压后监测：行驶或充电完成下高压后，1 小时内以不低于 1 Hz 监测动力电池相关数据，并上报第 59 分 30 秒至 1 小时之间的至少 1 条数据。（来源：https://www.sohu.com/a/907055470_121493058 ，访问于 2026-12-07，第三方转载）
- 网上解读里的「双向身份鉴别、TLS 1.2 及以上、SM2 加密」「取消分包传输」「动态数据由 61+12 项变为 82 项」等说法，本次只见于搜索摘要中的解读文章，没有核到标准原文，记为未核实。
- 旁证：阿里云物联网平台的 GB/T 32960 云网关按 2016 版实现，设备以 TCP 或 TLS 直连网关（默认端口 8999），支持登入、登出、心跳、实时上报、补发上报、参数查询与设置、终端控制、校时。说明它在云上也是独立于 MQTT 的接入通道。（来源：https://help.aliyun.com/en/iot/user-guide/gb-t-32960-cloud-gateway-overview ，访问于 2026-12-07）

## D3. 诊断相关标准

- ISO 14229-1（UDS 应用层）当前版本是 ISO 14229-1:2026，第 4 版，2026-06-05 发布；2020 年的第 3 版已于同日撤回。写「ISO 14229-1:2020」已经过时。（来源：https://www.iso.org/standard/87962.html ；https://www.iso.org/standard/72439.html ，访问于 2026-12-07）
- UDS 的定位：规定与数据链路无关的诊断通信服务要求，让诊断仪（客户端）控制车内 ECU（服务端）的诊断功能，包括读取车辆标识与实时数据、读清诊断信息、控制执行器、启停例程等。（来源：https://www.iso.org/standard/87962.html ，访问于 2026-12-07）
- ISO 15031-6:2015（第 3 版，2015-07-28 发布）规定 DTC 格式的规则，标准化的 DTC 清单引用 SAE J2012-DA 数字附件；ISO 官网显示它在 2026 年复审确认，仍现行。（来源：https://www.iso.org/standard/66369.html ，访问于 2026-12-07）
- SAE J2012 当前修订版为 J2012_202509（2025-09-01），首发于 1992 年 3 月；它定义 OBD 系统须上报的标准化 DTC，并划出留给整车厂自定义的区间。（来源：https://saemobilus.sae.org/standards/j2012_202509-diagnostic-trouble-code-definitions ，访问于 2026-12-07）
- DTC 编码格式：由字母数字前缀加 3 个字符组成，前缀为 B0～B3（车身）、C0～C3（底盘）、P0～P3（动力总成）、U0～U3（网络），合计 5 个字符。即首字母后的第一位只能取 0～3，并不是任意 4 位十进制数字。该表述核自 ISO 15031-6:2005 公开预览的 5.1 条与表 1，2015 版正文未能打开。（来源：https://cdn.standards.iteh.ai/samples/29109/73551482cf634b85bd19bf5281b9d099/ISO-15031-6-2005.pdf ，访问于 2026-12-07）
- 同一预览的表 1 给出两字节编码的高位对应关系：P 对应十六进制 0xxx～3xxx，C 对应 4xxx～7xxx，B 对应 8xxx～Bxxx，U 对应 Cxxx～Fxxx；并说明只有部分区间（P0、P2、P3、B0、C0、U0、U3 的一部分）由标准统一分配，其余留给厂商。（来源：https://cdn.standards.iteh.ai/samples/29109/73551482cf634b85bd19bf5281b9d099/ISO-15031-6-2005.pdf ，访问于 2026-12-07）
- CAN 帧载荷：经典 CAN 最多 8 字节，CAN FD 最多 64 字节；两者现在一并规定在 ISO 11898-1:2024 中。CAN FD 仲裁段速率上限 1 Mbit/s，数据段速率更高、受收发器限制。（来源：https://www.can-cia.org/can-knowledge/can-fd-the-basic-idea ，访问于 2026-12-07）
- ISO 11898-1:2024 在 iso.org 上的状态页、CAN XL 的载荷上限：本次未核实。

## D4. OTA 与安全法规

- UN R155（网络安全及网络安全管理体系 CSMS 的车辆型式批准）：2020-06-24 在日内瓦通过，2021-01-22 生效；联合国条约库登记的后续修订通知日期有 2022-10-19、2024-01-15、2025-01-20。（来源：https://treaties.un.org/doc/Publication/MTDSG/Volume%20I/Chapter%20XI/XI-B-16-155.en.xml ，访问于 2026-12-07）
- UN R156（软件升级及软件升级管理体系 SUMS 的车辆型式批准）：同为 2020-06-24 通过、2021-01-22 生效；条约库登记了 2026-06-12 的修订通知。（来源：https://treaties.un.org/doc/Publication/MTDSG/Volume%20I/Chapter%20XI/XI-B-16-156.en.xml ，访问于 2026-12-07）
- 两者都是基于审核的型式批准法规，只有整车厂能获批，且要证明对供应链风险的管理。R155 适用 M、N 类车辆、装有至少一个 ECU 的 O 类挂车、具备 L3 及以上自动驾驶的 L6/L7；R156 适用 M、N、O 及农用 T、R、S 类。（来源：https://www.vehicle-certification-agency.gov.uk/?p=8716 ，访问于 2026-12-07，英国车辆认证局）
- 欧盟适用时间（VCA 整理）：R155 自 2022-07-06 起适用于新的整车型式批准，自 2024-07-07 起适用于已有型式；R156 自 2022-07-06 起适用于「注册后会更新型式批准特性」的新型式，2024-07-07 起适用于全部新型式。这两个日期是欧盟的适用时间，不是 UN 法规本身的生效日。（来源：https://www.vehicle-certification-agency.gov.uk/?p=8716 ，访问于 2026-12-07）
- ISO/SAE 21434（道路车辆网络安全工程）：SAE 记录的发布日期为 2021-08-31；规定车辆电子电气系统从概念、开发、生产、运营、维护到报废全生命周期的网络安全风险管理要求，给出流程框架与通用术语，不规定具体技术。它是工程标准而非法规，VCA 称 R155 的要求可与之紧密对应。（来源：https://saemobilus.sae.org/standards/isosae21434-road-vehicles-cybersecurity-engineering ；https://www.vehicle-certification-agency.gov.uk/?p=8716 ，访问于 2026-12-07）
- ISO 24089（道路车辆软件升级工程）：第 1 版 2023-02 发布，另有 Amd 1:2024（2024-07）；在组织与项目两个层面提出软件升级工程的要求与建议。VCA 称它是与 R156 最接近的适用标准。iso.org 页面当日对自动化访问返回 403，版本与日期来自搜索摘要中的 ISO 目录条目，未直接打开核对。（来源：https://www.iso.org/standard/77796.html ；https://www.vehicle-certification-agency.gov.uk/?p=8716 ，访问于 2026-12-07）
- 四者关系：R155 与 R156 是准入法规，管「能不能获得型式批准」；ISO/SAE 21434 与 ISO 24089 是工程标准，提供达成法规要求的做法。法规与标准没有一一对应的强制绑定。（来源：https://www.vehicle-certification-agency.gov.uk/?p=8716 ，访问于 2026-12-07）
- 中国对应的强制性国标（如 GB 44495、GB 44496）：不在本次指定范围，未核实。

## D5. COVESA VSS（Vehicle Signal Specification）

- 定位：COVESA 发起的车辆信号规范，定义一套描述语法和一份标准信号目录。（来源：https://covesa.github.io/vehicle_signal_specification/ ，访问于 2026-12-07）
- README 的说法是为车辆数据建立一套「通用语言」，并强调它与协议和序列化格式无关。也就是说 VSS 只管信号叫什么、什么类型和单位，不规定怎么传；用 MQTT 传 VSS 信号时，Topic 与载荷编码要自己定。后半句是由前述定位得出的推论。（来源：https://github.com/COVESA/vehicle_signal_specification ，访问于 2026-12-07）
- 最新发布版本 6.1，GitHub 发布时间 2026-09-17；此前 6.0 为 2026-01-16，5.1 为 2025-07-29，5.0 为 2024-10-09。（来源：https://api.github.com/repos/COVESA/vehicle_signal_specification/releases ，访问于 2026-12-07）
- 许可证 MPL-2.0。（来源：https://github.com/COVESA/vehicle_signal_specification ，访问于 2026-12-07）
- 源文件是 `.vspec`，由 VSS-tools 转换成其它格式。（来源：https://github.com/COVESA/vehicle_signal_specification ，访问于 2026-12-07）
- 规范内容包括数据类型、结构体类型、单位、枚举、默认值、取值约束、实例规则，以及用于扩展和定制的 Overlay 机制。（来源：https://covesa.github.io/vehicle_signal_specification/ ，访问于 2026-12-07）
- 节点类型（branch、sensor、actuator、attribute）的定义和 `Vehicle.*` 树的分支划分，首页只列了章节名，未展开核对；与 VISS、KUKSA 的关系也未核实。

## D6. 弱网与离线：车端补传与持久会话

- 断连的成因（EMQ 原创文章，2022-10-24）：车辆在基站间频繁切换，切换后车机 IP 会变，TCP 连接和 MQTT 连接都得重建；高速移动的多普勒频偏、隧道与高速路段覆盖稀疏会加重丢包。（来源：https://segmentfault.com/a/1190000042679813 ，访问于 2026-12-07）
- 同文的会话建议：Clean Session 设为 false，车机每次重连用同一个 Client ID，Broker 才能认出它并重发缓存的 QoS 消息；MQTT 5.0 用 Session Expiry Interval 控制会话保留时长，用 Will Delay Interval 避免短暂断网误发遗嘱；车机状态变化、用户请求这类关键数据用 QoS 1 或 2。（来源：https://segmentfault.com/a/1190000042679813 ，访问于 2026-12-07）
- 同文点出的风险：客户端数量大且上下线频繁时，保留会话会抬高 Broker 内存占用；队列长度设置不当会造成积压或丢失，建议按发布端每秒消息数的 2 倍左右设置。（来源：https://segmentfault.com/a/1190000042679813 ，访问于 2026-12-07）
- EMQX 6.3 默认值：`session_expiry_interval` 2 小时（作用于关闭 Clean Session 的 MQTT 3.x 客户端；MQTT 5.0 客户端自己指定，受 `max_session_expiry_interval` 约束，后者默认 infinity）；`max_mqueue_len` 1000；`mqueue_store_qos0` true；`max_inflight` 32；`max_awaiting_rel` 100；`await_rel_timeout` 300s；`max_packet_size` 1MB。（来源：https://docs.emqx.com/en/emqx/latest/configuration/mqtt.html ，访问于 2026-12-07）
- EMQX 的两种会话：普通会话的状态全在节点内存里，队列满了新消息被丢弃，节点停止或重启时会话数据丢失；持久会话（Durable Sessions，5.7.0 引入，默认关闭）把状态和消息写入基于 RocksDB 并经 Raft 复制的存储，节点重启后可恢复，代价是磁盘占用上升、整体吞吐下降、时延升高。（来源：https://docs.emqx.com/en/emqx/latest/durability/durability_introduction.html ，访问于 2026-12-07）
- MQTT 3.1.1 没有规定持久会话何时过期，按字面理解会一直保留，所以 Broker 通常自行设置过期时间；设得太长浪费资源，太短则车辆还没重连会话就没了。（来源：https://www.emqx.com/en/blog/mqtt-session ，访问于 2026-12-07）
- HiveMQ 对同一问题的说法（2026-02-19）：报废或销毁的设备、压测遗留的会话会在 Broker 上堆积；队列里的消息会随会话过期一并清除；更长的会话过期意味着更多内存和磁盘。文中以网联汽车举例：拥堵提醒 1～2 小时后就没用了，而 OTA 固件通知可能要送达离线数周的车。结论是会话过期管「留多久」，消息过期管「哪些值得留」。最后一句是对原文的概括。（来源：https://www.hivemq.com/blog/mqtt5-essentials-part4-session-and-message-expiry/ ，访问于 2026-12-07）
- 托管云的约束可作反例参照：AWS IoT Core 持久会话默认 1 小时过期，过期时排队消息被丢弃且仍计费；阿里云 MQTT 版离线消息最长 3 天、每实例最多 100 万条，超出从最早的开始清理。（来源：https://docs.aws.amazon.com/iot/latest/developerguide/mqtt.html ；https://help.aliyun.com/zh/apsaramq-for-mqtt/mqtt-upgraded/product-overview/limits ，访问于 2026-12-07）
- 方向要分清：Broker 侧的持久会话缓存的是发往该客户端的下行消息（协议语义推论）；车辆离线期间自己产生的上行数据要靠车端本地缓冲，EMQX 方案页是这样表述的。GB/T 32960 把上行补传做成了协议内的专门机制：2025 版规定报警前的数据以补发形式传输，阿里云按 2016 版实现的网关也把「补发上报」列为独立功能。（来源：https://www.emqx.com/zh/solutions/internet-of-vehicles ；https://www.sohu.com/a/907055470_121493058 ；https://help.aliyun.com/en/iot/user-guide/gb-t-32960-cloud-gateway-overview ，访问于 2026-12-07）
- MQTT over QUIC：EMQ 文章称 QUIC 能在地址变化后以 0-RTT 重建连接，EMQX 5.0 起支持，但文中没有给测试数据，并说明标准化仍在推进。（来源：https://segmentfault.com/a/1190000042679813 ，访问于 2026-12-07）
- 大规模断网恢复后的重连风暴、补传与实时数据争抢带宽、补传数据乱序入库这三类风险，本次没有找到带数据的权威公开讨论，记为未核实；其中乱序入库在 StarRocks 侧有 `merge_condition` 可用（见 C3）。

## 未核实与存疑

- Mosquitto、VerneMQ 的官方规模数据：官网只有定性描述，没有带条件的基准数字。
- HiveMQ 2 亿连接压测的「40 节点、AWS、4.11 版」：只见于搜索摘要，新闻稿原文没有写。HiveMQ Platform 4.57 的发布日期未核实。
- HiveMQ CE 的默认持久化模式：Wiki 只展示了 in-memory 的配法。CE 不支持集群的依据是 2021～2023 年的官方论坛答复，没有找到当前的版本对比表（产品页当日 404）。
- NanoMQ 是否支持集群：官方文档与 README 的功能列表都没提，也没有明确否定。0.25.7 的发布说明自称 beta，但 GitHub 上标为正式发布，稳定性定位存疑。
- VerneMQ「商用官方二进制包需付费订阅」：来自搜索摘要里的官方博客与下载页，未逐字核对。
- RabbitMQ 的实现语言：未逐字核对。
- 阿里云物联网平台：文档已标注停止维护；协议页对保留消息的支持表述前后不一致（差异列表写不支持，MQTT 5.0 订阅选项却描述了保留消息下发）；消息大小与限流数值所在页面 404。
- 阿里云 MQTT 版是否支持 MQTT 5.0：限制页未提及。
- AMQP 1.0 的 settlement 投递保证与帧头大小；MQTT 3.1.1 规范里 WebSocket 条款的原文。
- Confluent 官方博客关于「Kafka 不适合直连设备」的一手论述：未找到，现有依据是 Kai Waehner 个人博客、EMQ 与 HiveMQ 的厂商文章。Kai Waehner 的任职单位页面未写明。
- Flink 1.20 LTS 的支持期限；Flink 下载页上 2.3.1、1.20.6 的日期（2026-12-05）与连接器 5.1.0 的日期（2026-11-24，Maven 上传为 2026-10-26）互相对不上的原因。
- Flink SQL 文档页里「`isolation.level` 默认 read_committed」的转述与 Kafka 官方默认值 `read_uncommitted` 矛盾，本清单未采用前者。
- StarRocks Routine Load 恰好一次的边界条件（多作业消费同一主题、位点因保留期被删）：只见于第三方博客，官方文档只有一句总述。
- GB/T 32960.3 的条文：2016 版与 2025 版都没有打开官方全文（国家标准全文公开系统需要验证码），条款内容来自第三方转载与译文摘录；2016 版的 30 s / 1 s 要求只有搜索摘要。TLS 版本、国密算法、取消分包、数据项数量等解读未核实。
- ISO 15031-6:2015 的 DTC 格式正文：核对的是 2005 版公开预览。SAE J2012 正文未公开，页面摘要里没有格式描述。
- ISO/SAE 21434 与 ISO 24089 在 iso.org 的状态页：访问被拒，未确认是否有新版在修订中。ISO 11898-1:2024 的状态页与 CAN XL 载荷未核实。
- UN R155、R156 在 unece.org 的原文页：访问被拒，生效日期取自联合国条约库；欧盟适用日期取自英国 VCA 的整理，未对照欧盟法规原文。
- EMQX 车联网规模数字（2500 万车、日 10 亿消息、上汽大众 200 万车与 10 万条/秒）均为官网自述，无口径说明。蔚来、理想、广汽没有找到官网案例页。
- EMQX 消息队列写满时具体丢弃哪一端的消息、优先级如何影响丢弃：配置页指向的章节未读到。
