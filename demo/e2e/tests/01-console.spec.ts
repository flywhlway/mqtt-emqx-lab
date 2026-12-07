// 总览、设备模拟器、规则引擎与数据管道、架构拓扑：界面上的数字都要来自真实链路
import { expect, test } from '@playwright/test'
import { api, noHorizontalOverflow, open, shot } from './helpers'

const VEH = 'LSVLAB00000000001'

test('总览大屏：实时通道、车队态势、管道健康条都有真实数据', async ({ page }) => {
  const errors = await open(page, '/')
  await expect(page.locator('.topbar')).toContainText('实时')
  // 顶栏的上行速率来自云端订阅者实际收到的消息，默认 10 台设备在上报，应大于 0
  await expect.poll(async () => parseFloat((await page.locator('.vitals').innerText()).match(/上行\s*([\d.]+)/)?.[1] ?? '0'), { timeout: 20_000 }).toBeGreaterThan(1)
  const map = page.getByRole('img', { name: '车队态势示意图' }).or(page.locator('[aria-label="车队态势示意图"]'))
  await expect(map.first()).toBeVisible()
  await expect(page.getByText('沪AD00001').first()).toBeVisible()
  await expect(page.getByText('RUNNING').first()).toBeVisible()
  await page.waitForTimeout(3500) // 等历史曲线（来自 ClickHouse）画出来
  await shot(page, 'app-01-dashboard-dark')
  await noHorizontalOverflow(page)
  expect(errors).toEqual([])
})

test('设备模拟器：掐线触发遗嘱并自动重连，下发指令得到车端应答', async ({ page }) => {
  const errors = await open(page, `/devices?id=${VEH}`)
  await expect(page.getByText(VEH).first()).toBeVisible()
  const before = (await api(page, 'GET', '/sim/devices')).devices.find((d: any) => d.device_id === VEH).counters.connects

  // 故障注入 → 掐线：代理直接掐断 TCP，EMQX 发布遗嘱，车辆退避后重连
  await page.getByRole('tab', { name: '故障注入' }).or(page.getByRole('button', { name: '故障注入' })).first().click()
  const cut = page.getByRole('button', { name: /掐线/ }).first()
  await cut.click()
  const confirm = page.getByRole('button', { name: /确认.*掐线/ })
  if (await confirm.count()) await confirm.first().click()
  await expect.poll(async () => (await api(page, 'GET', '/events/recent?type=status&limit=30'))
    .some((e: any) => e.device_id === VEH && e.online === false && e.reason === 'lost'), { timeout: 15_000 }).toBeTruthy()
  await expect.poll(async () => {
    const d = (await api(page, 'GET', '/sim/devices')).devices.find((x: any) => x.device_id === VEH)
    return d.state === 'online' && d.counters.connects > before && d.session_present
  }, { timeout: 30_000 }).toBeTruthy()
  await shot(page, 'app-02-devices-after-cut')

  // 指令：寻车。云端以请求/响应模式下发，界面显示车端的回复
  await page.getByRole('tab', { name: '指令与 OTA' }).or(page.getByRole('button', { name: '指令与 OTA' })).first().click()
  await page.getByRole('button', { name: '寻车', exact: true }).click()
  await expect(page.getByText('已闪灯鸣笛').first()).toBeVisible({ timeout: 15_000 })
  await shot(page, 'app-03-devices-command')
  await noHorizontalOverflow(page)
  expect(errors).toEqual([])
})

