# MQTT / EMQX 技术体系与车联网实验平台

一份讲清 MQTT 协议、EMQX 内核与车联网数据管道的技术文档，加一套能在本机一键启动的真实实验平台。文档里的每个结论都能在平台上动手验证。

| 交付物 | 位置 | 说明 |
|---|---|---|
| 技术文档 | [docs/mqtt-emqx-guide.md](docs/mqtt-emqx-guide.md) | 约 1.7 万字，Markdown 是唯一事实来源 |
| 离线交互式手册 | [dist/mqtt-emqx-guide.html](dist/mqtt-emqx-guide.html) | 单文件，不加载任何外部资源，双击即可打开 |
| 演示工程 | [demo/](demo/) | Vue 3 前端 + FastAPI 后端 + EMQX / Kafka / Flink / ClickHouse |
| 调研与验证 | [reports/](reports/) | 调研事实清单与来源、测试报告、截图证据 |

## 快速开始

环境要求：Apple Silicon Mac（或任意 linux/arm64、linux/amd64 主机）、OrbStack 或 Docker Desktop。整套服务实测占用约 2.3 GB 内存（各容器的上限合计约 7.5 GB），镜像约 3 GB 磁盘。

```bash
cd demo
bash scripts/up.sh        # 生成证书与引导文件 → 构建 → 启动 → 等待就绪
```

首次启动要拉取镜像并构建，需要几分钟。完成后打开：

| 入口 | 地址 | 账号 |
|---|---|---|
| 实验平台 | http://localhost:28130 | 无需登录 |
| 后端接口文档 | http://localhost:28120/docs | — |
| EMQX Dashboard | http://localhost:28104 | `admin` / `lab-admin-2026` |
| Flink Web UI | http://localhost:28150 | — |
| MQTT（TCP / TLS / WebSocket） | `localhost:28100` / `28101` / `ws://localhost:28102/mqtt` | `lab` / `lab-2026`（超级用户）；`guest` / `guest-2026`（只允许 `lab/guest/#`） |
| 故障注入代理（TCP / WebSocket） | `localhost:28110` / `ws://localhost:28111/mqtt?link=<键>` | 同上 |

```bash
bash scripts/status.sh    # 各服务状态与链路上的关键计数
bash scripts/down.sh      # 停止并移除容器，数据卷保留
bash scripts/down.sh --purge   # 连数据卷一起删除，需要手动输入确认
```

所有账号密码都是本地教学用的演示值，集中在 `demo/.env`，不要用于任何真实环境。

## 平台里有什么

```mermaid
flowchart LR
  SIM["设备模拟器<br/>车辆 / 充电桩 / 传感器<br/>真实 MQTT 5.0 客户端"] --> CHAOS["故障注入代理<br/>掐线 / 黑洞 / 时延"]
  WEB["浏览器里的 MQTT 客户端<br/>逐字节抓包"] --> CHAOS
  WEB --> EMQX
  CHAOS --> EMQX["EMQX 6.3.3<br/>认证 · ACL · 规则引擎"]
  EMQX -- "规则引擎 → Kafka 动作" --> K[("Kafka 4.3")]
  K --> F["Flink 2.2<br/>10 秒窗口 · 告警"] --> K
  K --> CH[("ClickHouse 26.8")]
  EMQX <--> SVC["后端 FastAPI<br/>云端业务 · 指令 · 管道观测"]
  CH --> SVC --> UI["前端 Vue 3"]
```

| 页面 | 能做什么 |
|---|---|
| 总览大屏 | 车队态势、上行速率、告警流、连接事件、管道健康 |
| 设备模拟器 | 增删设备、调整上报参数；注入数据类与网络类故障；下发指令与 OTA；对照「设备已发」与「云端实收」 |
| MQTT 客户端 | 浏览器直连 EMQX：连接、订阅、发布；把 WebSocket 上真实收发的字节逐字段解析并画成时序图 |
| 主题与订阅 | 主题规范、通配符匹配器、EMQX 的路由表、客户端、订阅和保留消息 |
| 分步实验 | 十个实验，每一步执行真实操作并用抓到的报文或接口返回自动校验 |
| 规则引擎与数据管道 | 规则与动作的指标、SQL 试跑、Kafka 位点与积压、Flink 作业、ClickHouse 落库、逐跳链路追踪、数据质量对账 |
| 架构拓扑 | 可交互的全链路拓扑，边上的流速来自真实速率；带分步讲解 |

平台里没有静态假数据。模拟器里的每台设备都是一个真实的 MQTT 客户端；网络故障由代理在 TCP 层制造，看到的重连、重传和遗嘱都是客户端与 EMQX 的真实行为。

## 十个实验

