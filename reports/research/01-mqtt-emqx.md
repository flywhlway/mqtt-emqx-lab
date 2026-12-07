# MQTT / EMQX 技术体系 —— 事实清单与来源

> 调研日期：2026-12-07。所有条目均注明来源 URL；无法由一手来源确认的内容集中放在文末「未核实与存疑」。
> 规范章节号的核对方式：直接抓取 OASIS 规范 HTML 全文后按标题与条款编号逐项比对。
> 下文简称：**v5 规范** = MQTT Version 5.0 OASIS Standard；**v3.1.1 规范** = MQTT Version 3.1.1 OASIS Standard。

## A1. MQTT 规范版本与标准化状态

- MQTT 3.1.1 于 2014-10-29 成为 OASIS Standard，规范 HTML 地址为 `http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html`，权威版本是同目录下的 `.doc` 文件。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）
- MQTT 5.0 于 2019-03-07 成为 OASIS Standard，规范 HTML 地址为 `https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html`，权威版本是同目录下的 `.docx` 文件；封面写明它取代 MQTT 3.1.1。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- MQTT 3.1.1 经 ISO/IEC JTC 1 投票通过，编号为 ISO/IEC 20922；OASIS 于 2016-07-19 发布公告，并说明该国际标准仍由 OASIS MQTT 技术委员会维护。（来源：https://www.oasis-open.org/?p=3952，访问于 2026-12-07）
- ISO 目录中的完整编号为 ISO/IEC 20922:2016（第 1 版，2016-06）。这一条只来自搜索结果摘要，ISO 官网页面对自动访问返回 403，未能直接打开，详见文末。（来源：https://www.iso.org/standard/69466.html，访问于 2026-12-07）
- 协议版本号字段：3.1.1 的 Protocol Level 为 4，5.0 的 Protocol Version 为 5（v5 规范 3.1.2.2）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- v5 规范附录 C 以非规范性清单列出 5.0 新增特性：会话过期、消息过期、所有应答带原因码与原因字符串、服务端主动 DISCONNECT、载荷格式与内容类型、请求/响应、共享订阅、订阅标识符、主题别名、流控、用户属性、最大报文长度、可选的服务端能力通告、增强认证、订阅选项、遗嘱延迟、服务端 Keep Alive、分配的 ClientID、服务端重定向。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）

## A2. 报文结构

- 控制报文由三部分组成：固定报头（所有报文都有）、可变报头（部分报文有）、载荷（部分报文有）。v5 规范 2.1，v3.1.1 规范 2.1。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 固定报头第 1 字节高 4 位是报文类型，低 4 位是标志位；从第 2 字节起是剩余长度（v5 规范 2.1.1–2.1.4）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- MQTT 5.0 定义 15 种控制报文（v5 规范 2.1.2 表 2-1）：CONNECT=1、CONNACK=2、PUBLISH=3、PUBACK=4、PUBREC=5、PUBREL=6、PUBCOMP=7、SUBSCRIBE=8、SUBACK=9、UNSUBSCRIBE=10、UNSUBACK=11、PINGREQ=12、PINGRESP=13、DISCONNECT=14、AUTH=15；类型值 0 保留。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- MQTT 3.1.1 只有 14 种控制报文（类型值 1～14），0 和 15 都是保留值；AUTH 是 5.0 新增的。所以「15 种」只对 5.0 成立（v3.1.1 规范 2.2.1 表 2.1）。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）
- 5.0 中 DISCONNECT 可以由服务端发往客户端；3.1.1 中 DISCONNECT 只能由客户端发出。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 剩余长度使用变长字节整数编码，1～4 字节，每字节低 7 位存数据、最高位为延续位；4 字节时的上限是 268,435,455（线上表示 0xFF 0xFF 0xFF 0x7F）。v5 规范 1.5.5 表 1-1、2.1.4；v3.1.1 规范 2.2.3。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 3.1.1 规范用非规范性说明把这个上限称作约 256 MB。它是剩余长度的上限，整包长度还要加上固定报头。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）
- 5.0 要求变长字节整数必须用最少的字节数编码（MQTT-1.5.5-1）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 主题名与主题过滤器是 UTF-8 编码字符串，编码后不得超过 65,535 字节；至少 1 个字符；不得包含空字符 U+0000；层级数量没有单独限制（v5 规范 4.7.3，MQTT-4.7.3-1 至 4.7.3-3；v3.1.1 规范 4.7.3 相同）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 5.0 在可变报头中引入属性（Properties）：先是属性长度（变长字节整数），再是若干「标识符 + 值」（v5 规范 2.2.2）。3.1.1 没有属性机制。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 3.1.1 要求服务端必须接受长度 1～23 字节、仅含数字和大小写字母的 ClientId，更长或含其他字符的由服务端自行决定是否接受（v3.1.1 规范 3.1.3.1，MQTT-3.1.3-5）。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）

## A3. QoS 与重传

- QoS 0（至多一次）：发送方只发 PUBLISH，接收方不应答，发送方不重试（v5 规范 4.3.1）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- QoS 1（至少一次）：PUBLISH（带报文标识符，DUP=0）→ PUBACK；发送方在收到 PUBACK 前把该 PUBLISH 视为未确认，收到后报文标识符可复用（v5 规范 4.3.2）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- QoS 2（恰好一次）：PUBLISH → PUBREC → PUBREL → PUBCOMP 四步；发送方一旦发出 PUBREL 就不得再重发原 PUBLISH（v5 规范 4.3.3）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 接收方按 PUBLISH 的 QoS 决定应答：QoS 0 无应答、QoS 1 回 PUBACK、QoS 2 回 PUBREC（v5 规范 3.3.4 表 3-3）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 5.0 的重传规定（v5 规范 4.4，MQTT-4.4.0-1）：客户端以 Clean Start=0 重连且会话存在时，双方必须用原报文标识符重发未确认的 PUBLISH（QoS>0）和 PUBREL；这是唯一要求重发的场景，其他任何时候都不得重发。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 3.1.1 的重传规定（v3.1.1 规范 4.4，MQTT-4.4.0-1）：CleanSession=0 重连时必须重发未确认的 PUBLISH 与 PUBREL，并说明这是「要求」重发的唯一场景；但没有 5.0 那句「其他时候不得重发」的禁止性条款，还附了一段非规范性说明，提到旧 TCP 网络上历史上需要重传。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）
- 两者差别的准确表述：3.1.1 没有禁止连接存续期间的应用层超时重传，5.0 明确禁止。因此在 5.0 下，TCP 连接未断时不应有 MQTT 层的定时重发。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 5.0 中若 PUBACK 或 PUBREC 的原因码 ≥ 0x80，对应 PUBLISH 视为已确认，不得重传（MQTT-4.4.0-2）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 消息顺序（v5 规范 4.6）：重发 PUBLISH 时必须保持原发送顺序；PUBACK、PUBREC、PUBREL 也要按对应报文的接收顺序发送。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 订阅重叠时，服务端必须按匹配订阅中的最大 QoS 投递，也可以为每个匹配订阅各投一份（v5 规范 3.3.4，MQTT-3.3.4-2）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）

## A4. 会话

- 3.1.1 用 CONNECT 标志位 Clean Session 控制会话生命周期（v3.1.1 规范 3.1.2.4）：置 0 时服务端按 ClientId 恢复已有会话，没有则新建，断开后双方都要保存会话；置 1 时丢弃旧会话并新建，会话只和本次网络连接同寿命。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）
- 5.0 把它拆成两个独立控制项：Clean Start（v5 规范 3.1.2.4，决定是否丢弃已有会话）和 Session Expiry Interval（3.1.2.11.2，属性标识符 0x11，四字节整数，单位秒，决定断开后会话保留多久）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- Session Expiry Interval 缺省或为 0 时，会话在网络连接关闭时结束；取 0xFFFFFFFF 时会话永不过期；大于 0 时双方必须在断开后保存会话状态（MQTT-3.1.2-23）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 等价关系（规范中的非规范性说明）：Clean Start=1 且 Session Expiry Interval=0 相当于 3.1.1 的 CleanSession=1；Clean Start=0 且不带 Session Expiry Interval 相当于 3.1.1 的 CleanSession=0。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 5.0 允许在 DISCONNECT 报文里再次修改 Session Expiry Interval（v5 规范 3.14.2.2.2）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- Clean Start=1 时，CONNACK 的 Session Present 一定为 0（v5 规范 3.1.2.4、3.2.2.1.1）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 客户端侧会话状态（v5 规范 4.1）：已发往服务端但未完全确认的 QoS 1/2 消息；已从服务端收到但未完全确认的 QoS 2 消息。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 服务端侧会话状态（v5 规范 4.1）：会话本身是否存在；客户端的订阅（含订阅标识符）；已发往客户端但未完全确认的 QoS 1/2 消息；待发给客户端的 QoS 1/2 消息（QoS 0 可选）；已从客户端收到但未完全确认的 QoS 2 消息；遗嘱消息与遗嘱延迟；会话未连接时的结束时间。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 保留消息不属于会话状态，会话结束不会删除保留消息（v5 规范 4.1）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 网络连接打开期间双方不得丢弃会话状态；连接关闭且会话过期间隔已过后，服务端必须丢弃（v5 规范 4.1.1，MQTT-4.1.0-1、4.1.0-2）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 3.1.1 的会话状态清单与 5.0 基本一致，但不含订阅标识符、遗嘱延迟和会话结束时间这几项 5.0 新增内容（v3.1.1 规范 3.1.2.4）。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）

## A5. 5.0 特性与对应章节

