// 把 docs/mqtt-emqx-guide.md（唯一事实来源）构建成单文件离线手册 dist/mqtt-emqx-guide.html。
// - Markdown → HTML：markdown-it；代码高亮在构建期用 highlight.js 完成
// - mermaid 图：构建期用系统 Chrome 渲染成 SVG，深浅主题各一份，全部内嵌
// - 样式、脚本、字体全部内联，成品不依赖任何外部网络资源
// 用法：cd tools/guide && node build.mjs
import { chromium } from '@playwright/test'
import hljs from 'highlight.js/lib/common'
import erlang from 'highlight.js/lib/languages/erlang'
import MarkdownIt from 'markdown-it'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const SRC = resolve(root, 'docs/mqtt-emqx-guide.md')
const OUT = resolve(root, 'dist/mqtt-emqx-guide.html')
const read = (p) => readFileSync(resolve(here, p), 'utf8')

hljs.registerLanguage('erlang', erlang)
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ---------- 1. 读取与预处理 ----------
let md = readFileSync(SRC, 'utf8')
const title = md.match(/^# (.+)$/m)[1]
md = md.replace(/^# .+\n/, '')
// 文首的引用块是版本基线说明，单独取出放进页头
const metaMatch = md.match(/^\s*((?:> .*\n)+)/)
const metaLines = metaMatch ? metaMatch[1].split('\n').filter(Boolean).map((l) => l.replace(/^> /, '')) : []
if (metaMatch) md = md.replace(metaMatch[0], '')
md = md.replace(/<!-- widget:([\w-]+) -->/g, '\n<div class="widget" id="w-$1" data-widget="$1"></div>\n')

// ---------- 2. Markdown 渲染 ----------
const diagrams = []
const mdi = new MarkdownIt({ html: true, linkify: true, typographer: false })
const LANG_LABEL = { sql: 'SQL', json: 'JSON', erlang: 'Erlang', text: '文本', bash: 'Shell', yaml: 'YAML', hocon: 'HOCON' }
mdi.renderer.rules.fence = (tokens, idx) => {
  const t = tokens[idx]
  const lang = (t.info || '').trim().split(/\s+/)[0] || 'text'
  if (lang === 'mermaid') {
    diagrams.push(t.content)
    return `<figure class="diagram" data-diagram="${diagrams.length - 1}"></figure>\n`
  }
  const code = t.content.replace(/\n$/, '')
  const html = lang !== 'text' && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : esc(code)
  return `<div class="codeblock" data-lang="${esc(lang)}"><div class="code-head"><span>${LANG_LABEL[lang] ?? lang}</span>`
    + `<button class="copy" type="button" aria-label="复制代码">复制</button></div><pre><code>${html}</code></pre></div>\n`
}
// 标题编号 → 稳定的锚点 id
const toc = []
let h2 = null
let anon = 0
mdi.renderer.rules.heading_open = (tokens, idx) => {
  const t = tokens[idx]
  const text = tokens[idx + 1].children.filter((c) => c.type === 'text' || c.type === 'code_inline').map((c) => c.content).join('')
  if (t.tag !== 'h2' && t.tag !== 'h3') return `<${t.tag}>`
  const num = text.match(/^(\d+(?:\.\d+)?)[.\s]/)
  const app = text.match(/^附录 ([A-Z])/)
  const id = num ? 's-' + num[1].replace('.', '-') : app ? 'app-' + app[1].toLowerCase() : 'h-' + ++anon
  const item = { id, text, level: t.tag === 'h2' ? 2 : 3, children: [] }
  if (t.tag === 'h2') {
    h2 = item
    toc.push(item)
  } else if (h2) h2.children.push(item)
  return `<${t.tag} id="${id}"><a class="anchor" href="#${id}" aria-label="本节链接">#</a>`
}
mdi.renderer.rules.table_open = () => '<div class="table-wrap"><table>'
mdi.renderer.rules.table_close = () => '</table></div>'
const defaultLink = mdi.renderer.rules.link_open ?? ((tokens, idx, o, e, self) => self.renderToken(tokens, idx, o))
mdi.renderer.rules.link_open = (tokens, idx, o, e, self) => {
  const href = tokens[idx].attrGet('href') ?? ''
  if (/^https?:/.test(href)) {
    tokens[idx].attrSet('target', '_blank')
    tokens[idx].attrSet('rel', 'noopener noreferrer')
  }
  return defaultLink(tokens, idx, o, e, self)
}

let body = mdi.render(md)
// 引用标记：正文里的 `[S5]` 变成指向参考来源的链接；参考来源条目加锚点
body = body.replace(/<code>\[S(\d+)\]<\/code>/g, '<a class="cite" href="#ref-S$1" title="查看来源 S$1">S$1</a>')
body = body.replace(/<li>\s*<strong>\[S(\d+)\]<\/strong>/g, '<li id="ref-S$1"><strong class="ref-tag">S$1</strong>')
// 检查清单：变成可勾选、可本地记忆的复选框
let chk = 0
body = body.replace(/<li>\[ \] /g, () => `<li class="task"><input type="checkbox" id="chk-${++chk}" data-chk="${chk}"><label for="chk-${chk}">`)
body = body.replace(/(<li class="task">[\s\S]*?)<\/li>/g, '$1</label></li>')
// 「动手」提示块加标识
body = body.replace(/<blockquote>\s*<p><strong>动手<\/strong>/g, '<blockquote class="handson"><p><strong>动手</strong>')
// 文内对 demo / reports 路径的引用保持为代码样式即可

// 把正文按 h2 切成 section，便于搜索与滚动定位
const parts = body.split(/(?=<h2 id=")/)
body = parts.map((p) => (p.startsWith('<h2') ? `<section class="chapter">${p}</section>` : p)).join('\n')

// ---------- 3. 搜索索引 ----------
const stripTags = (h) => h.replace(/<figure[\s\S]*?<\/figure>/g, ' ').replace(/<div class="widget"[\s\S]*?<\/div>/g, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
const searchIndex = []
for (const chunk of body.split(/(?=<h[23] id=")/)) {
  const m = chunk.match(/^<h([23]) id="([^"]+)">(?:<a class="anchor"[^>]*>#<\/a>)?([\s\S]*?)<\/h[23]>/)
  if (!m) continue
  searchIndex.push({ id: m[2], t: stripTags(m[3]), c: stripTags(chunk.slice(m[0].length)) })
}

// ---------- 4. mermaid 图渲染（深浅各一份）----------
const THEMES = {
  light: { background: '#ffffff', primaryColor: '#f4f6f9', primaryTextColor: '#17212c', primaryBorderColor: '#b9c3cf',
    lineColor: '#6d7c90', secondaryColor: '#e6f4f2', tertiaryColor: '#ffffff', noteBkgColor: '#fff6e0', noteTextColor: '#17212c',
    noteBorderColor: '#e3c577', actorBkg: '#f4f6f9', actorBorder: '#b9c3cf', actorTextColor: '#17212c', signalColor: '#45556a',
    signalTextColor: '#17212c', labelBoxBkgColor: '#f4f6f9', labelBoxBorderColor: '#b9c3cf', labelTextColor: '#17212c',
    loopTextColor: '#45556a', activationBkgColor: '#e9edf2', sequenceNumberColor: '#ffffff', clusterBkg: '#fafbfc',
    clusterBorder: '#d8dee6', edgeLabelBackground: '#ffffff', titleColor: '#17212c', mainBkg: '#f4f6f9', nodeBorder: '#b9c3cf',
    textColor: '#17212c', transitionColor: '#6d7c90', stateBkg: '#f4f6f9', stateLabelColor: '#17212c', altBackground: '#fafbfc' },
  dark: { background: '#111821', primaryColor: '#17202b', primaryTextColor: '#e6edf3', primaryBorderColor: '#35465a',
    lineColor: '#74859a', secondaryColor: '#12302d', tertiaryColor: '#111821', noteBkgColor: '#2a2414', noteTextColor: '#e6edf3',
    noteBorderColor: '#6b5521', actorBkg: '#17202b', actorBorder: '#35465a', actorTextColor: '#e6edf3', signalColor: '#a9b6c5',
    signalTextColor: '#e6edf3', labelBoxBkgColor: '#17202b', labelBoxBorderColor: '#35465a', labelTextColor: '#e6edf3',
    loopTextColor: '#a9b6c5', activationBkgColor: '#1e2936', sequenceNumberColor: '#0b1016', clusterBkg: '#0e141b',
    clusterBorder: '#243140', edgeLabelBackground: '#111821', titleColor: '#e6edf3', mainBkg: '#17202b', nodeBorder: '#35465a',
    textColor: '#e6edf3', transitionColor: '#74859a', stateBkg: '#17202b', stateLabelColor: '#e6edf3', altBackground: '#0e141b' },
}
const FONT = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'HarmonyOS Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif"

async function renderDiagrams() {
  if (diagrams.length === 0) return []
  const browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } })
  await page.setContent(`<!doctype html><html><body style="font-family:${FONT};margin:0"><div id="box"></div></body></html>`)
  await page.addScriptTag({ path: resolve(here, 'node_modules/mermaid/dist/mermaid.min.js') })
  const out = []
  for (const [i, code] of diagrams.entries()) {
    const pair = {}
    for (const theme of ['light', 'dark']) {
      pair[theme] = await page.evaluate(async ({ code, vars, id, font }) => {
        window.mermaid.initialize({
          startOnLoad: false, theme: 'base', securityLevel: 'loose', fontFamily: font, themeVariables: { ...vars, fontFamily: font, fontSize: '14px' },
          flowchart: { htmlLabels: true, curve: 'basis', padding: 12, nodeSpacing: 36, rankSpacing: 46 },
          sequence: { actorMargin: 60, messageMargin: 34, mirrorActors: false, boxMargin: 8, noteMargin: 10, useMaxWidth: false, wrap: false },
          state: { useMaxWidth: false },
        })
        const { svg } = await window.mermaid.render(id, code)
        return svg
      }, { code, vars: THEMES[theme], id: `d${i}-${theme}`, font: FONT })
    }
    out.push(pair)
  }
  await browser.close()
  return out
}

function tidySvg(svg) {
  // 去掉固定宽度，保留 viewBox，让图在容器里按原始尺寸显示、窄屏时在容器内横向滚动
  const vb = svg.match(/viewBox="([\d.\s-]+)"/)
  const [, , w, h] = vb ? vb[1].trim().split(/\s+/).map(Number) : [0, 0, 800, 400]
  return svg.replace(/<svg ([^>]*?)>/, (m, attrs) => {
    const cleaned = attrs.replace(/\swidth="[^"]*"/, '').replace(/\sheight="[^"]*"/, '').replace(/style="[^"]*"/, '')
    return `<svg ${cleaned} width="${Math.ceil(w)}" height="${Math.ceil(h)}" style="max-width:none">`
  })
}

const rendered = await renderDiagrams()
body = body.replace(/<figure class="diagram" data-diagram="(\d+)"><\/figure>/g, (m, i) => {
  const d = rendered[+i]
  return `<figure class="diagram"><div class="diagram-scroll"><div class="only-light">${tidySvg(d.light)}</div>`
    + `<div class="only-dark">${tidySvg(d.dark)}</div></div></figure>`
})

// ---------- 5. 组装 ----------
const tokensCss = readFileSync(resolve(root, 'demo/frontend/src/styles/tokens.css'), 'utf8')
const fontPath = resolve(root, 'demo/frontend/node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2')
const fontCss = existsSync(fontPath)
  ? `@font-face{font-family:'JetBrains Mono Variable';font-style:normal;font-display:swap;font-weight:100 800;src:url(data:font/woff2;base64,${readFileSync(fontPath).toString('base64')}) format('woff2');}`
  : ''
const tocHtml = toc.map((c) => `<li><a href="#${c.id}" data-toc="${c.id}">${esc(c.text)}</a>`
  + (c.children.length ? `<ul>${c.children.map((s) => `<li><a href="#${s.id}" data-toc="${s.id}">${esc(s.text)}</a></li>`).join('')}</ul>` : '')
  + '</li>').join('\n')
const metaHtml = metaLines.map((l) => `<p>${mdi.renderInline(l)}</p>`).join('')
const built = new Date().toISOString().slice(0, 10)
// 标题里有全角冒号时，冒号后的部分另起一行作副标题，避免中文词被折断
const [tMain, tSub] = title.split('：')
const titleHtml = tSub ? `${esc(tMain)}<span class="h1-sub">${esc(tSub)}</span>` : esc(title)
const safeJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c')

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark light">
<title>${esc(title)}</title>
<meta name="description" content="MQTT 协议原理、EMQX 内核与车联网数据管道的离线交互式技术手册">
<script>(function(){try{var t=localStorage.getItem('mqttlab-guide-theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}})()</script>
<style>
${fontCss}
${tokensCss}
${read('src/style.css')}
</style>
</head>
<body>
<div id="progress" aria-hidden="true"></div>
<header class="topbar">
  <button class="icon-btn" id="toc-toggle" aria-label="打开目录" aria-controls="sidebar" aria-expanded="false">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
  </button>
  <a class="brand" href="#top"><span class="brand-mark" aria-hidden="true"></span><span class="brand-text">MQTT / EMQX 手册</span></a>
  <div class="search">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input id="search-input" type="search" placeholder="搜索全文，如 QoS、遗嘱、水位线" aria-label="搜索全文" autocomplete="off">
    <kbd class="hint">/</kbd>
    <div id="search-results" role="listbox" hidden></div>
  </div>
  <span class="read-pct mono" id="read-pct" aria-label="阅读进度">0%</span>
  <button class="icon-btn" id="theme-toggle" aria-label="切换深浅主题">
    <svg class="sun" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
    <svg class="moon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>
  </button>
</header>
<div class="layout">
  <nav id="sidebar" class="sidebar" aria-label="章节目录"><div class="toc-title">目录</div><ul class="toc">${tocHtml}</ul></nav>
  <div class="scrim" id="scrim" hidden></div>
  <main id="top">
    <header class="hero">
      <div class="eyebrow">技术手册 · 离线版</div>
      <h1>${titleHtml}</h1>
      <div class="hero-meta">${metaHtml}</div>
      <div class="legend" aria-label="全文通用的颜色约定">
        <span><i class="sw up"></i>上行：设备 → 云</span><span><i class="sw down"></i>下行：云 → 设备</span>
        <span><i class="sw q0"></i>QoS 0</span><span><i class="sw q1"></i>QoS 1</span><span><i class="sw q2"></i>QoS 2</span>
      </div>
    </header>
    <article class="doc">
${body}
    </article>
    <footer class="foot">由 <code>docs/mqtt-emqx-guide.md</code> 构建于 ${built} · 本页不加载任何外部资源，可离线阅读</footer>
  </main>
</div>
<button id="to-top" class="icon-btn to-top" aria-label="回到顶部" hidden>
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
</button>
<script id="search-data" type="application/json">${safeJson(searchIndex)}</script>
<script>
${read('src/app.js')}
${read('src/widgets.js')}
</script>
</body>
</html>
`
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, html)
const external = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].filter((m) => !/<a [^>]*$/.test(html.slice(Math.max(0, m.index - 200), m.index)))
console.log(JSON.stringify({ out: OUT, kb: Math.round(html.length / 1024), diagrams: diagrams.length, sections: searchIndex.length,
  tocChapters: toc.length, widgets: (body.match(/data-widget=/g) || []).length, externalResources: external.length }))
