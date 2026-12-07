// 离线手册的验收脚本：在断网的浏览器里打开成品，逐项检查并截图取证。
// 用法：cd tools/guide && node verify.mjs      结果写到 reports/guide-verify.json，截图写到 reports/screenshots/guide-*.png
import { chromium } from '@playwright/test'
import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const FILE = resolve(root, 'dist/mqtt-emqx-guide.html')
const SHOTS = resolve(root, 'reports/screenshots')
mkdirSync(SHOTS, { recursive: true })
const shot = (name) => resolve(SHOTS, `guide-${name}.png`)

const checks = []
const check = (name, pass, detail) => {
  checks.push({ name, pass: !!pass, detail })
  console.log(`${pass ? '通过' : '失败'}  ${name}  ${detail ?? ''}`)
}

const browser = await chromium.launch({ channel: 'chrome' })
async function open(viewport, theme) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: theme, offline: true })
  await ctx.addInitScript((t) => { try { localStorage.setItem('mqttlab-guide-theme', t) } catch {} }, theme)
  const page = await ctx.newPage()
  page.errors = []
  page.requests = []
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()) })
  page.on('pageerror', (e) => page.errors.push(String(e)))
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) page.requests.push(r.url()) })
  await page.goto('file://' + FILE)
  await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' })
  await page.waitForTimeout(500)
  return page
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

// ---------- 桌面端，深色 ----------
const d = await open({ width: 1440, height: 900 }, 'dark')
check('单文件体积', true, `${Math.round(statSync(FILE).size / 1024)} KB`)
check('离线打开时没有任何网络请求', d.requests.length === 0, d.requests.slice(0, 3).join(' '))
check('页面中没有外链的脚本、样式、图片、字体',
  (await d.evaluate(() => document.querySelectorAll('script[src], link[rel=stylesheet], img[src^="http"], iframe').length)) === 0)
const counts = await d.evaluate(() => ({
  chapters: document.querySelectorAll('.doc h2').length, sections: document.querySelectorAll('.doc h3').length,
  diagrams: document.querySelectorAll('.diagram svg').length, widgets: document.querySelectorAll('.widget .w-body').length,
  code: document.querySelectorAll('.codeblock').length, tables: document.querySelectorAll('.doc table').length,
  toc: document.querySelectorAll('.toc a').length, cites: document.querySelectorAll('a.cite').length,
  brokenAnchors: [...document.querySelectorAll('a[href^="#"]')].filter((a) => a.getAttribute('href').length > 1 && !document.getElementById(a.getAttribute('href').slice(1))).length,
}))
check('章节、图、交互组件全部渲染', counts.chapters >= 10 && counts.diagrams === 26 && counts.widgets === 6, JSON.stringify(counts))
check('页内锚点全部有效（目录、引用标记）', counts.brokenAnchors === 0, `目录项 ${counts.toc}，引用标记 ${counts.cites}`)
await d.screenshot({ path: shot('01-home-dark') })

// 目录高亮与阅读进度
await d.evaluate(() => document.getElementById('s-2-5').scrollIntoView())
await d.waitForTimeout(300)
const nav = await d.evaluate(() => ({ active: document.querySelector('.toc a.active')?.dataset.toc, pct: document.getElementById('read-pct').textContent,
  bar: parseFloat(document.getElementById('progress').style.width) }))
check('滚动时目录高亮当前小节、进度条前进', nav.active === 's-2-5' && nav.bar > 5, JSON.stringify(nav))
await d.screenshot({ path: shot('02-toc-progress-dark') })

// 全文搜索
await d.keyboard.press('/')
await d.keyboard.type('遗嘱')
await d.waitForTimeout(200)
const hits = await d.locator('.sr-item').count()
await d.screenshot({ path: shot('03-search') })
await d.keyboard.press('Enter')
await d.waitForTimeout(300)
const afterSearch = await d.evaluate(() => ({ hash: location.hash, marks: document.querySelectorAll('mark.hit').length }))
check('全文搜索：按 / 聚焦，回车跳转并高亮命中词', hits > 0 && afterSearch.marks > 0, `命中 ${hits} 个小节，跳到 ${afterSearch.hash}，高亮 ${afterSearch.marks} 处`)

// 代码复制
await d.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
const copyBtn = d.locator('.codeblock .copy').first()
await copyBtn.scrollIntoViewIfNeeded()
await copyBtn.click()
await d.waitForTimeout(150)
check('代码块复制按钮', (await copyBtn.textContent()) === '已复制')

// 交互组件 1：报文构造器
const pk = d.locator('#w-packet-builder')
await pk.scrollIntoViewIfNeeded()
const bytes1 = await pk.locator('.pk-b').count()
await pk.getByRole('button', { name: '2', exact: true }).click()
await pk.locator('input[type=text]').first().fill('a/b')
const bytes2 = await pk.locator('.pk-b').count()
const first = await pk.locator('.pk-b').first().textContent()
check('报文构造器：改主题和 QoS 后字节实时变化', bytes2 < bytes1 && first === '34', `字节数 ${bytes1} → ${bytes2}，首字节 0x${first}（PUBLISH QoS 2）`)
await pk.screenshot({ path: shot('04-widget-packet-builder') })