- Keep Alive（v5 规范 3.1.2.10）：两字节整数，单位秒，表示客户端相邻两个控制报文之间允许的最大间隔；非零且无其他报文可发时客户端必须发 PINGREQ；取 0 表示关闭该机制；最大值 65,535 秒，即 18 小时 12 分 15 秒。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 服务端若在 1.5 倍 Keep Alive 时间内没收到任何控制报文，必须像网络故障一样关闭连接（5.0 为 MQTT-3.1.2-22；3.1.1 规范 3.1.2.10 为 MQTT-3.1.2-24，内容相同）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- Server Keep Alive（v5 规范 3.2.2.3.14，属性 0x13）：服务端在 CONNACK 中下发后，客户端必须改用这个值。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 遗嘱消息（v5 规范 3.1.2.5 Will Flag、3.1.3.2 Will Properties、3.1.3.3 Will Topic、3.1.3.4 Will Payload）：网络连接关闭后发布；触发情形包括服务端检测到 I/O 错误、客户端 Keep Alive 超时、任一方未经原因码 0x00 的 DISCONNECT 就关闭连接。客户端以原因码 0x00 正常断开时，服务端删除遗嘱而不发布。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- Will Delay Interval（v5 规范 3.1.3.2.2，属性 0x18，四字节整数，秒，默认 0）：服务端等到延迟到期或会话结束（两者取先到者）才发布遗嘱；延迟期内同一会话重新连上则不发布（MQTT-3.1.3-9）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 保留消息（v5 规范 3.3.1.3 RETAIN）：RETAIN=1 的 PUBLISH 会替换该主题已有的保留消息；载荷为零字节时删除该主题的保留消息且自身不被保存。服务端可用 CONNACK 的 Retain Available（3.2.2.3.5）声明不支持，此时收到 RETAIN=1 的发布以 0x9A 断开。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- Message Expiry Interval（v5 规范 3.3.2.3.3，属性 0x02，四字节整数，秒）：过期前服务端未能开始向某订阅者投递，就必须删除给该订阅者的副本；转发时该值要减去消息在服务端的等待时间；缺省表示不过期。遗嘱消息也可带此属性（3.1.3.2.4）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 主题别名（v5 规范 3.3.2.3.4 Topic Alias，属性 0x23；上限由 3.1.2.11.5 与 3.2.2.3.8 的 Topic Alias Maximum 声明，默认 0 即不接受别名）：发送方先带主题名和别名建立映射，之后可只带别名、主题名长度为 0；映射只在当前网络连接内有效，两个方向各自独立。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- Receive Maximum 流控（v5 规范 3.1.2.11.3 与 3.2.2.3.3，属性 0x21；机制在 4.9 Flow Control）：限制对端可同时发送的未确认 QoS 1/2 PUBLISH 数量，缺省 65,535，不得为 0；配额用尽后不得再发 QoS>0 的 PUBLISH，收到 PUBACK、PUBCOMP 或原因码 ≥0x80 的 PUBREC 时配额加 1。它不限制 QoS 0。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 4.9 节正文把 Receive Maximum 的出处写成 3.1.2.11.4 和 3.2.2.3.2，与实际标题编号（3.1.2.11.3、3.2.2.3.3）不一致，属于规范自身的交叉引用笔误，引用时应以标题编号为准。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- Maximum Packet Size（v5 规范 3.1.2.11.4 与 3.2.2.3.6，属性 0x27，四字节整数，不得为 0）：声明本端愿意接收的最大报文长度；对端不得发送超限报文，超限的应用消息由服务端直接丢弃并视同已发送；收到超限报文用 DISCONNECT 0x95。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 原因码（v5 规范 2.4 表 2-6）：单字节，小于 0x80 表示成功，0x80 及以上表示失败；CONNACK、PUBACK、PUBREC、PUBREL、PUBCOMP、DISCONNECT、AUTH 的可变报头各带一个，SUBACK 与 UNSUBACK 在载荷中带一组。错误处理总则在 4.13。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 用户属性 User Property（属性 0x26，UTF-8 字符串对，可重复出现）：CONNECT 见 3.1.2.11.8，遗嘱见 3.1.3.2.8，PUBLISH 见 3.3.2.3.7，SUBSCRIBE 见 3.8.2.1.3。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 请求/响应（v5 规范 4.10；Response Topic 见 3.3.2.3.5，Correlation Data 见 3.3.2.3.6；另有 CONNECT 的 Request Response Information 3.1.2.11.6 和 CONNACK 的 Response Information 3.2.2.3.15）：请求方在 PUBLISH 中带响应主题和可选的关联数据，响应方把关联数据原样带回。4.10 正文里对后两个属性的章节引用同样与标题编号有出入。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 共享订阅（v5 规范 4.8.2）：主题过滤器格式为 `$share/{ShareName}/{filter}`，ShareName 至少 1 个字符且不得含 `/`、`+`、`#`；一条匹配消息只投给组内一个会话。3.1.1 规范全文没有 `$share`，共享订阅是 5.0 才进入标准的。服务端可用 CONNACK 的 Shared Subscription Available（3.2.2.3.13）声明不支持。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 订阅选项（v5 规范 3.8.3.1，一个字节）：bit 0–1 为 Maximum QoS；bit 2 为 No Local（不把消息转发回发布者自己的 ClientID，不能用于共享订阅）；bit 3 为 Retain As Published（置 1 时转发保持原 RETAIN 标志）；bit 4–5 为 Retain Handling（0=订阅时发送保留消息，1=仅当订阅原先不存在时发送，2=不发送）；bit 6–7 保留。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 订阅标识符（v5 规范 3.8.2.1.2，属性 0x0B，变长字节整数，取值 1～268,435,455，0 为协议错误）：随订阅保存，服务端转发匹配消息时在 PUBLISH 中带回（3.3.2.3.8）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）

## A6. 主题通配符与 `$` 主题

- `/` 是主题层级分隔符；开头或结尾的 `/` 会形成不同的主题；只有一个 `/` 的主题合法（v5 规范 4.7.1.1、4.7.3）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 多层通配符 `#`（v5 规范 4.7.1.2）：匹配任意数量的层级，包含父层级本身；必须单独使用或紧跟在分隔符之后，并且是过滤器的最后一个字符（MQTT-4.7.1-1）。`sport/#` 能匹配 `sport`；`sport/tennis#` 非法。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 单层通配符 `+`（v5 规范 4.7.1.3）：只匹配一个层级，可用在任意层级，但必须占满整层（MQTT-4.7.1-2），可与 `#` 混用。`sport/+` 不匹配 `sport`，但匹配 `sport/`。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 通配符只能出现在主题过滤器（订阅）中，不能出现在主题名（发布）中（v5 规范 4.7.1）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- `$` 开头的主题（v5 规范 4.7.2）：服务端不得让以通配符（`#` 或 `+`）开头的过滤器匹配到 `$` 开头的主题名（MQTT-4.7.2-1）；订阅 `#` 收不到 `$SYS/...`，要同时收普通主题和系统主题需分别订阅 `#` 和 `$SYS/#`。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 规范建议服务端阻止客户端用 `$` 开头的主题彼此交换消息，并允许服务端把这类主题留作他用；`$SYS/` 是被广泛采用的服务端信息前缀，但规范没有规定其下的具体主题。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 主题大小写敏感，可以包含空格；匹配时服务端不得做任何规范化或字符替换（v5 规范 4.7.3，MQTT-4.7.3-4）。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- 3.1.1 规范的 4.7.1.2、4.7.1.3、4.7.2、4.7.3 与 5.0 对应章节编号相同、规则一致。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）

## B1. EMQX 版本线与里程碑

> 发布日期取自官方文档 Release Notes 的 `Release Date`，并与 GitHub Releases API 的 `published_at` 交叉比对；两者相差一天的（时区原因）以文档为准。

- 截至 2026-12-07，GitHub 上标记为 Latest 的稳定版是 **EMQX Enterprise 6.3.3（LTS），发布于 2026-11-11**；Docker Hub 的 `latest` 标签也指向 6.3.3。（来源：https://github.com/emqx/emqx/releases，访问于 2026-12-07）
- 6.3.3 之后还有两个旧分支的补丁版：5.8.12（2026-11-26，5.8 LTS 线）和 5.9.4（2026-11-27）。它们发布时间更晚，但版本号更低，不是「最新版本」。（来源：https://api.github.com/repos/emqx/emqx/releases，访问于 2026-12-07）
- 官方目前并行维护三条 LTS 线：4.4.x（2021-12-21 首发，EOL 2026-12-20）、5.8.x（2024-08-28 首发，EOL 2027-08-27）、6.3.x（2026-09-03 首发，EOL 2029-09-02）。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/eol-ee.html，访问于 2026-12-07）
- 发布节奏：功能版每季度一个，支持 18 个月；LTS 每年一个，支持 3 年；补丁版只含关键缺陷与安全修复，不加新功能。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/eol-ee.html，访问于 2026-12-07）
- **5.0**：开源版 v5.0.0 于 2022-06-17 在 GitHub 发布，官方发布博客日期为 2022-07-05；企业版 5.0.0 晚到 2023-02-03。标志性特性是 Mria（core/replicant 角色）、单集群 1 亿连接测试、MQTT over QUIC、新 Dashboard、HOCON 配置、网关框架重构。（来源：https://www.emqx.com/en/blog/emqx-v-5-0-released，访问于 2026-12-07）
- **5.8.0**（2024-08-28，LTS）：引入 Cluster Linking（跨集群互联，企业版）；同时是最后一条有开源版发行的次版本线。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v5.html，访问于 2026-12-07）
- **5.9.0**（2025-05-02）：改用 BSL 1.1 并把开源版、企业版合并为单一发行；同版本加入面向 MQTT 客户端的 Namespace（`tns` 客户端属性、按命名空间限制会话数）、速率限制重构、节点级认证/授权缓存、认证器前置条件、Fallback Actions、Dashboard 双因素登录。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v5.html，访问于 2026-12-07）
- **5.10.0**（2025-06-10）：规则引擎事件主题改为带命名空间的写法（旧名保留兼容）、事件主题支持通配符、规则 SQL 新增 `ai_completion` 函数、`mqtt.subscription_max_qos_rules`、WebSocket 连接 CPU 占用下降约 20%（官方合成基准，1 对 1 消息场景）。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v5.html，访问于 2026-12-07）
- **6.0.0**（2025-09-30，大版本）：内置 Message Queue、Dashboard 命名空间角色（多租户）、Durable Storage 优化（会话数据与其他元数据分离、默认序列化改为 ASN.1）、新增 BigQuery/AlloyDB/CockroachDB/Redshift 集成、所有安装包带 Elixir 支持。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **6.1.0**（2025-12-30）：MQTT Streams、命名空间扩展到指标/认证/授权与主题隔离、集中式证书管理 API、EMQX Tables 与 AWS Timestream for InfluxDB 连接器、规则事件 `$events/client/ping`。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **6.2.0**（2026-03-31）：订阅过滤器 Subscription Filters（`topic?条件`，按 User Property 过滤）、`delivery_messages`/`delivery_bytes` 下行限速器、A2A Agent Card Registry、`$SETOPTS` 服务端选项主题、Azure Event Grid 集成。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **6.3.0**（2026-09-03，LTS）：安全配置档 Security Profiles（`legacy`/`hardened`）、启动期 Feature Gates（`EMQX_FEATURES`）、MQTT TCP 监听器默认 `tcp_backend` 改为 `socket`、`mqtt.max_session_expiry_interval`、按 SUBSCRIBE 报文限速、Flapping 检测扩展到用户名与源 IP、Topic Metrics v2、Bigtable 集成。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **6.3.3**（2026-11-11）：以性能与资源占用为主（官方称 42 项增强中 26 项降低 CPU 或内存）；`mq.auto_create` 与 `streams.auto_create` 默认改为关闭，即订阅 `$queue/...`、`$stream/...` 不再自动建队列或流。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- 6.x 各次版本首发日期：6.0 为 2025-09-30，6.1 为 2025-12-30，6.2 为 2026-03-31，6.3 为 2026-09-03；对应 EOL 分别是 2027-03-30、2027-06-30、2027-09-30、2029-09-02。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/eol-ee.html，访问于 2026-12-07）
- 大版本之间一般不支持原地升级，官方建议新建部署后迁移配置和数据；同一大版本内的次版本支持滚动升级。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/eol-ee.html，访问于 2026-12-07）
- 文档仓库已出现 `release-7.0` 分支，但 GitHub Releases 中没有任何 7.x 版本，7.0 尚未发布。（来源：https://github.com/emqx/emqx-docs/branches，访问于 2026-12-07）

## B2. 许可证变化

