// 十个分步实验：在界面上点「全部顺序执行」，每一步都由真实抓到的报文或接口返回自动校验
import { expect, test } from '@playwright/test'
import { api, noHorizontalOverflow, open, shot } from './helpers'

const LABS: Array<{ id: string; name: string; timeout: number }> = [
  { id: 'lifecycle', name: '连接生命周期与心跳', timeout: 60_000 },
  { id: 'qos-compare', name: 'QoS 0 / 1 / 2 报文对比', timeout: 45_000 },
  { id: 'qos-dup', name: 'QoS 1 会重复、QoS 2 恰好一次', timeout: 60_000 },
  { id: 'session', name: '持久会话与离线消息', timeout: 60_000 },
  { id: 'retain-will', name: '保留消息与遗嘱消息', timeout: 75_000 },
  { id: 'share', name: '共享订阅的负载均衡', timeout: 45_000 },
  { id: 'mqtt5', name: 'MQTT 5.0 特性', timeout: 60_000 },
  { id: 'security', name: '认证、ACL 与 TLS', timeout: 75_000 },
  { id: 'weaknet', name: '弱网、重连与离线补偿', timeout: 140_000 },
  { id: 'command', name: '下行指令、持久会话与消息过期', timeout: 140_000 },
]

test('实验目录列出全部十个实验', async ({ page }) => {
  const errors = await open(page, '/labs')
  for (const lab of LABS) await expect(page.locator(`a[href*="/labs/${lab.id}"]`).first()).toBeVisible()
  await shot(page, 'app-18-labs-catalog')
  await noHorizontalOverflow(page)
  expect(errors).toEqual([])
})

for (const [i, lab] of LABS.entries()) {
  test(`实验 ${i + 1}：${lab.name}`, async ({ page }) => {
    test.setTimeout(lab.timeout + 40_000)
    const errors = await open(page, `/labs/${lab.id}`)
    const steps = page.locator('article.step')
    await expect(steps.first()).toBeVisible()
    const total = await steps.count()
    expect(total).toBeGreaterThanOrEqual(3)

    // 实验 9、10 作用在一辆在线车辆上：如果页面要求先选车，就选第一辆
    const picker = page.locator('select').filter({ hasText: /LSVLAB|沪AD/ }).first()
    if (await picker.count()) {
      const value = await picker.locator('option', { hasText: /LSVLAB0000000000[1-6]|沪AD0000[1-6]/ }).first().getAttribute('value')
      if (value) await picker.selectOption(value)
    }
    await page.getByRole('button', { name: '全部顺序执行' }).click()
    // 全部步骤要么通过，要么停在失败/出错的那一步
    await expect.poll(async () => (await page.locator('article.step.pass').count()) + (await page.locator('article.step.fail, article.step.error').count()),
      { timeout: lab.timeout, intervals: [1000] }).toBeGreaterThanOrEqual(total)
      .catch(() => { /* 超时后由下面的断言给出更具体的信息 */ })
    const failed = await page.locator('article.step.fail, article.step.error').allInnerTexts()
    expect(failed, `未通过的步骤：\n${failed.join('\n---\n').slice(0, 1500)}`).toEqual([])
    await expect(page.locator('article.step.pass')).toHaveCount(total, { timeout: 5_000 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await shot(page, `lab-${String(i + 1).padStart(2, '0')}-${lab.id}`)
    await shot(page, `lab-${String(i + 1).padStart(2, '0')}-${lab.id}-full`, true)
    await noHorizontalOverflow(page)
    expect(errors).toEqual([])
    await page.getByRole('button', { name: '重置实验' }).click() // 清理本实验创建的客户端、保留消息和代理策略
    await page.waitForTimeout(800)
  })
}

test('实验结束后环境干净：没有残留的代理策略', async ({ page }) => {
  await open(page, '/labs')
  const chaos = await api(page, 'GET', '/chaos')
  expect(Object.keys(chaos.policies)).toEqual([])
})