// 交互组件 2：QoS 动画（QoS 1 丢第一个确认 → 重复；QoS 2 同样位置 → 不重复）
const qs = d.locator('#w-qos-sim')
await qs.scrollIntoViewIfNeeded()
async function runQos(qos) {
  await qs.getByRole('button', { name: `QoS ${qos}`, exact: true }).click()
  await qs.getByRole('button', { name: '丢第一个确认' }).click()
  for (let i = 0; i < 14; i++) {
    const b = qs.getByRole('button', { name: '下一步' })
    if (await b.isDisabled()) break
    await b.click()
  }
  return (await qs.locator('.w-kpi').nth(2).locator('.v').textContent()).trim()
}
const q1 = await runQos(1)
await qs.screenshot({ path: shot('05-widget-qos1-duplicate') })
const q2 = await runQos(2)
await qs.screenshot({ path: shot('06-widget-qos2-exactly-once') })
check('QoS 动画：丢确认时 QoS 1 重复、QoS 2 不重复', q1.startsWith('2') && q2.startsWith('1'), `QoS 1 → ${q1}；QoS 2 → ${q2}`)

// 交互组件 3：主题匹配器
const tm = d.locator('#w-topic-matcher')
await tm.scrollIntoViewIfNeeded()
await tm.getByRole('button', { name: '只有 #' }).click()
const sysMatched = await tm.locator('.tm-item', { hasText: '$SYS' }).locator('.badge').textContent()
await tm.getByRole('button', { name: '错误写法' }).click()
const errText = await tm.locator('.w-note').first().textContent()
await tm.getByRole('button', { name: '所有车的遥测' }).click()
check('主题匹配器：# 不匹配 $SYS，非法过滤器给出原因', sysMatched === '不匹配' && errText.includes('不合法'), errText)
await tm.screenshot({ path: shot('07-widget-topic-matcher') })

// 交互组件 4：架构探索器
const ax = d.locator('#w-arch-explorer')
await ax.scrollIntoViewIfNeeded()
await ax.getByRole('button', { name: '跟着一条遥测走' }).click()
for (let i = 0; i < 6; i++) await ax.getByRole('button', { name: '下一步' }).click()
const stepText = await ax.locator('.qs-log').textContent()
await ax.screenshot({ path: shot('08-widget-arch-explorer') })
await ax.locator('.ax-node', { hasText: 'EMQX' }).first().click()
check('架构探索器：分步讲解与节点详情', stepText.startsWith('⑦') && (await ax.locator('.ax-panel h4').textContent()).includes('EMQX'), stepText.slice(0, 30))

// 交互组件 5、6：重连风暴与容量估算
const bk = d.locator('#w-backoff-sim')
await bk.scrollIntoViewIfNeeded()
await bk.getByRole('button', { name: '指数退避', exact: true }).click()
const expo = await bk.locator('.w-kpi').first().locator('.v').textContent()
await bk.getByRole('button', { name: '退避 + 抖动' }).click()
const jit = await bk.locator('.w-kpi').first().locator('.v').textContent()
check('重连风暴模拟：切换策略后重新计算', expo !== jit, `指数退避 ${expo.trim()}；加抖动 ${jit.trim()}`)
await bk.screenshot({ path: shot('09-widget-backoff') })
const cp = d.locator('#w-capacity-calc')
await cp.scrollIntoViewIfNeeded()
const rate = await cp.locator('.w-kpi').nth(1).locator('.v').textContent()
check('容量估算器：默认模型 100 万辆、60% 在线、10 秒一条 → 6 万条/秒', rate.replace(/\D/g, '') === '60000', rate.trim())
await cp.screenshot({ path: shot('10-widget-capacity') })

// 主题切换
await d.locator('#theme-toggle').click()
check('深浅主题切换', (await d.evaluate(() => document.documentElement.dataset.theme)) === 'light')
await d.evaluate(() => document.getElementById('s-3-3').scrollIntoView())
await d.waitForTimeout(300)
await d.screenshot({ path: shot('11-diagram-light') })
check('桌面端无横向滚动、无脚本报错', (await overflow(d)) === 0 && d.errors.length === 0, d.errors.slice(0, 2).join(' | '))

// ---------- 手机端 ----------
const m = await open({ width: 390, height: 844 }, 'dark')
await m.screenshot({ path: shot('12-mobile-home') })
await m.locator('#toc-toggle').click()
await m.waitForTimeout(350)
await m.screenshot({ path: shot('13-mobile-toc') })
await m.locator('.toc a[data-toc="s-2"]').click()
await m.waitForTimeout(350)
const drawerClosed = await m.evaluate(() => !document.getElementById('sidebar').classList.contains('open'))
await m.evaluate(() => document.getElementById('w-qos-sim').scrollIntoView())
await m.waitForTimeout(300)
await m.screenshot({ path: shot('14-mobile-widget') })
await m.evaluate(() => document.getElementById('s-4-1').scrollIntoView())
await m.waitForTimeout(300)
await m.screenshot({ path: shot('15-mobile-table') })
const mo = await overflow(m)
check('手机端（390×844）：目录抽屉可用，页面无横向滚动', drawerClosed && mo === 0 && m.errors.length === 0, `横向溢出 ${mo}px`)
// 每个宽表格、图都应在自己的容器内滚动
const wide = await m.evaluate(() => [...document.querySelectorAll('.table-wrap, .diagram-scroll, .codeblock pre, .qs-stage, .ax-stage')]
  .filter((el) => el.scrollWidth > el.clientWidth + 1).length)
check('宽表格、图、代码在各自容器内横向滚动', wide > 0, `${wide} 个容器可横向滚动，页面本身不动`)

await browser.close()
const failed = checks.filter((c) => !c.pass)
writeFileSync(resolve(root, 'reports/guide-verify.json'), JSON.stringify({ file: 'dist/mqtt-emqx-guide.html', checkedAt: new Date().toISOString(), counts, checks }, null, 2))
console.log(`\n${checks.length - failed.length}/${checks.length} 项通过`)
process.exit(failed.length ? 1 : 0)