- **变更点是 5.9.0**：仓库根目录 `LICENSE` 的 Licensed Work 写的是「EMQX Version 5.9.0 or later」，许可证为 Business Source License 1.1，许可方为 EMQ Technologies Incorporated。（来源：https://github.com/emqx/emqx/blob/master/LICENSE，访问于 2026-12-07）
- 官方公告与博客发布于 2025-05-07，说明从 5.9 起把社区版和企业版合并为统一平台并采用 BSL 1.1；5.9.0 本身的发布日期是 2025-05-02。（来源：https://www.emqx.com/en/news/emqx-adopts-business-source-license，访问于 2026-12-07）
- README 的表述：自 5.9.0 起从 Apache 2.0 转为 BSL 1.1，原开源版与企业版的全部功能统一为一个发行，原企业版专属功能对所有开发者可用。（来源：https://github.com/emqx/emqx/blob/master/README.md，访问于 2026-12-07）
- **最后一个 Apache 2.0 开源版是 v5.8.9（2025-12-31）**，而不是许可证公告时的 5.8.6。5.9.0 发布后，开源线又出了 v5.8.7（2025-07-02）、v5.8.8（2025-09-04）、v5.8.9；此后 5.8.10 起只有企业版标签（`e5.8.10`、`e5.8.11`、`e5.8.12`）。（来源：https://api.github.com/repos/emqx/emqx/releases，访问于 2026-12-07）
- v5.8.9 标签下的 `LICENSE` 是混合许可：默认 Apache 2.0（见 `APL.txt`），企业版应用目录自 5.0 起各自带 BSL 1.1。也就是说 5.8 及以前「开源版」只指 Apache 部分，企业版从 5.0 就已经是 BSL。（来源：https://github.com/emqx/emqx/blob/v5.8.9/LICENSE，访问于 2026-12-07）
- 许可 FAQ 明确：变更适用于 5.9.0 及之后；以 Apache 2.0 发布的旧版本继续保持 Apache 2.0；5.0.0～5.8.x 的企业版原本就是 BSL 1.1。（来源：https://www.emqx.com/en/content/license-faq，访问于 2026-12-07）
- **Additional Use Grant (a) 单节点**：允许把单个节点用于生产，前提是不以托管或嵌入方式提供给第三方；`LICENSE` 把「托管或嵌入」定义为把软件作为服务提供，或集成进面向第三方的产品或方案。（来源：https://github.com/emqx/emqx/blob/master/LICENSE，访问于 2026-12-07）
- **Additional Use Grant (b) 教育与非营利**：受认可的教育机构和非营利组织可不受限制地用于生产，前提是不以商业盈利为目的。许可 FAQ 补充说这类用户不受节点数限制，2025-05-07 的官方公告称他们可以申请免费 License Key。（来源：https://github.com/emqx/emqx/blob/master/LICENSE，访问于 2026-12-07）
- **变更日期与变更后许可证**：Change Date 为该版本发布之日起四年，Change License 为 Apache License 2.0；按版本逐个计算，没有统一的日历日期。照此推算 5.9.0 约在 2029-05 转为 Apache 2.0（推算值，官方没有逐版本列日期）。（来源：https://github.com/emqx/emqx/blob/master/LICENSE，访问于 2026-12-07）
- **集群必须有 License**：README 写明自 5.9.0 起部署超过 1 个节点的集群需要加载 License 文件；FAQ 写明集群需要商业许可。（来源：https://github.com/emqx/emqx/blob/master/README.md，访问于 2026-12-07）
- **单节点不需要申请 License Key**：安装包自带单节点 Community License，配置项 `license.key` 的默认值就是 `default`，启动即生效。（来源：https://github.com/emqx/emqx/blob/master/apps/emqx_license/src/emqx_license_schema.erl，访问于 2026-12-07）
- **Community License 的范围**：仅单节点；启动日志称允许在内部环境免费使用单个节点，集群部署以及 SaaS、托管、嵌入或转售等对外商业用途需要另外的许可。源码注释说明它是 5.9 起新的默认 Key（类型 community、客户类型 developer）。（来源：https://github.com/emqx/emqx/blob/master/apps/emqx_license/include/emqx_license.hrl，访问于 2026-12-07）
- **Community License 的会话上限**：源码常量 `DEFAULT_MAX_SESSIONS_LTYPE2` 为 10,000,000，在 e5.9.0、e5.9.4、6.0.0、master 四个标签上数值一致。官方文档和 FAQ 都没有写出这个数字，它只见于源码。（来源：https://github.com/emqx/emqx/blob/master/apps/emqx_license/include/emqx_license.hrl，访问于 2026-12-07）
- **Evaluation License**（`license.key = evaluation`）：最多 25 个并发会话，节点连续运行上限 30 天，到期后拒绝新连接，需重启节点；不允许商业使用。这相当于 5.9 之前企业版内置的试用 Key。（来源：https://github.com/emqx/emqx/blob/master/apps/emqx_license/include/emqx_license.hrl，访问于 2026-12-07）
- **Trial License**（在官网申请，邮件发放）：有效期 15 天，支持 10,000 个并发会话，试用期内企业功能全部可用，到期后集群功能被禁用，不得用于生产环境。（来源：https://docs.emqx.com/en/emqx/latest/get-started/deploy/license.html，访问于 2026-12-07）
- **会话配额的执行方式**：达到许可配额的 110% 时拒绝新连接，CONNACK 原因码 151（0x97，Quota Exceeded）；10% 是为统计延迟留的缓冲，不代表额外授权。高低水位告警默认 80% 和 75%。（来源：https://docs.emqx.com/en/emqx/latest/get-started/deploy/license.html，访问于 2026-12-07）
- **移除 License**：可在 Dashboard 或用 `emqx ctl license update default` 回退到 Community License；集群模式下不能移除，必须先解散集群。6.0 起 License 还可带 TPS 上限，超限只告警不限流。（来源：https://docs.emqx.com/en/emqx/latest/get-started/deploy/license.html，访问于 2026-12-07）
- **从开源版升级到 5.9+ 的官方路径**：先申请 License Key，再升级到同版本号的企业版（例如 v5.8.6 → e5.8.6），然后从企业版滚动升级到 5.9.0 或更新版本。（来源：https://www.emqx.com/en/content/license-faq，访问于 2026-12-07）
- 生命周期文档对社区用户的说明：可以在 BSL 条款下使用包括 LTS 分支在内的所有版本，软件不附带任何保证；企业客户的 LTS 版本有 5 年支持承诺。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/eol-ee.html，访问于 2026-12-07）

## B3. Docker 镜像

- **最后一个开源版镜像是 `emqx/emqx:5.8.9`**（2025-12-31 推送，含 linux/amd64 与 linux/arm64）。`emqx/emqx:5.8.10` 不存在（Docker Hub API 返回 404）。（来源：https://hub.docker.com/v2/repositories/emqx/emqx/tags/5.8.9，访问于 2026-12-07）
- Docker 官方库镜像 `emqx`（即 `docker pull emqx`）的 `latest`、`5`、`5.8` 标签停在 5.8.8，没有 5.8.9，也没有任何 5.9 或 6.x 标签。（来源：https://hub.docker.com/v2/repositories/library/emqx/tags，访问于 2026-12-07）
- **最新 6.x 镜像是 `emqx/emqx-enterprise:6.3.3`**（2026-11-11，含 linux/amd64 与 linux/arm64）；官方文档和 README 的示例都用 `emqx/emqx-enterprise`。（来源：https://docs.emqx.com/en/emqx/latest/get-started/deploy/install-docker.html，访问于 2026-12-07）
- **`emqx/emqx` 仓库在 5.9 之后仍在更新，内容与企业版镜像完全相同**：`emqx/emqx:6.3.3` 与 `emqx/emqx-enterprise:6.3.3` 的清单摘要都是 `sha256:54778dba…df900`，5.9.0 两个仓库的摘要也相同。（来源：https://hub.docker.com/v2/repositories/emqx/emqx/tags/6.3.3，访问于 2026-12-07）
- 由此带来的实际风险：`emqx/emqx:latest` 现在指向 6.3.3（BSL 1.1），不再是 Apache 2.0 的开源版。要固定在开源版必须显式写 `emqx/emqx:5.8.9`，不能用 `latest`。（来源：https://hub.docker.com/v2/repositories/emqx/emqx/tags/latest，访问于 2026-12-07）
- 两个仓库都提供浮动标签：`6`、`6.3`、`6.0` 等；截至调研日 `6.0` 指向 2026-12-04 推送的 6.0.5。6.0.5 在 Docker Hub 上已有镜像，但 GitHub Releases 列表里还没有对应条目，文档 Release Notes 也未收录。（来源：https://hub.docker.com/v2/repositories/emqx/emqx-enterprise/tags，访问于 2026-12-07）
- 自 6.3.1 起官方发布镜像基于 Docker Hardened Debian 13（Trixie），运行时镜像不带 `apt`、`dpkg`，无法在容器内装包；需要额外工具时要自建镜像。（来源：https://docs.emqx.com/en/emqx/latest/get-started/deploy/install-docker.html，访问于 2026-12-07）
- 自 6.3.0 起镜像入口脚本在未设置时默认 `EMQX_NODE__DEFAULT_LISTENER_ADDRESS=all`，并支持用 `EMQX_FEATURES` 环境变量选择启动哪些可选功能。（来源：https://docs.emqx.com/en/emqx/latest/get-started/deploy/install-docker.html，访问于 2026-12-07）
- 容器内需要持久化的目录是 `/opt/emqx/data` 与 `/opt/emqx/log`；节点数据存放在 `data/mnesia/<node_name>`，节点名要固定，并且 `emqx@<host>` 中的 host 必须是 IP 或 FQDN。（来源：https://docs.emqx.com/en/emqx/latest/get-started/deploy/install-docker.html，访问于 2026-12-07）
- 安装包层面，官方支持矩阵里 Ubuntu 22.04/24.04、Debian 11/12/13、Rocky Linux 8/9/10、Amazon Linux 2023 都同时提供 amd64 与 arm64；macOS 14/15/26 只提供 arm64。（来源：https://docs.emqx.com/en/emqx/latest/get-started/deploy/install.html，访问于 2026-12-07）

## B4. 开源版（5.8）与企业版的能力边界

> 依据 5.8 文档的功能对比页（含 EMQX Open Source 与 EMQX Enterprise 两列）。5.9 及以后的对比页已没有「开源版」一列，只比较自托管企业版与云服务。

- 5.8 对比页地址为 `https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html`。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **数据集成**：开源版只有 MQTT Bridge 和 Webhook/HTTP Server 两项；Kafka/Confluent、Pulsar、RabbitMQ、RocketMQ、MySQL、PostgreSQL、MongoDB、Redis、InfluxDB、TDengine、ClickHouse、Elasticsearch、S3、Kinesis、GCP Pub/Sub、Azure Event Hubs、Snowflake 等其余 30 项全部仅企业版。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **规则引擎**本身两版都有，包括内置函数、jq 函数、事件触发和 JSON 编解码；Schema Registry、Avro/Protobuf/Sparkplug B 编解码、Schema Validation、Message Transformation 仅企业版。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **仅企业版**的核心功能：多租户、Cluster Linking、文件传输 File Transfer、Flow 设计器、Schema Registry、Kafka 集成、基于 RocksDB 的数据持久化（对比页的 Data Persistence 一行）。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **安全与审计**：审计日志、Dashboard SSO、Dashboard/REST API 的 RBAC 仅企业版；TLS、QUIC、OCSP Stapling、Flapping 检测两版都有。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **认证与授权**：用户名密码、JWT、MQTT 5.0 增强认证、LDAP、PSK、X.509、数据库后端的认证与 ACL，对比页标为两版都有。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **集群与运维**：热升级、热补丁、节点疏散与集群重平衡、运行时弹性伸缩、多集群管理仅企业版；自动集群发现、脑裂恢复、过载保护两版都有。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **规模定位**：对比页给开源版写的是「集群不超过 3 节点、生产环境不超过 10 万连接、每秒 10 万条消息、无主集群」，企业版是「最多 100 节点、单集群 1 亿连接、每秒 500 万条以上、Core-Replica 集群」。这是官方的定位描述，不是代码里的硬限制，也没有给出测试条件。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **网关**：MQTT-SN、STOMP、CoAP、LwM2M、ExProto 两版都有；OCPP、JT/808、GB/T 32960 仅企业版。车联网常用的后两个在开源版里没有。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **可观测性**：对比页把 Prometheus、Grafana、Datadog、OpenTelemetry、指标标为两版都有，把告警、慢订阅、主题监控、客户端监控、Log Trace 标为仅企业版。这一行与源码打包清单有出入，见下一条和文末。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **以源码为准的应用清单**（v5.8.9 的 `reboot_lists.eterm`）：开源版公共应用包含 `emqx_slow_subs`、`emqx_prometheus`、`emqx_psk`、`emqx_auth_ldap`、`emqx_bridge_mqtt`、`emqx_bridge_http`、`emqx_rule_engine`、`emqx_durable_storage`，以及 STOMP/MQTT-SN/CoAP/LwM2M/ExProto 五个网关；企业版专属应用包含 `emqx_opentelemetry`、`emqx_schema_registry`、`emqx_schema_validation`、`emqx_message_transformation`、`emqx_ft`、`emqx_cluster_link`、`emqx_audit`、`emqx_dashboard_sso`、`emqx_dashboard_rbac`、`emqx_node_rebalance`、`emqx_ds_builtin_raft`、`emqx_auth_kerberos`、三个行业网关和全部 `emqx_bridge_*` 数据库与消息队列桥接。（来源：https://github.com/emqx/emqx/blob/v5.8.9/apps/emqx_machine/priv/reboot_lists.eterm，访问于 2026-12-07）
- **持久存储的版本差异**：5.8 开源版带 Durable Storage 框架和本地后端 `emqx_ds_builtin_local`，带 Raft 复制的 `emqx_ds_builtin_raft` 只在企业版构建里（`emqx_ds_backends` 的应用脚本按构建类型选择后端）。所以「开源版没有持久化」的说法不准确，准确说法是没有带复制的高可用持久存储。（来源：https://github.com/emqx/emqx/blob/v5.8.9/apps/emqx_machine/priv/reboot_lists.eterm，访问于 2026-12-07）
- **5.9 之后**：以上企业版专属功能全部并入统一发行，单节点在 Community License 下即可使用；真正的门槛变成「集群需要 License」和 BSL 对托管、嵌入的限制。（来源：https://github.com/emqx/emqx/blob/master/README.md，访问于 2026-12-07）

