# 调研来源索引

调研日期：2026-12-07。技术文档里的事实都出自下面两份清单，每一条都带来源链接和访问日期。

| 文件 | 覆盖范围 | 条目数 | 不重复的来源链接 |
|---|---|---:|---:|
| [research/01-mqtt-emqx.md](research/01-mqtt-emqx.md) | MQTT 3.1.1 / 5.0 规范条款；EMQX 版本线、许可证、Docker 镜像、开源版与企业版边界；EMQX 内核（进程模型、集群、会话、规则引擎、认证授权、流控、可观测性、6.x 新能力） | 304 | 84 |
| [research/02-landscape-iov.md](research/02-landscape-iov.md) | Mosquitto、HiveMQ、NanoMQ、VerneMQ、RabbitMQ 与云托管服务的对标；MQTT 与 HTTP、WebSocket、AMQP、Kafka 的定位；Flink、ClickHouse、StarRocks、Kafka 的集成事实；车联网案例、国标与法规 | 214 | 95 |

## 取证方式

- **优先一手来源。** OASIS 规范全文、各项目的官方文档与发行说明、GitHub 仓库里的 `LICENSE` 和源码、Docker Hub 与 Maven Central 的接口、标准组织官网。厂商博客只用于它自己的产品事实和公开案例。
- **数字带条件。** 性能、上限、默认值、配额都注明了版本和测试条件。只有宣传口径、没有测试条件的数字单独标出，文档里不作为依据。
- **查不到就写查不到。** 两份清单的末尾各有一节「未核实与存疑」，列出了没能在一手来源里核对的内容，以及来源之间互相矛盾的地方。

来源分布（按引用次数）：EMQX 官方文档 186、OASIS 规范 68、GitHub 仓库与接口 58、EMQ 官网 30、Kafka 官方 14，其余来自 ClickHouse、StarRocks、Flink、Mosquitto、RabbitMQ、AWS、阿里云、ISO、SAE、联合国条约库等。

## 调研中纠正的几处常见说法

| 常见说法 | 核实结果 |
|---|---|
| EMQX 5.8.x 某个早期补丁是最后的开源版 | 最后一个 Apache 2.0 开源版是 **v5.8.9**（2025-12-31）；`emqx/emqx:latest` 现在指向 BSL 许可的 6.3.3 |
| MQTT 有 15 种报文 | 只对 5.0 成立；3.1.1 是 14 种，AUTH 是 5.0 新增的 |
| EMQX 不支持消息持久化 | 描述的是 5.7 之前；5.7 起有 Durable Sessions，5.8 开源版也带本地存储后端 |
| 规则引擎事件主题是 `$events/client_connected` | 5.10 起改为 `$events/client/connected`，旧名仍兼容 |
| ISO 14229-1:2020 是现行版 | 现行版是 2026 年 6 月发布的第 4 版 |
| GB/T 32960 基于 MQTT | 它是基于 TCP 的专有协议；现行为 2025 版，各部分实施日期不同 |
| QoS 2 各家都支持 | AWS IoT Core、RabbitMQ 的 MQTT 插件、阿里云物联网平台都不支持 |
| 1 亿连接是 EMQX 的容量 | 是 23 台 64 核裸金属、每连接 90 秒一条消息的特定测试结果 |

## 没能核实、文档里已回避或加了限定的内容

- GB/T 32960 的条文：官方全文需要验证码，条款内容来自公开转载，文档里已注明。
- ISO、UNECE 官网对自动访问返回 403：相关日期取自 SAE、联合国条约库和英国车辆认证局的整理。
- EMQX 社区许可的会话上限只见于源码常量，官方文档没有写，文档里没有把它当作承诺引用。
- Mosquitto、VerneMQ 没有带测试条件的官方规模数据，对比表里留空。
- 厂商官网的车联网规模数字（车辆数、日消息量）没有统计口径，文档里没有引用。

## 演示工程里实测得到的事实

下面这些不是查来的，是搭建和测试过程中在本机观察到的，文档里引用时都注明了「演示环境」：

- EMQX 6.3.3 单节点不需要申请 License 就能创建 Kafka 连接器和动作（`emqx ctl license info` 显示 `type: community`）。
- 规则 SQL 取不到的字段会输出字符串 `undefined`，导致 ClickHouse 把整条消息当作坏消息跳过。
- ClickHouse Kafka 引擎的 `kafka_flush_interval_ms` 从默认值调到 1000 后，Kafka 到落库的平均延迟从约 4 秒降到 0.5 秒以内。
- 离线补传的数据因为事件时间落后于水位线，被 Flink 窗口丢弃（`numLateRecordsDropped` 增长），明细表里一条不少。
- 车辆刚断网时下发的指令会成为「已发出未确认」的在途消息，会话恢复后被重发，消息过期间隔对它不起作用。
- Python 3.13 默认开启严格的 X.509 校验，缺少 AKI 等扩展的自签证书会被拒绝。
- 链路「假活」时，车端放弃旧连接的信号到不了 EMQX；车辆用同一个 Client ID 重连后，旧连接被接管，断开原因记为 `takenover`。断网短于 1.5 倍 Keep Alive 时，云端全程不知道车辆失联过。
- 持久会话的离线队列里，QoS 0 消息默认也被代存（`mqueue_store_qos0 = true`）。
- MQTT 5.0 下，发布到没有订阅者的主题，PUBACK 的原因码是 0x10（无匹配订阅者）而不是 0x00。
- 浏览器经 WebSocket 正常发送 DISCONNECT 后，EMQX 6.3.3 把这次断开的原因记为 `internal_error`；TCP 客户端的正常断开记为 `normal`。
- mqtt.js 的 `client.reconnect()` 不带参数时会换一套新的消息存储，未确认的报文不会重发；要把原来的 `incomingStore` / `outgoingStore` 传回去，才会带 DUP 重发。
- ClickHouse 的 SELECT 里把列换算后仍用原列名作别名，WHERE 中的同名引用会指向别名，时间过滤因此失效；加 `prefer_column_name_to_alias = 1` 解决。
