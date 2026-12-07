// 手册外壳：目录高亮、阅读进度、主题切换、全文搜索、代码复制、检查清单记忆。纯原生 JS，无依赖。
;(function () {
  'use strict'
  const $ = (s, r) => (r || document).querySelector(s)
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s))
  const store = {
    get(k) { try { return localStorage.getItem(k) } catch (e) { return null } },
    set(k, v) { try { localStorage.setItem(k, v) } catch (e) { /* 无痕模式下忽略 */ } },
  }

  // ---------- 主题 ----------
  $('#theme-toggle').addEventListener('click', function () {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    store.set('mqttlab-guide-theme', next)
    document.dispatchEvent(new CustomEvent('themechange'))
  })

  // ---------- 目录抽屉（窄屏）----------
  const sidebar = $('#sidebar'), scrim = $('#scrim'), tocBtn = $('#toc-toggle')
  function setDrawer(open) {
    sidebar.classList.toggle('open', open)
    scrim.hidden = !open
    tocBtn.setAttribute('aria-expanded', String(open))
  }
  tocBtn.addEventListener('click', function () { setDrawer(!sidebar.classList.contains('open')) })
  scrim.addEventListener('click', function () { setDrawer(false) })
  sidebar.addEventListener('click', function (e) { if (e.target.closest('a')) setDrawer(false) })
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setDrawer(false) })

  // ---------- 阅读进度 + 目录高亮 ----------
  const heads = $$('.doc h2[id], .doc h3[id]')
  const tocLinks = {}
  $$('.toc a').forEach(function (a) { tocLinks[a.dataset.toc] = a })
  const bar = $('#progress'), pct = $('#read-pct'), toTop = $('#to-top')
  let ticking = false
  function onScroll() {
    ticking = false
    const max = document.documentElement.scrollHeight - innerHeight
    const p = max > 0 ? Math.min(1, scrollY / max) : 0
    bar.style.width = (p * 100).toFixed(2) + '%'
    pct.textContent = Math.round(p * 100) + '%'
    toTop.hidden = scrollY < 900
    let current = null
    for (const h of heads) {
      if (h.getBoundingClientRect().top <= 96) current = h
      else break
    }
    $$('.toc a.active').forEach(function (a) { a.classList.remove('active') })
    $$('.toc li.open').forEach(function (li) { li.classList.remove('open') })
    if (current) {
      const a = tocLinks[current.id]
      if (a) {
        a.classList.add('active')
        const top = a.closest('.toc > li')
        if (top) top.classList.add('open')
        if (!sidebar.classList.contains('open') && innerWidth > 1023) {
          const r = a.getBoundingClientRect(), sr = sidebar.getBoundingClientRect()
          if (r.top < sr.top + 40 || r.bottom > sr.bottom - 40) sidebar.scrollTop += r.top - sr.top - sr.height / 2
        }
      }
    }
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll) } }, { passive: true })
  addEventListener('resize', onScroll)
  onScroll()
  toTop.addEventListener('click', function () { scrollTo({ top: 0 }) })

  // ---------- 代码复制 ----------
  document.addEventListener('click', function (e) {
    const btn = e.target.closest('.copy')
    if (!btn) return
    const code = btn.closest('.codeblock').querySelector('code').innerText
    const done = function () {
      btn.textContent = '已复制'; btn.classList.add('done')
      setTimeout(function () { btn.textContent = '复制'; btn.classList.remove('done') }, 1600)
    }
    const fallback = function () {
      const ta = document.createElement('textarea')
      ta.value = code; ta.style.position = 'fixed'; ta.style.opacity = '0'
      document.body.appendChild(ta); ta.select()
      try { document.execCommand('copy'); done() } catch (err) { btn.textContent = '请手动复制' }
      ta.remove()
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, fallback)
    else fallback()
  })

  // ---------- 检查清单：勾选状态存在本机 ----------
  $$('input[data-chk]').forEach(function (c) {
    const key = 'mqttlab-guide-chk-' + c.dataset.chk
    c.checked = store.get(key) === '1'
    c.addEventListener('change', function () { store.set(key, c.checked ? '1' : '0') })
  })

  // ---------- 全文搜索 ----------
  const data = JSON.parse($('#search-data').textContent)
  const input = $('#search-input'), box = $('#search-results')
  let active = -1, hits = []
  const escHtml = function (s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] }) }
  const escRe = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }
  function search(q) {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!terms.length) return []
    const out = []
    for (const s of data) {
      const t = s.t.toLowerCase(), c = s.c.toLowerCase()
      let score = 0, ok = true, first = -1
      for (const term of terms) {
        const inT = t.indexOf(term), inC = c.indexOf(term)
        if (inT < 0 && inC < 0) { ok = false; break }
        if (inT >= 0) score += 10
        if (inC >= 0) { score += 1 + Math.min(5, c.split(term).length - 1); if (first < 0) first = inC }
      }
      if (ok) out.push({ s: s, score: score, at: first })
    }
    out.sort(function (a, b) { return b.score - a.score })
    return out.slice(0, 12)
  }
  function render(q) {
    hits = search(q); active = -1
    if (!q.trim()) { box.hidden = true; return }
    const re = new RegExp('(' + q.trim().split(/\s+/).map(escRe).join('|') + ')', 'gi')
    const mark = function (s) { return escHtml(s).replace(re, '<mark>$1</mark>') }
    box.innerHTML = hits.length
      ? hits.map(function (h, i) {
          const start = Math.max(0, h.at - 28)
          const snip = (start > 0 ? '…' : '') + h.s.c.slice(start, start + 96) + '…'
          return '<a class="sr-item" role="option" data-i="' + i + '" href="#' + h.s.id + '"><div class="sr-title">' + mark(h.s.t)
            + '</div><div class="sr-snip">' + (h.at >= 0 ? mark(snip) : escHtml(h.s.c.slice(0, 80)) + '…') + '</div></a>'
        }).join('')
      : '<div class="sr-empty">没有找到「' + escHtml(q) + '」。试试换一个更短的词，或用空格分开多个关键词。</div>'
    box.hidden = false
  }
  function clearMarks() {
    $$('mark.hit').forEach(function (m) { m.replaceWith(document.createTextNode(m.textContent)) })
  }
  function highlightIn(section, q) {
    const terms = q.trim().split(/\s+/).filter(Boolean)
    if (!terms.length || !section) return
    const re = new RegExp(terms.map(escRe).join('|'), 'gi')
    const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        return n.parentElement.closest('script, style, svg, .widget, mark') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
      },
    })
    const nodes = []
    while (walker.nextNode()) nodes.push(walker.currentNode)
    let count = 0
    for (const n of nodes) {
      if (count > 60) break
      const text = n.nodeValue
      re.lastIndex = 0
      if (!re.test(text)) continue
      const frag = document.createDocumentFragment()
      let last = 0
      text.replace(re, function (m, off) {
        frag.appendChild(document.createTextNode(text.slice(last, off)))
        const mk = document.createElement('mark'); mk.className = 'hit'; mk.textContent = m
        frag.appendChild(mk); last = off + m.length; count++
        return m
      })
      frag.appendChild(document.createTextNode(text.slice(last)))
      n.replaceWith(frag)
    }
  }
  function go(i) {
    const h = hits[i]
    if (!h) return
    box.hidden = true
    const el = document.getElementById(h.s.id)
    if (!el) return
    // 高亮范围：从这个标题到下一个同级或更高级标题之前
    let n = el.nextElementSibling
    const scope = []
    while (n && !/^H[23]$/.test(n.tagName)) { scope.push(n); n = n.nextElementSibling }
    clearMarks()
    scope.forEach(function (node) { highlightIn(node, input.value) })
    location.hash = '#' + h.s.id
    input.blur()
  }
  input.addEventListener('input', function () { render(input.value) })
  input.addEventListener('focus', function () { if (input.value.trim()) render(input.value) })
  input.addEventListener('keydown', function (e) {
    const items = $$('.sr-item', box)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!items.length) return
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      items.forEach(function (it, i) { it.classList.toggle('active', i === active) })
      items[active].scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault(); go(active >= 0 ? active : 0)
    } else if (e.key === 'Escape') {
      box.hidden = true; input.blur(); clearMarks()
    }
  })
  box.addEventListener('click', function (e) {
    const it = e.target.closest('.sr-item')
    if (it) { e.preventDefault(); go(+it.dataset.i) }
  })
  document.addEventListener('click', function (e) { if (!e.target.closest('.search')) box.hidden = true })
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus() }
  })
})()