## C1. Erlang/OTP 进程模型与网络层

- EMQX 为每个客户端连接至少创建一个轻量级 Erlang 进程，每个进程有自己的消息队列（mailbox）。这句话出自配置项 `force_shutdown.max_mailbox_size` 的官方说明。（来源：https://github.com/emqx/emqx/blob/master/rel/i18n/emqx_schema.hocon，访问于 2026-12-07）
- 连接进程的保护阈值（默认值，6.3 文档）：`force_shutdown.max_mailbox_size` = 1000，`force_shutdown.max_heap_size` = 32MB，超过即强制关闭该连接进程；`force_gc.count` = 16000 条、`force_gc.bytes` = 16MB，达到后对该进程强制垃圾回收。（来源：https://docs.emqx.com/en/emqx/latest/guides/configuration/mqtt.html，访问于 2026-12-07）
- `emqx_connection` 模块负责 MQTT 的传输层，覆盖 TCP、TCP/TLS 和 QUIC Stream 三种传输；WebSocket 走 `emqx_ws_connection`，基于 `esockd_socket` 的传输走 `emqx_socket_connection`。（来源：https://github.com/emqx/emqx/blob/master/apps/emqx/src/emqx_connection.erl，访问于 2026-12-07）
- 主干依赖的网络库（master 分支 `mix.exs`）：`esockd` 5.18.3（TCP/TLS 接入）、`cowboy` 2.13.0-emqx-6 与 `ranch` 2.2.0-emqx-5（HTTP 与 WebSocket，均为 EMQ 分支）、`quicer` 0.4.13（QUIC）、`gen_rpc` 4.0.4（节点间 RPC）、`ekka` 1.0.4（集群管理）。版本号会随提交变化，写文档时宜只写库名。（来源：https://github.com/emqx/emqx/blob/master/mix.exs，访问于 2026-12-07）
- `quicer`（仓库 `emqx/quic`）是微软 MsQuic 的 Erlang NIF 绑定；EMQX 可在构建时用开关去掉 QUIC 支持。（来源：https://github.com/emqx/quic，访问于 2026-12-07）
- 6.3.0 起 MQTT TCP 监听器的默认 `tcp_backend` 从 `gen_tcp` 改为 `socket`，官方给出的理由是改善消息延迟与资源占用；仍可显式配置回 `gen_tcp`。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- 运行时版本：6.3.3 标签的 `.tool-versions` 为 Erlang/OTP 28.4.1 与 Elixir 1.19.1；6.0.0 起所有安装包通过 Mix 构建并带 Elixir 支持。（来源：https://github.com/emqx/emqx/blob/6.3.3/.tool-versions，访问于 2026-12-07）
- Erlang VM 的端口上限 `node.max_ports` 默认 `auto`，进程上限（`+P`）取端口上限的两倍；高并发场景需要显式调大，文档示例为 `node.max_ports = 2097152`。（来源：https://docs.emqx.com/en/emqx/latest/guides/performance/tune.html，访问于 2026-12-07）
- 官方「设计」文档把系统分为连接层、会话层、路由层、分布层，外加认证授权和钩子/插件两个横切部分；连接层负责 TCP/WebSocket 接入与 MQTT 编解码，会话层负责 QoS 流程、飞行窗口和离线消息。该文件以 3.0 时代的描述为主，只存在于文档仓库的 release-6.3 分支，没有列入站点导航，文档站上打不开，应视为遗留资料。（来源：https://github.com/emqx/emqx-docs/blob/release-6.3/en_US/develop/design/design.md，访问于 2026-12-07）
- 同一文档说明：PUBLISH 到达后被转成内部消息对象并分配 128 位全局唯一消息 ID，由 64 位时间戳、2 字节节点 ID、4 字节进程 PID 和 2 字节进程内序号组成；MQTT 的 16 位 Packet ID 只在会话层有效。（来源：https://github.com/emqx/emqx-docs/blob/release-6.3/en_US/develop/design/design.md，访问于 2026-12-07）
- 连接、会话、订阅、钩子、指标等运行时表用 ETS（节点本地内存表）；路由表、主题字典树、保留消息、共享订阅、黑名单、告警等用 Mnesia（5.x 起经由 Mria）。表名清单同样来自上述遗留设计文件。（来源：https://github.com/emqx/emqx-docs/blob/release-6.3/en_US/develop/design/design.md，访问于 2026-12-07）

## C2. 集群：Mria、ekka、路由与跨节点转发

- 5.0 之前的集群基于 Mnesia 全互联拓扑，文档称节点数超过 5 个时有不稳定风险；4.3 曾在基准测试中达到 1000 万连接，但需要大量调优和高规格硬件。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/introduction.html，访问于 2026-12-07）
- 5.0 起引入 Mria：它是 Mnesia 的开源扩展，通过异步事务日志复制（RLOG）实现最终一致，节点拓扑从全互联变成「核心全互联 + 副本星形」的混合结构。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）
- **Core 节点**：组成全互联的数据层，各自持有完整的最新数据副本，负责写入；只要有一个 Core 存活数据就不丢。官方建议 Core 保持静态，不做自动伸缩。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）
- **Replicant 节点**：连到 Core 被动复制数据，自身不能写，写操作转发给 Core；持有完整的本地只读副本，可以随时增删，适合放进弹性伸缩组。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）
- 默认所有节点都是 Core；官方建议 7 个节点以内用纯 Core，超过 7 个再用 Core + Replicant，起步配置为 3 个 Core 加 N 个 Replicant；10 个节点以上时让 Core 只做数据库层、不接 MQTT 流量。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）
- Replicant 通过 `node.role = replicant` 指定，且必须配合自动发现策略，不能用 `manual`。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）
- 文档写明 Core + Replicant 架构只在企业版可用，开源版只支持纯 Core 集群。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）
- 集群介绍页建议开源版把集群规模控制在 3 个节点以内，并说明这不是严格上限，只是纯 Core 小集群更稳定。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/introduction.html，访问于 2026-12-07）
- 网络要求：Core 之间延迟应低于 10 ms，超过 100 ms 集群可能不可用；建议 Core 与 Replicant 都部署在同一私有网络。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）
- 集群内有三类关键数据结构：订阅表（各节点本地、按节点分区，主题 → 本节点订阅者）、路由表（主题 → 节点，由 Core 维护并复制）、主题树（用于匹配含 `+`、`#` 的订阅，同样由 Core 复制）。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/introduction.html，访问于 2026-12-07）
- 发布路径：接入节点用主题树匹配订阅模式 → 查路由表得到目标节点 → 转发到这些节点 → 目标节点查本地订阅表投递给订阅者。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/introduction.html，访问于 2026-12-07）
- 两条节点间通道：元数据复制走 Erlang 分布式协议，默认端口 4370，单连接；消息转发走独立的 Cluster RPC 通道，使用连接池，默认端口 5370（Docker 中为 5369）。同机多节点时端口按节点名的数字后缀偏移。（来源：https://docs.emqx.com/en/emqx/latest/develop/design/clustering.html，访问于 2026-12-07）
- 官方文档只说「Cluster RPC」，没有点名实现库；代码依赖里对应的是 `emqx/gen_rpc`。（来源：https://github.com/emqx/emqx/blob/master/mix.exs，访问于 2026-12-07）
- 集群管理由 Ekka 库提供：节点自动发现、自动成集群、网络分区自愈、离线节点自动清理。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/introduction.html，访问于 2026-12-07）
- 6.3 文档列出的 `cluster.discovery_strategy` 取值为 `manual`、`static`、`dns`（A 记录与 SRV 记录）、`etcd`、`k8s`、`singleton`（禁用集群，拒绝与其他节点互连）。（来源：https://docs.emqx.com/en/emqx/latest/guides/cluster/create-cluster.html，访问于 2026-12-07）
- UDP 组播发现 `mcast` 不在 6.3 的配置选项里，但同版本的功能对比页仍把它列在自动发现方式中，两处不一致，见文末。（来源：https://docs.emqx.com/en/emqx/latest/get-started/feature-comparison.html，访问于 2026-12-07）
- `cluster.autoheal` 默认开启（分区恢复后自动重新合并）；`cluster.autoclean` 默认 `24h`（自动移除离线超时的节点）。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/introduction.html，访问于 2026-12-07）
- EMQX 内部有两套内置数据库：Mria（内存型，面向读多写少的数据，如路由表和运行时配置，按 CAP 取可用性）和 Durable Storage（磁盘型流式数据库，面向写多的大量数据，如持久会话消息和消息队列，取一致性）。（来源：https://docs.emqx.com/en/emqx/latest/develop/design/clustering.html，访问于 2026-12-07）
- Mria 表分两类：普通表（全局内容一致）和 merge 表（每条记录归某个节点所有，只有属主节点可改）。（来源：https://docs.emqx.com/en/emqx/latest/develop/design/clustering.html，访问于 2026-12-07）
- Mria 的 Prometheus 指标：Core 侧有 `emqx_mria_replicants`、`emqx_mria_server_mql`（待发给副本的事务积压，持续增长说明需要加 Core）；Replicant 侧有 `emqx_mria_lag`、`emqx_mria_bootstrap_time`、`emqx_mria_replayq_len`。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）

## C3. 官方公开的规模与性能数据

> 只收录官方给出的数字。每条都注明版本与测试条件；没有测试条件的定位性数字单独标出。

