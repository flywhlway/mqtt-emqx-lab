// 页面截图小工具：node shot.mjs <路由，如 /devices> <输出.png> [宽=1440] [高=900] [主题=dark|light] [等待毫秒=2500]
// 用系统已安装的 Chrome（channel: 'chrome'），不需要额外下载浏览器。
import { chromium } from '@playwright/test'

const [route = '/', out = 'shot.png', w = '1440', h = '900', theme = 'dark', wait = '2500'] = process.argv.slice(2)
const base = process.env.LAB_URL ?? 'http://127.0.0.1:28131'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2, colorScheme: theme })
await ctx.addInitScript((t) => { try { localStorage.setItem('mqttlab-theme', t) } catch {} }, theme)
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(`${base}/#${route}`)
await page.waitForTimeout(+wait)
await page.screenshot({ path: out, fullPage: process.env.FULL === '1' })
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
console.log(JSON.stringify({ out, route, viewport: `${w}x${h}`, theme, horizontalOverflowPx: overflow, consoleErrors: errors.slice(0, 8) }))
await browser.close()
