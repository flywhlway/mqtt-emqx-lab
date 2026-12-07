# MQTT / EMQX 技术体系 —— 事实清单与来源

> 调研日期：2026-12-07。所有条目均注明来源 URL；无法由一手来源确认的内容集中放在文末「未核实与存疑」。
> 规范章节号的核对方式：直接抓取 OASIS 规范 HTML 全文后按标题与条款编号逐项比对。
> 下文简称：**v5 规范** = MQTT Version 5.0 OASIS Standard；**v3.1.1 规范** = MQTT Version 3.1.1 OASIS Standard。

## A1. MQTT 规范版本与标准化状态

- MQTT 3.1.1 于 2014-10-29 成为 OASIS Standard，规范 HTML 地址为 `http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html`，权威版本是同目录下的 `.doc` 文件。（来源：http://docs.oasis-open.org/mqtt/mqtt/v3.1.1/os/mqtt-v3.1.1-os.html，访问于 2026-12-07）
- MQTT 5.0 于 2019-03-07 成为 OASIS Standard，规范 HTML 地址为 `https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html`，权威版本是同目录下的 `.docx` 文件；封面写明它取代 MQTT 3.1.1。（来源：https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html，访问于 2026-12-07）
- MQTT 3.1.1 经 ISO/IEC JTC 1 投票通过，编号为 ISO/IEC 20922；OASIS 于 2016-07-19 发布公告，并说明该国际标准仍由 OASIS MQTT 技术委员会维护。（来源：https://www.oasis-open.org/?p=3952，访问于 2026-12-07）
- ISO 目录中的完整编号为 ISO/IEC 20922:2016（第 1 版，2016-06）。这一条只来自搜索结果摘要，ISO 官网页面对自动访问返回 403，未能直接打开，详见文末。（来源：https://www.iso.org/standard/69466.html，访问于 2026-12-07）
- ISO/IEC 20922 只覆盖 3.1.1；MQTT 5.0 是否另有 ISO 编号，本次未查到官方依据，见文末。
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