- **1 亿连接测试（EMQX 5.0 开发分支，博客页面日期 2022-05-09）**：23 节点集群，拓扑为 3 个 Core + 20 个 Replicant，Core 只处理事务、不接客户端连接。（来源：https://www.emqx.com/en/blog/reaching-100m-mqtt-connections-with-emqx-5-0，访问于 2026-12-07）
- 同一测试的机型：EMQX 节点和压测机都用 AWS `c6g.metal`（arm64，64 核）；仅连接加订阅需要 13 台压测机，加上发布需要 17 台；未使用负载均衡，压测机直连各节点；压测工具为 `emqtt-bench`。（来源：https://www.emqx.com/en/blog/reaching-100m-mqtt-connections-with-emqx-5-0，访问于 2026-12-07）
- 同一测试的负载模型：5000 万订阅者 + 5000 万发布者；每个订阅者以 QoS 1 订阅一个唯一的通配符主题 `bench/%i/#`，对应的发布者以 QoS 1 发往 `bench/%i/test`，一对一；载荷固定 256 字节；每个发布者每 90 秒发一条。（来源：https://www.emqx.com/en/blog/reaching-100m-mqtt-connections-with-emqx-5-0，访问于 2026-12-07）
- 同一测试的结果：连接建立速率 16,000 连接/秒；平均入站和出站速率均超过每秒 100 万条；发布平台期每个 Replicant 约用 90% 内存（约 113 GiB）和约 97% CPU；3 个 Core 的 CPU 低于 1%，内存约 28%（约 36 GiB）；网络流量 240～290 MB/s。博客没有报告延迟数据。（来源：https://www.emqx.com/en/blog/reaching-100m-mqtt-connections-with-emqx-5-0，访问于 2026-12-07）
- 同一博客的 Mria 与 Mnesia 对比：目标 5000 万连接、只连接和订阅不发布；RLOG 组为 3 Core + 7 Replicant，Mnesia 组为 10 节点（其中 7 个接入连接）。结论是定性的（Mnesia 在更高连接速率下出现增长变平），没有给出具体速率数值。（来源：https://www.emqx.com/en/blog/reaching-100m-mqtt-connections-with-emqx-5-0，访问于 2026-12-07）
- 引用「1 亿连接」时应带上的限定：这是通配符订阅、一对一、每连接 90 秒一条消息的低频场景，每秒 100 万条是 1 亿连接合计的速率，机型是 64 核裸金属，不能外推为普通机型或高频场景的容量。（来源：https://www.emqx.com/en/blog/reaching-100m-mqtt-connections-with-emqx-5-0，访问于 2026-12-07）
- **单节点性能参考（开源版 EMQX v5.1.6）**：4 vCPU（Intel Xeon Platinum 8378A）、8 GiB 内存、CentOS 7.9，压测机与 EMQX 走对等连接；除扇入场景用 20 个测试客户端外，其余场景为 10 个。（来源：https://docs.emqx.com/en/emqx/latest/guides/performance/performance-reference.html，访问于 2026-12-07）
- 同一测试的 QoS 场景（1000 发布者对 1000 订阅者，一对一，128 字节载荷，每档负载跑 5 分钟）：以平均 CPU 约 75% 为推荐负载，QoS 0 约 57K TPS、QoS 1 约 40K TPS、QoS 2 约 24K TPS（TPS 为入站加出站）。最接近 75% CPU 的测试点为 QoS 0 60K（CPU 78.13%，平均延迟 2.079 ms，P99 8.327 ms）、QoS 1 40K（75.56%，2.356 ms，9.485 ms）、QoS 2 20K（69.06%，2.025 ms，8.702 ms）。（来源：https://docs.emqx.com/en/emqx/latest/guides/performance/performance-reference.html，访问于 2026-12-07）
- 同一测试的载荷场景（QoS 1，40K TPS）：1 KB 载荷时 CPU 75.9%、平均延迟 3.282 ms、P99 12.519 ms；8 KB 载荷时 CPU 90.82%、平均延迟 5.884 ms、P99 17.435 ms。（来源：https://docs.emqx.com/en/emqx/latest/guides/performance/performance-reference.html，访问于 2026-12-07）
- 同一测试的发布订阅模型场景（QoS 1，128 字节）：扇入（2000 发布者，100 个共享订阅者）推荐 30K TPS；扇出（10 发布者，2000 订阅者）推荐 50K TPS；对称推荐 40K TPS。（来源：https://docs.emqx.com/en/emqx/latest/guides/performance/performance-reference.html，访问于 2026-12-07）
- 同一测试的桥接场景（两台 MQTT 服务器互相桥接，各 500 发布者与 500 订阅者，QoS 1，128 字节）：CPU 约 75% 时推荐约 25K TPS；最接近的测试点为 30K TPS，CPU 82.09%，平均延迟 5.547 ms，P99 17.004 ms。（来源：https://docs.emqx.com/en/emqx/latest/guides/performance/performance-reference.html，访问于 2026-12-07）
- **4.3 的 1000 万连接**：集群文档提到 EMQX 4.3 在基准测试中达到 1000 万并发连接，并说明需要大量调优和高性能硬件；具体节点数与机型在另一份性能报告里，本次未打开核对。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/introduction.html，访问于 2026-12-07）
- **没有测试条件的定位性数字**：README 写「单集群 1 亿以上并发连接」「每秒百万级消息、亚毫秒延迟」；6.3 功能对比页写自托管企业版「最多 100 节点、单集群 1 亿连接、每秒 500 万条以上、延迟 1～5 毫秒」。两处的延迟说法不一致，且都没有给出测试条件，不宜当作基准数据引用。（来源：https://docs.emqx.com/en/emqx/latest/get-started/feature-comparison.html，访问于 2026-12-07）
- Mria 文档里还有一句「EMQX 5.0 支持最多 23 节点的大规模集群」，对应的就是上面的 1 亿连接测试拓扑，与对比页的「最多 100 节点」不是同一口径。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/mria-introduction.html，访问于 2026-12-07）
- 官方「使用限制」页的协议与默认上限：单条消息默认最大 1024 KB、上限 256 MB；ClientID 最长 65535；Keep Alive 最大 65535 秒；主题别名最多 65535 个；延迟发布最长 42949670 秒；连接数、订阅数、主题数标注为「无限制」（实际受服务器规格约束）。（来源：https://docs.emqx.com/en/emqx/latest/get-started/restrictions.html，访问于 2026-12-07）

## C4. 会话持久化：内存会话与 Durable Sessions

- EMQX 有两种会话实现：常规会话（状态全部在节点内存里，节点重启即丢失）和持久会话（状态与收到的消息备份到 Durable Storage，节点重启后可恢复）。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- 选用哪种实现由两个条件共同决定：`durable_sessions.enable`（全局或按 zone 配置，默认关闭）和会话过期间隔。只有开启该配置且 Session Expiry Interval 大于 0 的会话才是持久会话；过期间隔为 0 的会话始终是常规会话。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- 对 MQTT 3.x 客户端，EMQX 这样推导过期间隔：Clean Session 为 true 时取 0，否则取配置项 `mqtt.session_expiry_interval`。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- **引入版本**：Durable Sessions 在 v5.7.0（2024-05-27）引入；文档称 5.7 之前所有版本只有常规会话。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- **后续演进**：5.8.0 增加新版 `wildcard_optimized` 存储布局；6.0.0 把会话数据与其他元数据分离、默认序列化改为 ASN.1、新增 RocksDB 调优项，并让共享订阅会话也能持久化；6.0.2 引入数据库组（按组设置存储软配额）；6.3.3 增加 Durable Storage 的过载保护。官方没有用「GA」或「成熟」来标注某个版本，见文末。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **Durable Storage（DS）** 是 EMQX 内置数据库，用 RocksDB 落盘，用 Raft 在集群内一致复制；它是底层存储，持久会话、消息队列、Streams 都建在它之上，不要和 Durable Sessions 混为一谈。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- 两个内嵌后端：`builtin_local`（RocksDB，面向单节点）和 `builtin_raft`（在前者之上增加集群与跨站点复制）。（来源：https://docs.emqx.com/en/emqx/latest/develop/design/durable-storage.html，访问于 2026-12-07）
- 持久会话的工作方式：会话以 QoS>0 订阅某个主题过滤器时，该过滤器在路由表里被标记为 durable，发布到匹配主题的消息除了照常投给常规会话，还会写入 DS；会话用迭代器记录在各个流中的读取进度。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- 每条持久消息在每个副本上只存一份，与订阅它的持久会话数量和在线状态无关。是否走持久路径取决于订阅者的会话类型，与发布者无关。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- 数据按发布者 ClientID 分片；分片数 `durable_storage.messages.n_shards` 在存储初始化后不可更改；副本数 `durable_storage.<DB>.replication_factor` 默认 3。6.1.1 的发行说明提到默认配置为 16 个分片。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/managing-replication.html，访问于 2026-12-07）
- 每个节点有一个持久的随机 Site ID，独立于 Erlang 节点名；可用 `emqx_ctl ds info` 查看各站点状态。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- **常规会话的优缺点**：吞吐高、延迟低、消息即时派发；但节点停止即丢会话，离线消息占内存，内存队列有长度上限，满了会丢新消息。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- **持久会话的优缺点**：可跨节点重启恢复，消息在共享的复制存储里而不是内存队列，未投递消息数量没有上限；代价是整体吞吐下降，并且因为读写都按批进行，端到端延迟高于常规会话。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- **部署限制**：数据目录必须在本地文件系统上，内嵌后端不支持 NFS、SMB/CIFS 等网络文件系统；建议 SSD。磁盘用量大致与「消息入站速率 × `durable_sessions.message_retention_period`」成正比。（来源：https://docs.emqx.com/en/emqx/latest/guides/durability/durability_introduction.html，访问于 2026-12-07）
- **功能限制**：6.2.0 新增的 `delivery_messages`、`delivery_bytes` 下行限速器只支持内存会话（`durable_sessions.enable = false`）。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **5.x 升 6.0 的不兼容点**：6.0 把持久会话状态从 Mnesia 迁到了建在 DS 上的新数据库，6.0.0 之前创建的持久会话状态在迁移中全部丢失；此前启用过持久会话的 5.x 集群升级到 6.0 需要从干净状态重建。没启用过该功能的集群不受影响。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/breaking-changes-6.0.0.html，访问于 2026-12-07）
- 5.9.0 起，`emqx ctl cluster leave` 增加了保护，阻止承担 DS 数据复制的节点直接离开集群。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v5.html，访问于 2026-12-07）
- 遗留的「设计」文件里有一段「EMQX 开源产品不支持服务器内部消息持久化，这是架构设计上的选择」，描述的是 5.7 之前的情况，与现在的 Durable Sessions 相矛盾；网上不少二手资料仍在转述这句话，写文档时不要沿用。（来源：https://github.com/emqx/emqx-docs/blob/release-6.3/en_US/develop/design/design.md，访问于 2026-12-07）

## C5. 规则引擎与数据集成

- 规则由三部分组成：数据源（`FROM`，可以是消息主题、事件主题或外部系统）、数据转换（`SELECT`，提取与变换字段）、动作（对 SQL 结果执行的操作）。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rules.html，访问于 2026-12-07）
- `SELECT` 语句的基本形式是 `SELECT <字段表达式> FROM <主题> [WHERE <条件>]`；`FROM` 后可列多个主题过滤器，用双引号括起；消息载荷的字段统一放在 `payload` 下，用点号取嵌套字段（要求载荷是 JSON 或 Map），用 `as` 重命名。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-syntax.html，访问于 2026-12-07）
- `FOREACH` 语句是 `SELECT` 的一般化形式，一条输入可产生零到多条输出：`FOREACH <数组表达式> [as <名字>] [DO <字段表达式>] [INCASE <条件>] FROM <主题> [WHERE <条件>]`，其中 `DO` 对应逐元素变换，`INCASE` 对应逐元素过滤。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-syntax.html，访问于 2026-12-07）
- SQL 还支持算术运算、逻辑运算和 `CASE` 表达式。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-syntax.html，访问于 2026-12-07）
- 内置函数的分类（6.3 文档）：数学、类型判断、类型转换、字符串、Map、数组、哈希、压缩与解压、位运算、比特序列、编解码、日期时间、UUID、系统、条件函数；另外支持 jq 函数（6.2.0 把 jq 库升到 1.8.1，有若干细微的不兼容）。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-builtin-functions.html，访问于 2026-12-07）
- **事件主题在 5.10.0 改名**：改成带命名空间的层级写法，旧名保留兼容，官方建议新配置都用新名。SQL 语法文档里的示例仍在用旧名 `$events/client_connected`。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-events-and-fields.html，访问于 2026-12-07）
- 新旧对照：`$events/client_connected` → `$events/client/connected`；`client_disconnected` → `client/disconnected`；`client_connack` → `client/connack`；`client_check_authz_complete` → `auth/check_authz_complete`；`client_check_authn_complete` → `auth/check_authn_complete`；`session_subscribed` → `session/subscribed`；`session_unsubscribed` → `session/unsubscribed`；`message_delivered` → `message/delivered`；`message_acked` → `message/acked`；`message_dropped` → `message/dropped`；`delivery_dropped` → `message/delivery_dropped`；`message_transformation_failed` → `message_transformation/failed`；`schema_validation_failed` → `schema_validation/failed`。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-events-and-fields.html，访问于 2026-12-07）
- 6.3 文档的事件主题清单共 14 个：上面 11 个客户端、会话、消息类事件，加上 `$events/sys/alarm_activated`、`$events/sys/alarm_deactivated`、`$events/client/ping`（6.1.0 新增，收到 PINGREQ 时触发）。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-events-and-fields.html，访问于 2026-12-07）
- 5.10.0 起事件主题支持通配符，可以写 `$events/#`、`$events/sys/+` 一次匹配多个事件。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v5.html，访问于 2026-12-07）
- 客户端默认不能直接订阅事件主题，事件只能通过规则的 `FROM` 取得；要在客户端侧拿上下线通知可改订 `$SYS` 系统主题。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-events-and-fields.html，访问于 2026-12-07）
- 来自外部系统的数据在规则里用 `$bridges/<type>:<name>` 作为数据源，例如 `"$bridges/mqtt:my_mqtt_bridge"`。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rule-sql-events-and-fields.html，访问于 2026-12-07）
- 规则的三类动作：消息重发布（发到指定 MQTT 主题）、控制台输出（打到日志，调试用）、转发到 Sink（写入外部系统）。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rules.html，访问于 2026-12-07）
- **术语演变**：5.4.0 起原来的「数据桥接 Data Bridge」按数据方向拆成 Sink（输出）和 Source（输入）。可作为 Source 的外部系统，数据集成总览页列的是 MQTT、Kafka、GCP PubSub 三种，Flow 设计器页多列了一种 RabbitMQ，两处不一致。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/data-bridges.html，访问于 2026-12-07）
- **Connector**：只负责到外部系统的底层连接，一个 Connector 可被多个 Sink 或 Source 复用，连接配置与数据处理配置因此分离。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/connector.html，访问于 2026-12-07）
- **Sink**：挂在规则动作上的输出组件，模板里用 `${var}`、`${payload.temp}` 取规则输出的字段，`${.}` 取全部输出的 JSON 串；取不到的变量会得到字符串 `undefined`。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/data-bridges.html，访问于 2026-12-07）
- Sink 的通用特性（并非每种 Sink 都全部实现）：默认开启的异步请求模式（订阅者可能先于外部系统收到消息；要严格保序需把 `max_inflight` 设为 1）、批量模式、缓冲队列（超出容量按 FIFO 丢弃，磁盘缓存 Kafka 在 `data/kafka`，其余在 `data/bufs`）、SQL 预处理语句、Fallback Actions（5.9.0 新增）。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/data-bridges.html，访问于 2026-12-07）
- **Flow 设计器**：Dashboard 里的可视化编排工具，把规则与数据集成画成有向无环图，与 SQL 编辑器创建的规则互通；5.8.0 起可以直接测试所建的 Flow。（来源：https://docs.emqx.com/en/emqx/latest/develop/flow-designer/introduction.html，访问于 2026-12-07）
- Flow 的节点约束：至少一个 Source 节点（消息、事件或外部系统）和至少一个 Sink 节点；Processing 可选，最多一个函数节点和一个过滤节点，过滤节点只能接在函数节点之后；过滤支持 `>`、`<`、`<=`、`>=`、`<>`、`!=`、`=`、`=~`。（来源：https://docs.emqx.com/en/emqx/latest/develop/flow-designer/introduction.html，访问于 2026-12-07）
- 5.10.0 的规则 SQL 新增 `ai_completion` 函数；Flow 设计器提供 OpenAI、Anthropic 节点，6.0.0 增加 Google Gemini。（来源：https://docs.emqx.com/en/emqx/latest/get-started/new-features.html，访问于 2026-12-07）
- 6.0.3 起，开启命名空间后规则默认按命名空间隔离触发：属于某命名空间的规则只被同一命名空间客户端的消息和事件触发（`rule_engine.limit_selects_in_namespace`）。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/rules.html，访问于 2026-12-07）