| # | 实验 | 验证什么 |
|---|---|---|
| 1 | 连接生命周期与心跳 | CONNECT / CONNACK、PINGREQ、正常断开的原因 |
| 2 | QoS 0 / 1 / 2 报文对比 | 三种握手的报文数与字节数 |
| 3 | QoS 1 会重复、QoS 2 恰好一次 | 丢弃 PUBACK 后重连重发，观察 DUP 与重复 |
| 4 | 持久会话与离线消息 | Session Present、离线排队、与 Clean Start 的对照 |
| 5 | 保留消息与遗嘱消息 | 订阅即得；异常掉线触发遗嘱，正常下线不触发 |
| 6 | 共享订阅的负载均衡 | 一条消息只给组内一个消费者 |
| 7 | MQTT 5.0 特性 | 消息过期、请求/响应、用户属性 |
| 8 | 认证、ACL 与 TLS | 原因码 0x86 / 0x87、安全审计事件、四种握手结果 |
| 9 | 弱网、重连与离线补偿 | 车端缓存、退避重连、补传、迟到数据 |
| 10 | 下行指令与消息过期 | 请求/响应、持久会话代存、过期丢弃与车端有效期校验 |

## 目录结构

```text
docs/mqtt-emqx-guide.md        技术文档（唯一事实来源）
dist/mqtt-emqx-guide.html      由文档构建出的离线手册
tools/guide/                   手册构建工具（markdown-it + highlight.js + mermaid 预渲染）
demo/
  docker-compose.yml  .env     服务编排；镜像版本、端口、演示凭据都锁定在 .env
  emqx/                        EMQX 节点配置与文件 ACL
  flink/                       Flink 镜像（加 Kafka 连接器）与 SQL 作业
  clickhouse/init/             Kafka 引擎表、物化视图、明细表
  backend/                     FastAPI：模拟器、故障注入代理、EMQX 装配、管道观测、链路追踪
  frontend/                    Vue 3 + Vite + TypeScript
  e2e/                         Playwright 端到端测试与截图工具
  scripts/                     up / down / status / gen-runtime
reports/
  research/                    调研事实清单（每条带来源链接与访问日期）
  research-sources.md          调研来源索引与纠正的常见说法
  test-report.md               验证报告
  logs/                        测试的原始输出
  screenshots/                 截图证据（66 张）
```

## 版本锁定

| 组件 | 版本 | 锁定位置 |
|---|---|---|
| EMQX | 6.3.3（`emqx/emqx:6.3.3`） | `demo/.env` |
| Apache Kafka | 4.3.2（KRaft 单节点） | `demo/.env` |
| Apache Flink | 2.2.1 + Kafka SQL 连接器 5.1.0-2.2 | `demo/.env`、`demo/flink/Dockerfile` |
| ClickHouse | 26.8.36.3 | `demo/.env` |
| Python 依赖 | Python 3.13、FastAPI 0.165、aiomqtt 2.5、aiokafka 0.15 | `demo/backend/uv.lock` |
| 前端依赖 | Vue 3.5、Vite 8、TypeScript 6.0、Pinia 4、vue-router 5、mqtt.js 5.17、ECharts 6 | `demo/frontend/pnpm-lock.yaml` |

全部镜像都提供 linux/arm64。前端的 TypeScript 用的是 6.0 而不是最新的 7.0：`vue-tsc` 3.4 还不支持 7.0 的原生编译器。

关于许可证：EMQX 自 5.9 起采用 BSL 1.1，单节点自带社区许可，可用于本平台这样的教学与内部用途；集群部署、对外托管或嵌入产品需要另外的授权。详见文档 3.1 节。

## 开发与测试

```bash
# 后端：单元测试 + 链路与异常场景的集成测试（需要平台在运行）
cd demo/backend && uv sync && uv run pytest

# 前端：类型检查与本地开发（接口代理到 http://localhost:28120）
cd demo/frontend && pnpm install && pnpm exec vue-tsc --noEmit && pnpm dev

# 端到端测试（Playwright，使用系统已安装的 Chrome）
cd demo/e2e && pnpm install && pnpm test

# 修改文档后重新构建离线手册
cd tools/guide && pnpm install && node build.mjs
```

`demo/frontend`、`demo/e2e`、`tools/guide` 各自带 `pnpm-workspace.yaml`，是彼此独立的 pnpm 工作区，不会并入上级目录的工作区。

## 常见问题

**启动时报 `all predefined address pools have been fully subnetted`。** 本机的 Docker 网络太多，默认地址池分完了。本项目的网络使用固定网段 `10.88.28.0/24`；如果它和你已有的网络冲突，改 `demo/.env` 里的 `LAB_SUBNET`。

**端口被占用。** 所有宿主机端口都在 `demo/.env` 里（28100～28160），改完重新执行 `up.sh`。

**修改了 `emqx/emqx.conf` 或 ACL 文件不生效。** 这两个文件在 EMQX 启动时读取，执行 `docker compose restart emqx`。规则、连接器、动作由后端启动时通过 REST API 幂等装配，改 `backend/app/provision.py` 后重建后端即可。

**想从头再来。** `bash scripts/down.sh --purge` 会删除数据卷；证书在 `demo/.data/emqx/certs/`，删掉后 `up.sh` 会重新生成。

**TLS 实验里自签证书被拒绝。** Python 3.13 起默认开启严格的 X.509 校验，证书必须带 SKI / AKI、basicConstraints 等扩展。`scripts/gen-runtime.sh` 已经按这个要求生成。
