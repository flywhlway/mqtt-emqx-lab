// 手册截图：node shot.mjs <输出.png> [宽] [高] [dark|light] [锚点] [fullPage=0|1]
import { chromium } from '@playwright/test'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const [out = 'guide.png', w = '1440', h = '900', theme = 'dark', anchor = '', full = '0'] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2, colorScheme: theme, offline: true })
await ctx.addInitScript((t) => { try { localStorage.setItem('mqttlab-guide-theme', t) } catch {} }, theme)
const page = await ctx.newPage()
const errors = []; const requests = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) requests.push(r.url()) })
await page.goto('file://' + resolve(here, '../../dist/mqtt-emqx-guide.html') + (anchor ? '#' + anchor : ''))
await page.waitForTimeout(700)
await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
if (anchor) await page.evaluate((a) => document.getElementById(a)?.scrollIntoView(), anchor)
await page.waitForTimeout(900)
await page.screenshot({ path: out, fullPage: full === '1' })
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
console.log(JSON.stringify({ out, viewport: `${w}x${h}`, theme, horizontalOverflowPx: overflow, consoleErrors: errors.slice(0, 5), networkRequests: requests.slice(0, 5) }))
await browser.close()