## C6. 认证与授权

- EMQX 默认不启用认证，任何客户端都能连接；官方要求生产环境至少预先配置一种认证方式。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- 支持的认证机制有五类：X.509 证书认证（TLS 单向或双向）、JWT、用户名/密码、MQTT 5.0 增强认证、TLS-PSK。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- 密码认证的后端：内置数据库（Mnesia）、MySQL、PostgreSQL、MongoDB、Redis、LDAP、外部 HTTP 服务。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- 其他认证器：JWT（可配置密钥或 JWKS 端点）、SCRAM（内置数据库或基于 REST API）、GSSAPI/Kerberos、基于客户端信息的规则认证（Client-info）。SCRAM 与 Kerberos 都走 MQTT 5.0 增强认证流程。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- **认证链**：多个认证器按顺序求值，链上每个认证器类型必须不同。找到凭据且校验通过就放行；找到凭据但校验失败就拒绝；没找到凭据才交给下一个；全部跳过或都无法认证时默认拒绝。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- 启用 X.509 证书认证时，它总是先于认证链执行。认证链只适用于 MQTT 客户端，网关只能配单个认证器。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- **认证器前置条件**（5.9 起）：用 Variform 表达式按 `listener`、`username`、`clientid` 等客户端属性决定是否调用某个认证器，可避免对外部系统的无谓请求。授权数据源的前置条件是 6.3.0 加入的。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- **后端故障处理**（6.3.3 起）：`authentication_settings.ignore_backend_failures` 默认 `per_security_profile`，在 `legacy` 档下忽略故障并继续下一个认证器，在 `hardened` 档下直接拒绝客户端。授权侧有对应的 `authorization.ignore_backend_failures`。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- **密码散列**：支持 plain、md5、sha、sha256、sha512（可设盐的位置为前缀、后缀或不加盐），以及 bcrypt 和 pbkdf2。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- **超级用户与权限预设**：认证结果里的 `is_superuser` 可使该客户端跳过全部授权检查；JWT 与 HTTP 认证还能在认证阶段直接下发该客户端的 ACL。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- 6.0.0 起认证后端可在成功结果里返回 `clientid_override`，用来替换客户端原本的 ClientID。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authn/authn.html，访问于 2026-12-07）
- **授权数据源**：ACL 文件、内置数据库、MySQL、PostgreSQL、MongoDB、Redis、LDAP、HTTP。默认配置了一个基于文件的授权器。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/authz.html，访问于 2026-12-07）
- 一条权限数据由四部分构成：许可（allow/deny）、客户端（ClientID、用户名或 IP）、操作（发布、订阅或两者）、操作细节（主题，以及 5.1.1 起支持的 QoS 与保留消息标志）。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/authz.html，访问于 2026-12-07）
- **ACL 文件格式**：以句点结尾的 Erlang 元组列表，自上而下匹配，命中即停。四个位置依次是许可、客户端匹配（`username`、`clientid`、`client_attr`、`ipaddr`、`ipaddrs`、`all`，可用 `re` 正则和 `and`/`or` 组合）、操作（`publish`、`subscribe`、`all`，可附 `qos`、`retain`）、主题列表（可用通配符、`${clientid}` 之类的占位符，`{eq, "foo/#"}` 表示按字面精确匹配）。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/file.html，访问于 2026-12-07）
- 默认 ACL 文件最后一条是 `{allow, all}`，会放行所有未命中的请求；官方提示生产环境要改成 `{deny, all}`，或者禁用、移除文件授权器。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/file.html，访问于 2026-12-07）
- **授权链**：按数据源顺序检查，某个数据源没有匹配规则就看下一个，全部没有匹配时按 `authorization.no_match` 处理。该项默认值在 6.0.0 从 `allow` 改为 `deny`；同一页 Dashboard 字段表里仍写着默认 `allow`，以配置说明和发行说明为准。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/authz.html，访问于 2026-12-07）
- `authorization.deny_action` 决定操作被拒后的处理：`ignore`（默认，静默忽略）或 `disconnect`（断开连接）。这是全局设置，不能按监听器配置。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/authz.html，访问于 2026-12-07）
- **客户端授权缓存**：按会话缓存授权结果，默认开启，`cache.max_size` 默认 32 条，`cache.ttl` 默认 1 分钟，可用 `cache.excludes` 排除主题；客户端断开或重连时清空。只依赖 JWT 下发权限时官方建议关掉它。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/authz.html，访问于 2026-12-07）
- **外部资源缓存**：节点级缓存，缓存来自外部后端（MySQL、MongoDB、Redis 等）的认证与授权查询结果，同节点所有会话共享；对内置数据库不生效。5.9.0 引入。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/authz.html，访问于 2026-12-07）
- **规则变更的生效时机**：修改授权规则不会撤销已经建立的订阅，已订阅的在线客户端在连接存续期间继续收消息，持久会话重连时也会直接恢复原订阅。要收回读权限必须改规则后删除该客户端会话，例如 `DELETE /api/v5/clients/{clientid}`。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/authz.html，访问于 2026-12-07）
- 检查优先级：超级用户 > 认证阶段下发的权限数据 > 授权检查。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/authz/authz.html，访问于 2026-12-07）
- 5.9.0 起认证与授权模板、ACL 规则的匹配条件都可以使用 `zone` 和 `listener`，例如只允许经 `ssl:default` 监听器接入的客户端订阅 `${username}/#`。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v5.html，访问于 2026-12-07）

## C7. 流量控制与保护

> 默认值取自 6.3 文档与 master 分支配置定义，旧版本可能不同，引用时请带版本。