test('设备模拟器：进隧道后缓存、退避重连并补传，云端按序号无缺口', async ({ page }) => {
  const dev = (await api(page, 'POST', '/sim/devices', { kind: 'veh', count: 1, interval_s: 0.5, qos: 1 })).created[0].device_id
  try {
    await open(page, `/devices?id=${dev}`)
    await expect.poll(async () => (await api(page, 'GET', '/sim/devices')).devices.find((d: any) => d.device_id === dev).state).toBe('online')
    await page.waitForTimeout(2500)
    await api(page, 'POST', `/sim/devices/${dev}/faults`, { fault: 'tunnel', duration_s: 12 })
    const row = page.locator('tr, .card, button', { hasText: dev }).first()
    await expect(row).toContainText(/隧道/, { timeout: 8_000 })
    await expect.poll(async () => (await api(page, 'GET', '/sim/devices')).devices.find((d: any) => d.device_id === dev).buffer_len, { timeout: 15_000 }).toBeGreaterThan(0)
    await shot(page, 'app-04-devices-tunnel-buffering')
    await expect.poll(async () => {
      const d = (await api(page, 'GET', '/sim/devices')).devices.find((x: any) => x.device_id === dev)
      return d.state === 'online' && d.buffer_len === 0 && d.counters.replayed > 0
    }, { timeout: 60_000 }).toBeTruthy()
    // 云端按序号统计：补传完成后不应有缺口
    await expect.poll(async () => (await api(page, 'GET', '/cloud/shadows')).find((s: any) => s.device_id === dev)?.recv?.missing, { timeout: 15_000 }).toBe(0)
    await shot(page, 'app-05-devices-tunnel-recovered')
  } finally {
    await api(page, 'DELETE', `/sim/devices/${dev}`)
  }
})

test('规则引擎：列出内置规则，试跑 SQL 得到真实输出', async ({ page }) => {
  const errors = await open(page, '/pipeline?tab=rules')
  await expect(page.getByText('iov_telemetry_to_kafka').first()).toBeVisible()
  await expect(page.getByText('iov_alert_battery_overheat').first()).toBeVisible()
  const rules = await api(page, 'GET', '/emqx/rules')
  expect(rules.filter((r: any) => r.builtin).length).toBe(8)
  expect(rules.find((r: any) => r.id === 'iov_telemetry_to_kafka').metrics.matched).toBeGreaterThan(0)
  const out = await api(page, 'POST', '/emqx/rule-test', {
    sql: 'SELECT payload.speed as speed, clientid FROM "iov/v1/+/veh/+/up/telemetry" WHERE payload.speed > 100',
    payload: '{"speed": 130}',
  })
  expect(out.matched).toBe(true)
  const row = Array.isArray(out.output) ? out.output[0] : out.output
  expect(row.speed).toBe(130)
  await shot(page, 'app-06-pipeline-rules')
  await noHorizontalOverflow(page)
  expect(errors).toEqual([])
})

test('数据管道：总览展示各段真实计数，链路追踪能走到 ClickHouse', async ({ page }) => {
  const errors = await open(page, '/pipeline')
  await expect(page.getByText('iov.telemetry.raw').first()).toBeVisible()
  await expect(page.getByText('RUNNING').first()).toBeVisible()
  await page.waitForTimeout(3500)
  await shot(page, 'app-07-pipeline-overview')

  await open(page, '/pipeline?tab=trace')
  await page.getByRole('button', { name: '追踪最新一条' }).click()
  await expect(page.getByText('车端采集').first()).toBeVisible()
  // 刚发布的消息要等约 1 秒才落库，点「重新查询」直到出现落库这一跳
  await expect(async () => {
    if (!(await page.getByText('ClickHouse 落库').count())) await page.getByRole('button', { name: '重新查询' }).click()
    await expect(page.getByText('ClickHouse 落库').first()).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  await expect(page.getByText(/规则引擎写入 Kafka/).first()).toBeVisible()
  await shot(page, 'app-08-pipeline-trace')

  await open(page, '/pipeline?tab=quality')
  await expect(page.getByText(VEH).first()).toBeVisible()
  await shot(page, 'app-09-pipeline-quality')
  await noHorizontalOverflow(page)
  expect(errors).toEqual([])
})

test('架构拓扑：节点详情与分步讲解', async ({ page }) => {
  const errors = await open(page, '/topology')
  const graph = page.locator('[aria-label="系统架构拓扑图"]').first()
  await expect(graph).toBeVisible()
  await page.waitForTimeout(2500)
  await shot(page, 'app-10-topology')
  await page.getByRole('button', { name: /一条遥测的上行之旅/ }).or(page.getByRole('tab', { name: /一条遥测的上行之旅/ })).first().click()
  await expect(page.getByText(/第 1 步|1\s*\/\s*\d/).first()).toBeVisible()
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByRole('button', { name: '下一步' }).click()
  await shot(page, 'app-11-topology-tour')
  await noHorizontalOverflow(page)
  expect(errors).toEqual([])
})
