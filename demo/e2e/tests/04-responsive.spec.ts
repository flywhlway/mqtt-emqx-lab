// 手机端与浅色主题：七个页面在 390×844 下都不出现横向滚动，底部标签栏可用
import { expect, test } from '@playwright/test'
import { noHorizontalOverflow, open, shot } from './helpers'

const ROUTES: Array<[string, string]> = [
  ['/', 'dashboard'], ['/devices', 'devices'], ['/client', 'client'], ['/topics', 'topics'],
  ['/labs', 'labs'], ['/labs/qos-compare', 'lab-runner'], ['/pipeline', 'pipeline'], ['/topology', 'topology'],
]

test.describe('手机端 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  for (const [route, name] of ROUTES) {
    test(`${name} 页`, async ({ page }) => {
      const errors = await open(page, route)
      await page.waitForTimeout(2500)
      await expect(page.locator('nav.tabbar')).toBeVisible()
      await noHorizontalOverflow(page)
      await shot(page, `mobile-${name}`)
      expect(errors).toEqual([])
    })
  }

  test('底部标签栏与「更多」面板可以导航', async ({ page }) => {
    await open(page, '/')
    await page.locator('nav.tabbar').getByText('设备').click()
    await expect(page).toHaveURL(/#\/devices/)
    await page.locator('nav.tabbar').getByText('更多').click()
    await page.getByRole('dialog', { name: '更多页面' }).getByText('架构拓扑').click()
    await expect(page).toHaveURL(/#\/topology/)
  })
})

test.describe('浅色主题 1440×900', () => {
  test.use({ colorScheme: 'light' })
  for (const [route, name] of [['/', 'dashboard'], ['/devices?id=LSVLAB00000000002&tab=faults', 'devices'], ['/pipeline?tab=overview', 'pipeline'], ['/topology', 'topology'], ['/labs', 'labs']] as const) {
    test(`${name} 页`, async ({ page }) => {
      await page.addInitScript(() => { try { localStorage.setItem('mqttlab-theme', 'light') } catch { /* 忽略 */ } })
      const errors = await open(page, route)
      await page.waitForTimeout(3000)
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light')
      await noHorizontalOverflow(page)
      await shot(page, `light-${name}`)
      expect(errors).toEqual([])
    })
  }
})