- **速率限制的三个层级**：监听器级（`listeners.<type>.<name>` 下配置）、节点级（`mqtt.limiter`，也可嵌在 zone 里）、命名空间级（覆盖监听器级）。速率写法是「数量/时间」，如 `1000/s`、`500/10s`、`1MB/s`，另有对应的 `*_burst` 突发额度。（来源：https://docs.emqx.com/en/emqx/latest/guides/rate-limit.html，访问于 2026-12-07）
- **连接速率** `max_conn_rate` / `max_conn_burst`：达到上限后暂停接受新连接。（来源：https://docs.emqx.com/en/emqx/latest/guides/rate-limit.html，访问于 2026-12-07）
- **发布消息速率** `messages_rate` 与 **发布字节速率** `bytes_rate`（均按单个客户端计）：监听器级超限时暂停读取该客户端的数据，即靠 TCP 背压；节点级超限时丢弃 QoS 0 消息，并以 0x97（Quota Exceeded）拒绝 QoS 1/2 消息。两级的超限行为不同。（来源：https://docs.emqx.com/en/emqx/latest/guides/rate-limit.html，访问于 2026-12-07）
- **订阅报文速率** `subscribes_rate`（6.3.0 新增，默认 `infinity` 即不限）：按 SUBSCRIBE 报文计数而不是按主题过滤器计数；超限时不处理该报文但保持连接，MQTT 5.0 在 SUBACK 中对每个过滤器返回 0x97，3.x 返回 0x80。（来源：https://docs.emqx.com/en/emqx/latest/guides/rate-limit.html，访问于 2026-12-07）
- **下行投递限速** `delivery_messages_rate` / `delivery_bytes_rate`（6.2.0 新增，默认 `infinity`）：限制 EMQX 向单个订阅者投递的速度；超限时 QoS 0 丢弃，QoS 1/2 进入内部队列延迟重试；只对内存会话有效，启用持久会话后不起作用。（来源：https://docs.emqx.com/en/emqx/latest/guides/rate-limit.html，访问于 2026-12-07）
- **5.9.0 重构了限速**（PR #14773）：配置结构与 5.1.0 之前的版本不兼容，未公开的 `/configs/limiter` 接口被移除。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/breaking-changes-ee-5.9.html，访问于 2026-12-07）
- **重构带来的一个坑**：5.9.0、5.9.1 和 5.10.0 中监听器的 `max_conn_rate` / `max_conn_burst` 是按每个 acceptor 生效的；5.9.2 和 6.0.0 恢复为按监听器生效。从这三个版本升级时要把配置值乘以该监听器的 acceptor 数才能保持原有效果。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/breaking-changes-6.0.0.html，访问于 2026-12-07）
- **最大连接数**：每个监听器的 `max_connections` 限制并发连接数，文档示例值为 1024000；节点整体还受 `node.max_ports` 与操作系统文件描述符上限约束。（来源：https://docs.emqx.com/en/emqx/latest/guides/performance/tune.html，访问于 2026-12-07）
- **飞行窗口** `mqtt.max_inflight`：默认 32，取值 1～65535，限制同时在途的未确认 QoS 1/2 消息数。对 MQTT 5.0 客户端取它与客户端 Receive Maximum 中的较小者；EMQX 在 CONNACK 中下发的 Receive Maximum 也以它为上限。（来源：https://docs.emqx.com/en/emqx/latest/develop/design/inflight-window-and-message-queue.html，访问于 2026-12-07）
- **消息队列** `mqtt.max_mqueue_len`：默认 1000，0 表示不限，只针对内存会话。消息进入队列的三种情形：客户端离线但会话保留、QoS 1/2 在等飞行窗口或投递配额、连接拥塞。（来源：https://docs.emqx.com/en/emqx/latest/develop/design/inflight-window-and-message-queue.html，访问于 2026-12-07）
- **队列满时的淘汰策略**（6.3 文档）：优先淘汰最旧的 QoS 0 消息，没有 QoS 0 时才淘汰最旧的其他消息；开启主题优先级后，长度上限与淘汰策略对每个优先级队列分别生效。`mqtt.mqueue_store_qos0` 默认 true。（来源：https://docs.emqx.com/en/emqx/latest/develop/design/inflight-window-and-message-queue.html，访问于 2026-12-07）
- **其他会话级默认值**（6.3）：`max_packet_size` 1MB、`max_clientid_len` 65535、`max_topic_levels` 128、`max_topic_alias` 65535、`max_subscriptions` 不限、`max_awaiting_rel` 100（超出后新的 QoS 2 PUBLISH 以 0x93 拒绝）、`await_rel_timeout` 300s、`session_expiry_interval` 2h（用于 3.x 的 Clean Session=false 客户端）、`keepalive_multiplier` 1.5。（来源：https://docs.emqx.com/en/emqx/latest/guides/configuration/mqtt.html，访问于 2026-12-07）
- **重传间隔** `mqtt.retry_interval` 在 6.3 文档中默认 `infinity`，即连接存续期间不做定时重传，只在会话恢复时重放未确认消息；这与 MQTT 5.0 规范 4.4 的要求一致。更早版本的默认值本次未逐版本核对，见文末。（来源：https://docs.emqx.com/en/emqx/latest/develop/design/retransmission.html，访问于 2026-12-07）
- **强制关闭与强制 GC**：`force_shutdown.max_mailbox_size` 默认 1000、`max_heap_size` 默认 32MB，连接进程超过任一阈值即被强制关闭；`force_gc.count` 默认 16000、`force_gc.bytes` 默认 16MB。（来源：https://docs.emqx.com/en/emqx/latest/guides/configuration/mqtt.html，访问于 2026-12-07）
- **过载保护** `overload_protection`：`enable` 默认 false；开启后在高负载下可延后后台任务（`backoff_delay` 默认 1）、跳过进程休眠（`backoff_hibernation` 默认 true）、关闭新进连接（`backoff_new_conn` 默认 true）、跳过强制 GC（`backoff_gc` 默认 false）。文档站没有专门的页面，这些来自源码中的配置定义。（来源：https://github.com/emqx/emqx/blob/master/apps/emqx/src/emqx_schema.erl，访问于 2026-12-07）
- **6.3.3 新增的两处过载保护**：Durable Storage 写路径（事务管理器队列达到上限时以可重试的 `overloaded` 错误中止排队事务）和 TLS 握手（大量握手排队时监听器拒绝新连接）。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **连接抖动检测 Flapping Detect**：默认关闭；在时间窗内同一标识的 CONNECT 次数达到阈值就临时封禁，默认窗口 1 分钟、阈值 15 次、封禁 5 分钟。被封禁后新连接在认证之前就被拒绝，已有连接不受影响。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/flapping-detect.html，访问于 2026-12-07）
- 6.3.0 起抖动检测可按 ClientID、用户名、源 IP 三个维度独立配置（`flapping_detect.by_clientid`、`by_username`、`by_peerhost`）；原来的扁平字段 `enable`、`window_time`、`max_count`、`ban_time` 标为废弃，但仍被接受并映射到 `by_clientid`。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/flapping-detect.html，访问于 2026-12-07）
- **黑名单 Banned Clients**：可按 ClientID、用户名、源 IP 封禁，也支持对 ClientID 和用户名用正则、对 IP 用 CIDR 范围。正则规则对已连接的客户端不生效，规则多了会拖慢连接，因为每次接入都要逐条检查。通过 Dashboard 或 `/banned` REST API 管理。（来源：https://docs.emqx.com/en/emqx/latest/guides/access-control/blacklist.html，访问于 2026-12-07）
- **慢订阅统计**：从消息到达 EMQX 起计时，到 QoS 0 发送成功、QoS 1 收到 PUBACK、QoS 2 收到 PUBCOMP 为止；延迟超过阈值（最小可设 100ms）的「订阅者 + 主题」进入榜单，最多保留 1000 条，默认 300 秒内未再触发就移出。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/slow-subscribers-statistics.html，访问于 2026-12-07）
- 6.3.0 改进了慢订阅者或拥塞连接上的内存会话投递：跟踪连接发送队列的拥塞状态，拥塞时把 QoS 0 投递改走会话消息队列，而不是继续直接推给连接。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- 6.3.0 新增 `mqtt.max_session_expiry_interval`（默认 `infinity`），用来限制 MQTT 5.0 客户端在 CONNECT 或 DISCONNECT 中请求的会话过期间隔，超出时静默截断并在 CONNACK 里回写截断后的值。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）

## C8. 可观测性

- **Prometheus 两种模式**：Pull（推荐，Prometheus 直接抓 EMQX 的 REST 端点，指标最全）与 Push（EMQX 把基础指标推到 Pushgateway，适合 Prometheus 无法直连 EMQX 的场景）。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/prometheus.html，访问于 2026-12-07）
- **抓取端点**（都挂在 Dashboard 监听器上，默认端口 18083）：`/api/v5/prometheus/stats`（基础指标与计数器）、`/namespaced_stats`（按命名空间聚合）、`/auth`（认证、授权、封禁）、`/data_integration`（规则、连接器、动作、Sink/Source、编解码）、`/schema_validation`、`/message_transformation`、`/topic_metrics`（6.3 起）。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/prometheus.html，访问于 2026-12-07）
- 抓取端点的 `mode` 查询参数：`node`（默认，只返回接收请求的节点）、`all_nodes_aggregated`（全集群聚合）、`all_nodes_unaggregated`（各节点分别给出，带 `node` 标签）。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/prometheus.html，访问于 2026-12-07）
- **6.3.0 起抓取端点默认要求认证**，无凭据返回 401。长期运行的 Prometheus 应使用带 `monitoring` 权限范围的专用 API Key 做 HTTP Basic 认证；也可设 `prometheus.enable_basic_auth = false` 关闭认证。升级上来且显式设过 `false` 或使用旧格式配置的，仍然允许匿名抓取。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/prometheus.html，访问于 2026-12-07）
- **OpenTelemetry**：EMQX 通过 OTLP/gRPC 把指标、追踪、日志三类遥测数据直接推给 OpenTelemetry Collector，6.3.0 起也可经 OTLP HTTP/protobuf 直接导出到 Dynatrace。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/opentelemetry/opentelemetry.html，访问于 2026-12-07）
- OpenTelemetry 导出端点默认 `http://localhost:4317`，必须是带 `http` 或 `https` 协议和显式端口的 URL，`localhost:4317` 这类写法无效。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/opentelemetry/e2e-traces.html，访问于 2026-12-07）
- **端到端追踪**：自 5.8.3 起支持基于 OpenTelemetry 的 MQTT 端到端追踪，覆盖消息的发布、路由和投递，跨节点可用。官方提示它影响性能，只在需要时开启；Span 批量导出，默认间隔 5 秒，队列满时会丢弃 Span。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/opentelemetry/e2e-traces.html，访问于 2026-12-07）
- 6.3.0 起 OpenTelemetry 由同名 Feature Gate 控制；手动设置 `EMQX_FEATURES` 时，启用 `opentelemetry` 会连带启用它依赖的 `dashboard`。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/opentelemetry/opentelemetry.html，访问于 2026-12-07）
- OpenTelemetry 在 5.8 属于企业版应用（`emqx_opentelemetry` 在 v5.8.9 的企业版清单里，带 BSL 许可文件），尽管 5.8 功能对比页把它标为两版都有；5.9 起并入统一发行。（来源：https://github.com/emqx/emqx/blob/v5.8.9/apps/emqx_machine/priv/reboot_lists.eterm，访问于 2026-12-07）
- **日志追踪 Log Trace**：5.0 引入，可按 ClientID、主题、IP 地址或规则 ID 实时输出 debug 级日志，用 Erlang Logger Filter 实现，各连接进程自行过滤后异步写入独立的追踪文件；节点或集群重启后未结束的追踪自动恢复。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/tracer.html，访问于 2026-12-07）
- 6.0.0 起可配置追踪数量上限 `trace.max_traces` 和单文件大小 `trace.max_file_size`，文件写满后滚动到新文件而不是停止；6.0.3 起追踪按命名空间隔离。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/tracer.html，访问于 2026-12-07）
- **日志**：默认级别 `warning`，格式可选 `text`（默认）或 `json`；默认输出目标由环境变量 `EMQX_DEFAULT_LOG_HANDLER` 决定，缺省为 `console`，经 systemd 启动时为 `file`。连接日志与解析错误日志中的原始 MQTT 报文数据默认脱敏。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/log.html，访问于 2026-12-07）
- **`$SYS` 系统主题**：EMQX 周期性地把运行状态、统计和客户端上下线事件发布到 `$SYS/brokers/{node}/` 之下，包括 `version`、`uptime`、`datetime`、`sysdescr`、`clients/{clientid}/connected` 与 `disconnected`、`stats/...`、`metrics/...`、`alarms/activate` 与 `deactivate`、`sysmon/long_gc`、`long_schedule`、`large_heap`、`busy_port`、`busy_dist_port`。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/mqtt-system-topics.html，访问于 2026-12-07）
- 默认只允许本机（localhost）上的 MQTT 客户端订阅 `$SYS`，要放开需改 ACL 规则；客户端上下线事件默认开启，可用 `sys_topics.sys_event_messages` 关闭。官方建议优先用耦合更低的方式（例如规则引擎的事件）获取这些数据。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/mqtt-system-topics.html，访问于 2026-12-07）
- **内置告警**：`high_system_memory_usage`、`high_process_memory_usage`、`high_cpu_usage`、`too_many_processes`、`license_quota`、`license_expiry`、`license_tps`、`partition`（节点分区）、`resource`（外部资源断开）、`conn_congestion`（连接进程拥塞）。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/alarms.html，访问于 2026-12-07）
- 告警可从 Dashboard、`$SYS` 告警主题、日志、REST API 四处获取，也可通过规则引擎事件 `$events/sys/alarm_activated` 与 `alarm_deactivated` 触发 Webhook 外发。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/alarms.html，访问于 2026-12-07）
- **其他诊断工具**：指标与统计（Dashboard、HTTP API、系统主题）、Datadog 集成、Topic Metrics（6.3 起支持带通配符的命名集合并可导出到 Prometheus）、慢订阅统计、Mria 日志与告警。（来源：https://docs.emqx.com/en/emqx/latest/guides/observability/overview.html，访问于 2026-12-07）
- 6.3 的会话缓冲观测：跟踪会话缓冲的载荷字节数，超过阈值时告警，并可用 `emqx ctl session-top` 找出占用最大的会话。（来源：https://docs.emqx.com/en/emqx/latest/get-started/new-features.html，访问于 2026-12-07）

## C9. 5.9～6.x 新能力与引入版本

