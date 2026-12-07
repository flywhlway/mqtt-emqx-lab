// MQTT 客户端工作台、主题与订阅：浏览器经 WebSocket 直连 EMQX，报文来自线上真实字节
import { expect, test } from '@playwright/test'
import { api, noHorizontalOverflow, open, shot } from './helpers'

test('MQTT 客户端：连接、订阅、QoS 1 发布，时序图里出现真实的握手报文', async ({ page }) => {
  const errors = await open(page, '/client')
  await page.getByRole('button', { name: '连接', exact: true }).click()
  await expect(page.getByText(/Session Present/).first()).toBeVisible()

  // 订阅 lab/e2e/#，再向 lab/e2e/hello 发一条 QoS 1
  await page.locator('#sub-filter').fill('lab/e2e/#')
  await page.getByRole('button', { name: '订阅', exact: true }).click()
  await expect(page.getByText('lab/e2e/#').first()).toBeVisible()
  await page.locator('#pub-topic').fill('lab/e2e/hello')
  await page.locator('#pub-payload').fill('{"msg":"端到端测试","n":1}')
  const qos1 = page.getByRole('button', { name: /^QoS 1$/ }).or(page.getByRole('radio', { name: /QoS 1/ }))
  if (await qos1.count()) await qos1.last().click()
  await page.getByRole('button', { name: '发布', exact: true }).click()

  // 消息列表里收到自己发的消息；报文区出现 CONNECT / CONNACK / SUBSCRIBE / SUBACK / PUBLISH
  await expect(page.getByText('lab/e2e/hello').first()).toBeVisible()
  const seq = page.locator('svg[aria-label="MQTT 报文时序图"]')
  await expect(seq).toBeVisible()
  for (const t of ['CONNECT', 'CONNACK', 'SUBSCRIBE', 'SUBACK', 'PUBLISH']) await expect(seq).toContainText(t)
  // EMQX 侧确实有这个客户端和这条订阅
  const subs = await api(page, 'GET', '/emqx/subscriptions?limit=500')
  expect(subs.data.some((s: any) => s.topic === 'lab/e2e/#')).toBeTruthy()
  await shot(page, 'app-12-client-connected')

  // 点开一条 PUBLISH 报文，查看逐字段解析与十六进制
  await seq.locator('g.msg', { hasText: 'PUBLISH lab/e2e/hello' }).first().click()
  await expect(page.getByText('报文类型与标志').first()).toBeVisible()
  await expect(page.getByText('剩余长度').first()).toBeVisible()
  await shot(page, 'app-13-client-packet-inspector')

  await page.getByRole('button', { name: '正常断开' }).click()
  await expect(seq).toContainText('DISCONNECT')
  await noHorizontalOverflow(page)
  expect(errors).toEqual([])
})

test('主题与订阅：规范、通配符匹配器、EMQX 的客户端与保留消息', async ({ page }) => {
  const errors = await open(page, '/topics')
  await expect(page.getByText('iov/v1/{tenant}/{kind}/{id}/up/telemetry').first()).toBeVisible()
  await shot(page, 'app-14-topics-spec')

  await open(page, '/topics?tab=match')
  await page.waitForTimeout(1500)
  await shot(page, 'app-15-topics-matcher')

  await open(page, '/topics?tab=clients')
  await expect(page.getByText('svc-backend-live').first()).toBeVisible()
  await expect(page.getByText('LSVLAB00000000001').first()).toBeVisible()
  await shot(page, 'app-16-topics-clients')

  await open(page, '/topics?tab=retained')
  // 每台在线设备都有一条保留的在线状态
  await expect(page.getByText('iov/v1/demo/veh/LSVLAB00000000001/up/status').first()).toBeVisible()
  await shot(page, 'app-17-topics-retained')
  await noHorizontalOverflow(page)
  expect(errors).toEqual([])
})
