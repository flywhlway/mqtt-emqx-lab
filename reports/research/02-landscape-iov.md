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

- Community Edition（CE）最新发布 2026.5，GitHub 发布时间 2026-05-27；上一个版本 2025.5 发布于 2025-11-19。（来源：https://api.github.com/repos/hivemq/hivemq-community-edition/releases ，访问于 2026-12-07）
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
- 许可证与实现语言：未在本次调研中逐字核对（通行说法为 MPL 2.0 / Erlang），GitHub API 返回的许可证字段为 NOASSERTION，引用前请看仓库 LICENSE 文件。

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
- 兼容 MQTT 5.0、3.1.1、3.1；使用 MQTT 5.0 需先购买企业版实例。（来源：同上）
- 支持 QoS 0 和 QoS 1，不支持 QoS 2；不支持订阅端 QoS，消息 QoS 以发布方为准。（来源：同上）
- 协议差异列表写明不支持 will 与 retain；但同页的 MQTT 5.0 特性段落又列出保留消息、遗嘱相关条目，两处表述不一致，记为存疑。（来源：同上）
- 单条消息大小、单设备限流等数值：使用限制页当日返回 404，未核实。

### 阿里云云消息队列 MQTT 版

- 使用限制页更新于 2026-10-28。（来源：https://help.aliyun.com/zh/apsaramq-for-mqtt/mqtt-upgraded/product-overview/limits ，访问于 2026-12-07）
- QoS 2 有条件支持：`cleanSession=true` 时 QoS 可为 0、1、2；`cleanSession=false` 时不支持 QoS 0 和 QoS 2，只能用 QoS 1。（来源：同上）
- 暂不支持遗嘱消息与保留消息。（来源：同上）
- 消息大小上限 64 KB，超限丢弃；Topic 总长 3～64 字符；Client ID 不超过 64 字符；单客户端最多订阅 30 个 Topic；最大心跳间隔 8 分钟。（来源：同上）
- 离线消息仅在 QoS=1 且 `cleanSession=false` 时保留，最长 3 天且不保证存满，每实例最多 100 万条，超出从最早的开始清理。（来源：同上）

## A 节对比表（只填已核实的格）

| 产品 | 最新稳定版（发布日期） | 许可证 | 语言 | MQTT 5.0 | 集群/高可用 | 持久化 | 扩展与集成 | 官方规模数据 |
|---|---|---|---|---|---|---|---|---|
| Mosquitto | 2.1.4（2026-11-17） | EPL/EDL | C | 支持 | 开源版无；Cedalo Pro 商业版有主备与双活 | 单文件 `mosquitto.db`（默认关）；2.1 起有 SQLite 插件 | 插件接口、桥接 | 未核实 |
| HiveMQ CE | 2026.5（2026-05-27） | Apache-2.0 | Java | 支持 | 无，仅商业版有 | 可配 in-memory；默认模式未核实 | Java Extension SDK | — |
| HiveMQ Platform（商业） | 4.57（日期未核实） | 商业 | Java | 支持 | 无主集群 | 未核实 | 企业扩展（CE 不可用） | 2 亿连接、100 万 PUBLISH/秒（2023-03，厂商压测） |
| NanoMQ | 0.25.7（2026-10-21） | MIT | C | 支持（缺 Auth、Server Redirection） | 未核实（功能列表未见） | SQLite 缓存 | 桥接、规则引擎、WebHook、多协议网关 | 100 万连接内存 6.9G（0.17.0，单节点 16C32G） |
| VerneMQ | 2.2.1（2026-09-17） | 源码 Apache-2.0；官方包受 EULA 约束 | Erlang | 支持 | 开源版自带集群 | LevelDB，离线消息不跨节点复制 | Erlang 插件、Lua、WebHook | 未核实 |
| RabbitMQ（MQTT 插件） | 4.4.1（2026-11-16） | 未核实 | 未核实 | 3.13 起支持，无 QoS 2、无共享订阅 | 有（RabbitMQ 集群，保留消息不复制） | classic / quorum 队列 | RabbitMQ 交换机与插件体系 | 100 万连接 18.7 GiB（3.12，3 节点，仅保活） |
| AWS IoT Core | 托管服务 | 商业 | — | 支持（有差异），无 QoS 2 | 托管 | 持久会话默认 1 小时 | 规则引擎等（本次未展开） | 默认 50 万并发连接/账户（可调） |
| 阿里云物联网平台 | 托管服务（文档停止维护） | 商业 | — | 企业版实例支持，无 QoS 2 | 托管 | 未核实 | 未核实 | 未核实 |
| 阿里云 MQTT 版 | 托管服务 | 商业 | — | 未核实 | 托管 | 离线消息最长 3 天 | 未核实 | 未核实 |

参照：EMQX 当日 GitHub 最新发布为 6.3.3（标注 Enterprise LTS，2026-11-11），5.x 维护分支为 e5.9.4（2026-11-27）与 e5.8.12 LTS（2026-11-26）。（来源：https://api.github.com/repos/emqx/emqx/releases ，访问于 2026-12-07）