- **Message Queue（6.0.0 引入）**：具名的、持久的服务端消息缓冲。队列用主题过滤器决定哪些发布消息入队，订阅者在不在线都会保存；建在内嵌的 Durable Storage 之上。（来源：https://docs.emqx.com/en/emqx/latest/develop/message-queue/message-queue-concept.html，访问于 2026-12-07）
- **队列的订阅语法变过一次**：6.0.0 是 `$q/{topic}`，以主题过滤器作为队列标识；6.1.1 改为具名队列 `$queue/<name>` 或 `$queue/<name>/<topic_filter>`，名称只能含字母、数字、下划线、连字符和点。旧的 `$q` 接口标为废弃但仍可用。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **与共享订阅的冲突**：启用 Message Queue 后，`$queue/` 前缀被队列订阅占用，不能再当作共享订阅的旧式前缀使用。（来源：https://docs.emqx.com/en/emqx/latest/get-started/new-features.html，访问于 2026-12-07）
- **队列的投递语义**：无论发布和订阅用什么 QoS，一律按 QoS 1（至少一次）投递，客户端确认后消息才从队列移除；分发策略有随机、轮询、最少在途三种；可设 TTL 与容量上限；配置键表达式后启用 Last-Value 语义（同键新消息覆盖未消费的旧消息）。（来源：https://docs.emqx.com/en/emqx/latest/develop/message-queue/message-queue-concept.html，访问于 2026-12-07）
- **队列的限制**：经配置了 mountpoint 的监听器接入的客户端无法使用，订阅会被当成普通订阅且不报错；数据目录不能放在 NFS、SMB 等网络文件系统上；队列的主题过滤器创建后不能修改。（来源：https://docs.emqx.com/en/emqx/latest/develop/message-queue/message-queue-concept.html，访问于 2026-12-07）
- **6.3.3 的默认值变更**：`mq.auto_create` 和 `streams.auto_create` 默认改为关闭，订阅 `$queue/...` 或 `$stream/...` 不再自动创建队列或流，需要先显式声明。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **MQTT Streams（6.1.0 引入，截至 6.3 文档仍标注为 Beta）**：把匹配主题过滤器的消息持续写入具名的持久流，消费者可以从指定位置回放。官方提示其功能和接口可能发生较大变化。（来源：https://docs.emqx.com/en/emqx/latest/develop/mqtt-stream/mqtt-stream-concept.html，访问于 2026-12-07）
- **Streams 的订阅语法同样变过**：6.1.0 是 `$s/<timestamp>/topic/filter`；6.1.1 改为 `$stream/<name>` 或 `$stream/<name>/<topic_filter>`，回放起点通过订阅属性 `stream-offset` 指定（时间戳、`earliest` 或 `latest`）。旧的 `$s` 接口标为废弃但仍可用。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **Streams 的两种形态**：普通流保留全部匹配消息；Last-Value 流对同一流键只保留最新一条。同键消息严格按发布顺序投递；保留策略可按时间和大小设置；同样不支持带 mountpoint 的监听器。（来源：https://docs.emqx.com/en/emqx/latest/develop/mqtt-stream/mqtt-stream-concept.html，访问于 2026-12-07）
- **Namespace / 多租户分三步落地**：5.9.0 引入 MQTT 客户端命名空间（按 `tns` 客户端属性分组，可设每命名空间的会话数与速率上限）；6.0.0 增加管理侧命名空间（Dashboard、CLI、API 用户的命名空间角色，如 `ns:team_a::administrator`）；6.1.0 扩展到命名空间级指标、内置认证与授权数据，并支持用命名空间作 mountpoint 做主题隔离。（来源：https://docs.emqx.com/en/emqx/latest/guides/multi-tenancy/namespace-overview.html，访问于 2026-12-07）
- **命名空间的隔离不是默认生效的**：`tns` 属性不会自动产生，要从用户名、SNI 等连接元数据配置推导；ClientID 覆盖和主题前缀也要手动配置（如 `mqtt.clientid_override`）。（来源：https://docs.emqx.com/en/emqx/latest/guides/multi-tenancy/namespace-overview.html，访问于 2026-12-07）
- **官方对管理侧命名空间的定位**：面向可信的内部部署（同一组织内分团队、分业务线），不提供强隔离保证，不是面向公网或不可信多租户的安全边界；公有多租户场景目前不是开箱即用。（来源：https://docs.emqx.com/en/emqx/latest/guides/multi-tenancy/namespace-overview.html，访问于 2026-12-07）
- **MQTT over QUIC 的现状**：5.0 引入；文档称它还不是 MQTT 的标准协议，但已可用于生产，EMQ 在推动 OASIS 标准化。（来源：https://docs.emqx.com/en/emqx/latest/develop/mqtt-over-quic/introduction.html，访问于 2026-12-07）
- **QUIC 的已知限制**（6.3 文档）：不支持保留会话状态，客户端重连后需要重新订阅；数据流被任一方意外关闭时 QoS 1/2 的消息状态不保留；服务端流优先级、服务端流控、不可靠数据报尚未利用。（来源：https://docs.emqx.com/en/emqx/latest/develop/mqtt-over-quic/introduction.html，访问于 2026-12-07）
- **QUIC 的近期变化**：6.3.0 支持从 QUIC 连接提取对端证书，QUIC mTLS 监听器可以用 `peer_cert_as_username`；6.3.3 废弃 QUIC 监听器的 `ssl_options.hibernate_after`，改为统一遵循 `mqtt.hibernate_after`。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）
- **Subscription Filters（6.2.0）**：MQTT 5.0 订阅者在主题过滤器后加 `?条件`，如 `sensor/+/temperature?location=roomA&value>25`，EMQX 按消息的 User Property 过滤后再投递；由 `mqtt.subscription_message_filter` 控制，默认关闭，关闭时 `?` 只是主题过滤器的普通字符。（来源：https://docs.emqx.com/en/emqx/latest/develop/subscription-filter/subscription-filter-concept.html，访问于 2026-12-07）
- **Security Profiles 与 Feature Gates（6.3.0）**：`EMQX_SECURITY_PROFILE` 选择 `legacy`（默认，保持旧版默认行为）或 `hardened`（收紧监听暴露、认证、授权、延迟发布、扩展与 Dashboard 访问）；`EMQX_FEATURES` 取 `FULL`、`ESSENTIAL` 或显式功能列表，决定启动哪些可选功能。两者都在启动时确定，集群各节点应保持一致。（来源：https://docs.emqx.com/en/emqx/latest/get-started/new-features.html，访问于 2026-12-07）
- **Cluster Linking（5.8.0）**：让多个独立的 EMQX 集群互联并交换消息，面向跨地域部署；5.8 属企业版功能。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v5.html，访问于 2026-12-07）
- **AI 相关**：5.10.0 规则 SQL 的 `ai_completion`；6.0.0 Flow 设计器支持 Gemini；6.2.0 的 A2A Agent Card Registry；6.3 文档另有 MCP over MQTT、MCP Bridge、多媒体 AI 等章节。这些与车联网主线关系不大，只记版本点。（来源：https://docs.emqx.com/en/emqx/latest/release-notes/changes-ee-v6.html，访问于 2026-12-07）

## 未核实与存疑

- **ISO/IEC 20922 的年份与版次**：OASIS 2016-07-19 的公告确认了编号 ISO/IEC 20922 且对应 MQTT 3.1.1；「:2016、第 1 版、2016-06」这部分只来自搜索摘要，iso.org 对自动访问返回 403，未能直接读到页面。（来源：https://www.iso.org/standard/69466.html，访问于 2026-12-07）
- **MQTT 5.0 是否有 ISO/IEC 编号**：本次没有查到任何一手来源，未核实。文档里只宜写「3.1.1 同时是 ISO/IEC 20922」，不要把 5.0 也写进去。
- **Community License 的会话上限 10,000,000**：只见于源码常量，官方文档、FAQ、公告都没有提到连接数限制；它是技术上限而不是合同条款，不宜写成「官方承诺单节点可免费用到一千万连接」。（来源：https://github.com/emqx/emqx/blob/master/apps/emqx_license/include/emqx_license.hrl，访问于 2026-12-07）
- **单节点生产使用的边界**：`LICENSE` 的授权条件是「不以托管或嵌入方式提供给第三方」；启动日志的说法是「内部环境免费使用单个节点」；文档称 Community License「有限的商业使用许可」。三处措辞不完全一致，涉及合规判断时应以 `LICENSE` 原文为准，必要时向 EMQ 确认。（来源：https://github.com/emqx/emqx/blob/master/LICENSE，访问于 2026-12-07）
- **v5.8.9 之后开源线是否还会出补丁**：没有找到官方的终止声明。事实是 2025-12-31 之后 5.8 线的三个补丁都只有企业版标签。「v5.8.9 是最后一个开源版」是依据发行记录作出的判断。（来源：https://api.github.com/repos/emqx/emqx/releases，访问于 2026-12-07）
- **5.8 功能对比页与源码清单不一致**：对比页把 OpenTelemetry 标为开源版可用、把慢订阅标为仅企业版；v5.8.9 的应用清单正相反（`emqx_opentelemetry` 在企业版清单，`emqx_slow_subs` 在公共清单）。告警、Log Trace、主题监控、客户端监控被标为仅企业版，本次没有逐项在开源版里实测，存疑。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **开源版「3 节点、10 万连接、每秒 10 万条」**：是对比页的定位描述，没有测试条件，也没有查到代码里有对应的硬限制，未核实为强制上限。（来源：https://docs.emqx.com/en/emqx/v5.8/get-started/feature-comparison.html，访问于 2026-12-07）
- **企业版「100 节点、每秒 500 万条、延迟 1～5 毫秒」与 README「亚毫秒延迟」**：都没有测试条件，彼此也不一致，未核实。官方有完整测试条件的只有 1 亿连接博客和 v5.1.6 单节点性能参考两份。（来源：https://docs.emqx.com/en/emqx/latest/get-started/feature-comparison.html，访问于 2026-12-07）
- **1 亿连接博客的日期**：页面显示 2022-05-09，早于 v5.0.0 的 GitHub 发布（2022-06-17）和 5.0 发布博客（2022-07-05），说明测试用的是开发分支；页面日期是否被后续修改过无法确认。（来源：https://www.emqx.com/en/blog/reaching-100m-mqtt-connections-with-emqx-5-0，访问于 2026-12-07）
- **4.3 的 1000 万连接测试细节**：只从集群文档的一句引述得知，没有打开原始性能报告核对节点数与机型，未核实。（来源：https://docs.emqx.com/en/emqx/latest/develop/cluster/introduction.html，访问于 2026-12-07）
- **Durable Sessions 的「成熟版本」**：官方只说 5.7.0 引入，没有哪个版本被标为 GA 或生产就绪；6.0 重写了会话状态存储并要求启用过该功能的集群重建，可以据此认为 6.0 之前的实现仍在大幅变动，但「6.x 才成熟」是推断，不是官方表述。
- **`mcast` 发现方式**：6.3 的建集群文档与配置选项里没有，但 6.3 功能对比页仍列出；它在哪个版本被移除没有查到，未核实。（来源：https://docs.emqx.com/en/emqx/latest/guides/cluster/create-cluster.html，访问于 2026-12-07）
- **`mqtt.retry_interval` 的历史默认值**：6.3 文档为 `infinity`；从哪个版本由固定时长改为 `infinity` 没有核对。
- **可作 Source 的外部系统**：数据集成总览页写 MQTT、Kafka、GCP PubSub 三种，Flow 设计器页多列 RabbitMQ，两页不一致，以实际版本的 Dashboard 为准。（来源：https://docs.emqx.com/en/emqx/latest/develop/data-integration/data-bridges.html，访问于 2026-12-07）
- **「设计」文件的时效**：系统分层、128 位消息 ID、ETS/Mnesia 表清单都出自一份以 3.0 为背景的遗留文件，它还在文档仓库 release-6.3 分支里，但没有发布到文档站；与当前实现是否一致没有对照源码验证，引用这三项时应标明「早期设计」。（来源：https://github.com/emqx/emqx-docs/blob/release-6.3/en_US/develop/design/design.md，访问于 2026-12-07）
- **Docker Hub 上的 6.0.5**：2026-12-04 已有 `6.0.5` 镜像，但 GitHub Releases 和文档 Release Notes 都还没有对应条目，是否正式发布未核实。（来源：https://hub.docker.com/v2/repositories/emqx/emqx-enterprise/tags，访问于 2026-12-07）
- **文档里的 5.x 补丁版本缺口**：release-6.3 分支的 5.x 发行说明只写到 5.8.11、5.9.2、5.10.4，而 GitHub 已有 5.8.12、5.9.4、5.10.5；这几个版本的变更内容本次没有阅读。
- **CDP 浏览器通道未使用**：web-access 的依赖检查脚本在等待 Chrome 远程调试授权时超时，已终止。本次全部通过静态抓取完成（官方文档 Markdown 源、GitHub 原始文件与 API、Docker Hub API、OASIS 规范 HTML），没有需要登录或动态渲染的来源。
