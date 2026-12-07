import { expect, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const SHOTS = resolve(here, '../../../reports/screenshots')
mkdirSync(SHOTS, { recursive: true })

/** 截图取证：文件落在 reports/screenshots/ 下 */
export async function shot(page: Page, name: string, fullPage = false) {
  await page.screenshot({ path: resolve(SHOTS, `${name}.png`), fullPage })
}

/** 打开一个路由（hash 路由），并收集页面里的脚本错误 */
export async function open(page: Page, route: string) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(`/#${route}`)
  await expect(page.locator('.topbar')).toBeVisible()
  return errors
}

export async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, '页面不应出现横向滚动').toBeLessThanOrEqual(0)
}

/** 直接调后端接口，用来准备数据或核对结果 */
export async function api<T = any>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  const resp = await page.request.fetch(`/api${path}`, { method, data: body, headers: body ? { 'content-type': 'application/json' } : undefined })
  expect(resp.ok(), `${method} ${path} → ${resp.status()}`).toBeTruthy()
  return resp.json()
}
