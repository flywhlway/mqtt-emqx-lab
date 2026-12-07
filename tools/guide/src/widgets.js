// 手册里的交互组件。每个组件挂在 <div class="widget" data-widget="名字"> 上。
// 这些是按规范实现的「示意模型」，用来建立直觉；真实的抓包与实验在配套的演示工程里。
;(function () {
  'use strict'
  const h = function (tag, attrs, children) {
    const el = document.createElement(tag)
    for (const k in attrs || {}) {
      if (k === 'class') el.className = attrs[k]
      else if (k === 'text') el.textContent = attrs[k]
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k])
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k])
    }
    ;(children || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c) })
    return el
  }
  const svg = function (tag, attrs, children) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const k in attrs || {}) {
      if (k === 'text') el.textContent = attrs[k]
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k])
      else if (attrs[k] != null) el.setAttribute(k, attrs[k])
    }
    ;(children || []).forEach(function (c) { if (c) el.appendChild(c) })
    return el
  }
  const head = function (tag, title, sub) {
    return h('div', { class: 'w-head' }, [h('span', { class: 'w-tag', text: tag }), h('span', { class: 'w-title', text: title }), h('span', { class: 'w-sub', text: sub })])
  }
  const seg = function (options, value, onChange, label) {
    const box = h('div', { class: 'w-seg', role: 'group', 'aria-label': label })
    options.forEach(function (o) {
      box.appendChild(h('button', {
        type: 'button', text: o.label, 'aria-pressed': String(o.value === value),
        onclick: function () {
          Array.from(box.children).forEach(function (b) { b.setAttribute('aria-pressed', 'false') })
          this.setAttribute('aria-pressed', 'true'); onChange(o.value)
        },
      }))
    })
    return box
  }
  const field = function (label, input, grow) { return h('label', { class: 'w-field' + (grow ? ' grow' : '') }, [h('span', { text: label }), input]) }
  const fmt = function (n, d) { return Number(n).toLocaleString('zh-CN', { maximumFractionDigits: d == null ? 0 : d }) }
  const cssVar = function (name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const enc = new TextEncoder()
  const hex2 = function (b) { return b.toString(16).padStart(2, '0').toUpperCase() }

  // =====================================================================
  // 1. 报文构造器：填参数 → 实时编码出 PUBLISH 报文的每个字节
  // =====================================================================
  function varint(n) {
    const out = []
    do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 0x80; out.push(b) } while (n > 0)
    return out
  }
  function buildPublish(o) {
    const fields = []
    const body = []
    const push = function (name, section, bytes, value, note) {
      fields.push({ name: name, section: section, start: body.length, len: bytes.length, value: value, note: note })
      Array.prototype.push.apply(body, bytes)
    }
    const topic = Array.from(enc.encode(o.topic))
    push('主题名长度', 'variable', [topic.length >> 8, topic.length & 255], topic.length + ' 字节')
    push('主题名', 'variable', topic, o.topic || '（空）')
    if (o.qos > 0) push('报文标识符', 'variable', [0, 10], '10', 'QoS 1/2 才有，用来对应确认报文')
    if (o.v5) {
      const props = []
      if (o.expiry > 0) props.push(0x02, (o.expiry >>> 24) & 255, (o.expiry >>> 16) & 255, (o.expiry >>> 8) & 255, o.expiry & 255)
      push('属性长度', 'props', varint(props.length), props.length + ' 字节', 'MQTT 5.0 才有；没有属性时也要占 1 字节')
      if (props.length) push('消息过期间隔', 'props', props, o.expiry + ' 秒', '标识符 0x02 + 4 字节整数')
    }
    const payload = Array.from(enc.encode(o.payload))
    push('载荷', 'payload', payload, o.payload ? (o.payload.length > 40 ? o.payload.slice(0, 40) + '…' : o.payload) : '（空）', payload.length + ' 字节')
    const first = 0x30 | (o.dup ? 8 : 0) | (o.qos << 1) | (o.retain ? 1 : 0)
    const rl = varint(body.length)
    const headLen = 1 + rl.length
    fields.forEach(function (f) { f.start += headLen })
    fields.unshift(
      { name: '类型与标志', section: 'fixed', start: 0, len: 1, value: 'PUBLISH DUP=' + (o.dup ? 1 : 0) + ' QoS=' + o.qos + ' RETAIN=' + (o.retain ? 1 : 0), note: first.toString(2).padStart(8, '0') },
      { name: '剩余长度', section: 'fixed', start: 1, len: rl.length, value: body.length + ' 字节', note: '用了 ' + rl.length + ' 个字节来表示' })
    return { bytes: [first].concat(rl, body), fields: fields, rl: rl, remaining: body.length }
  }
  function mountPacketBuilder(root) {
    const st = { topic: 'iov/v1/demo/veh/LSV001/up/telemetry', payload: '{"speed":62.5,"soc":81}', qos: 1, retain: false, dup: false, v5: true, expiry: 0 }
    const SEC = { fixed: '固定报头', variable: '可变报头', props: '属性', payload: '载荷' }
    const fieldsEl = h('div', { class: 'pk-fields' }), hexEl = h('div', { class: 'pk-hex', 'aria-label': '报文字节' })
    const bitsEl = h('div', { class: 'pk-bits' }), sumEl = h('div', { class: 'w-note' })
    let active = -1
    function render() {
      const pkt = buildPublish(st)
      fieldsEl.textContent = ''; hexEl.textContent = ''
      const owner = new Array(pkt.bytes.length).fill(-1)
      pkt.fields.forEach(function (f, i) { for (let k = f.start; k < f.start + f.len; k++) owner[k] = i })
      pkt.fields.forEach(function (f, i) {
        const row = h('div', { class: 'pk-f' + (i === active ? ' on' : ''), tabindex: '0' }, [
          h('span', { class: 'pk-sec sec-' + f.section, text: SEC[f.section] }), h('span', { text: f.name }),
          h('span', { class: 'pk-val', text: f.value + (f.note ? '  ·  ' + f.note : '') })])
        const on = function () { active = i; paint() }
        row.addEventListener('mouseenter', on); row.addEventListener('focus', on)
        fieldsEl.appendChild(row)
      })
      const shown = Math.min(pkt.bytes.length, 160)
      for (let i = 0; i < shown; i++) {
        const b = h('span', { class: 'pk-b sec-' + (pkt.fields[owner[i]] || {}).section, text: hex2(pkt.bytes[i]) })
        b.addEventListener('mouseenter', (function (idx) { return function () { active = owner[idx]; paint() } })(i))
        hexEl.appendChild(b)
      }
      if (pkt.bytes.length > shown) hexEl.appendChild(h('span', { class: 'pk-b', text: '… 共 ' + pkt.bytes.length + ' 字节' }))
      function paint() {
        Array.from(fieldsEl.children).forEach(function (r, i) { r.classList.toggle('on', i === active) })
        Array.from(hexEl.children).forEach(function (b, i) { b.classList.toggle('on', i < shown && owner[i] === active) })
      }
      bitsEl.textContent = ''
      bitsEl.appendChild(document.createTextNode('剩余长度 ' + pkt.remaining + ' = '))
      pkt.rl.forEach(function (b, i) {
        const bits = b.toString(2).padStart(8, '0')
        bitsEl.appendChild(h('em', { text: bits[0] })); bitsEl.appendChild(document.createTextNode(bits.slice(1) + (i < pkt.rl.length - 1 ? '  ' : '')))
      })
      bitsEl.appendChild(document.createTextNode('   ← 每字节最高位（橙色）为 1 表示后面还有字节'))
      const overhead = pkt.bytes.length - enc.encode(st.payload).length
      sumEl.innerHTML = ''
      sumEl.appendChild(document.createTextNode('整个报文 '))
      sumEl.appendChild(h('b', { text: pkt.bytes.length + ' 字节' }))
      sumEl.appendChild(document.createTextNode('，其中协议开销 ' + overhead + ' 字节（主题名占了 ' + enc.encode(st.topic).length + ' 字节）。主题越长开销越大，这就是 5.0 引入主题别名的原因。'))
    }
    const text = function (key, mono) {
      return h('input', { type: 'text', value: st[key], spellcheck: 'false', oninput: function () { st[key] = this.value; render() } })
    }
    const check = function (label, key) {
      return h('label', { class: 'w-check' }, [h('input', { type: 'checkbox', checked: st[key] ? '' : null, onchange: function () { st[key] = this.checked; render() } }), label])
    }
    root.appendChild(head('互动', '报文构造器', '改参数，看一条 PUBLISH 报文的每个字节怎么变。悬停字段或字节可以互相定位。'))
    root.appendChild(h('div', { class: 'w-body' }, [
      h('div', { class: 'w-row' }, [field('主题', text('topic'), true), field('载荷', text('payload'), true)]),
      h('div', { class: 'w-row' }, [
        field('QoS', seg([{ label: '0', value: 0 }, { label: '1', value: 1 }, { label: '2', value: 2 }], st.qos, function (v) { st.qos = v; render() }, 'QoS')),
        field('协议版本', seg([{ label: '5.0', value: true }, { label: '3.1.1', value: false }], st.v5, function (v) { st.v5 = v; render() }, '协议版本')),
        field('消息过期（秒，0 为不设）', h('input', { type: 'number', min: '0', max: '86400', value: '0', style: 'width:120px', oninput: function () { st.expiry = Math.max(0, +this.value || 0); render() } })),
        check('保留 RETAIN', 'retain'), check('重发 DUP', 'dup')]),
      h('div', { class: 'pk-grid' }, [fieldsEl, hexEl]), bitsEl, sumEl]))
    render()
  }

  // =====================================================================
  // 2. QoS 动画：三档 QoS 在各种丢包位置下的报文流与结果
  // =====================================================================
  const P = 'pub', B = 'broker', S = 'sub'
  function qosScript(qos, fault) {
    const steps = []
    const m = function (from, to, label, opt) { steps.push(Object.assign({ from: from, to: to, label: label, kind: 'msg' }, opt || {})) }
    const note = function (text, opt) { steps.push(Object.assign({ kind: 'note', text: text }, opt || {})) }
    const deliver = function (dup) {
      m(B, S, 'PUBLISH' + (qos ? ' QoS' + qos : ''), { recv: true, say: dup ? '订阅者又收到一次同样的消息——重复了。' : 'Broker 把消息投给订阅者。' })
    }
    const reconnect = function () {
      note('连接断开 → 发布者以 Clean Start=0 重连，会话还在', { say: '规范规定：只有在会话恢复时才重发未确认的报文，连接没断时不会定时重发。' })
    }
    if (qos === 0) {
      if (fault === 'first') {
        m(P, B, 'PUBLISH QoS0', { lost: true, say: '报文在路上丢了。QoS 0 没有确认机制，发布者不知道，也不会重发。' })
        note('订阅者什么也没收到', { say: '结果：消息丢失，而且没有任何一方察觉。' })
      } else {
        m(P, B, 'PUBLISH QoS0', { say: '发布者发出就不管了，不保留副本。' }); deliver()
        note('完成：1 个报文', { say: 'QoS 0 只有一个报文，没有可丢的确认。选择其他丢包位置时结果相同。' })
      }
      return steps
    }
    if (qos === 1) {
      if (fault === 'first') {
        m(P, B, 'PUBLISH #10', { lost: true, hold: true, say: '发布者把消息存进待确认队列后发出，但报文丢了。' })
        reconnect()
        m(P, B, 'PUBLISH #10 DUP=1', { dup: true, say: '重连后重发，DUP 标志置 1。' })
        deliver(); m(B, P, 'PUBACK #10', { release: true, say: '收到确认，发布者从队列里删除这条消息。' })
        note('完成：订阅者收到 1 次', { say: '丢的是 PUBLISH 本身，重发一次补上，没有重复。' })
      } else if (fault === 'ack') {
        m(P, B, 'PUBLISH #10', { hold: true, say: '发布者把消息存进待确认队列后发出。' })
        deliver()
        m(B, P, 'PUBACK #10', { lost: true, say: 'Broker 已经收下并投递了，但确认在回来的路上丢了。' })
        reconnect()
        m(P, B, 'PUBLISH #10 DUP=1', { dup: true, say: '发布者分不清是「对方没收到」还是「确认没回来」，只能重发。' })
        deliver(true)
        m(B, P, 'PUBACK #10', { release: true, say: '这次确认到了。' })
        note('完成：订阅者收到 2 次', { say: '这就是「至少一次」：不丢，但可能重复。下游必须按业务键去重。' })
      } else {
        m(P, B, 'PUBLISH #10', { hold: true, say: '发布者把消息存进待确认队列后发出。' })
        m(B, P, 'PUBACK #10', { release: true, say: 'Broker 确认收到，发布者删除副本。' }); deliver()
        note('完成：2 个报文', { say: 'QoS 1 的最后一个确认就是 PUBACK，选择「丢第一个确认」可以看到重复是怎么产生的。' })
      }
      return steps
    }
    // QoS 2
    if (fault === 'first') {
      m(P, B, 'PUBLISH #11', { lost: true, hold: true, say: '报文丢了，Broker 没有收到。' })
      reconnect()
      m(P, B, 'PUBLISH #11 DUP=1', { dup: true, say: '重发。Broker 第一次见到标识符 11，照常处理。' })
      m(B, P, 'PUBREC #11', { brokerHold: true, say: 'Broker 记下标识符 11。' }); deliver()
      m(P, B, 'PUBREL #11', { release: true, say: '发布者丢弃消息体，只记着标识符。' })
      m(B, P, 'PUBCOMP #11', { brokerRelease: true, say: 'Broker 删除标识符，流程结束。' })
      note('完成：订阅者收到 1 次', {})
    } else if (fault === 'ack') {
      m(P, B, 'PUBLISH #11', { hold: true, say: '发布者存下消息后发出。' })
      steps.push({ kind: 'note', text: 'Broker 记下标识符 11', brokerHold: true, say: 'Broker 收到后先记下标识符，再把消息交给订阅者。' })
      deliver()
      m(B, P, 'PUBREC #11', { lost: true, say: 'PUBREC 丢了。和 QoS 1 丢 PUBACK 是同一种处境。' })
      reconnect()
      m(P, B, 'PUBLISH #11 DUP=1', { dup: true, say: '发布者重发。但 Broker 还记着标识符 11，认出这是重复的，不再投递。' })
      m(B, P, 'PUBREC #11', { say: 'Broker 只是再回一次 PUBREC。' })
      m(P, B, 'PUBREL #11', { release: true, say: '发布者确认对方已收到，释放。' })
      m(B, P, 'PUBCOMP #11', { brokerRelease: true, say: 'Broker 删除标识符。' })
      note('完成：订阅者只收到 1 次', { say: '同样的丢包位置，QoS 1 会重复，QoS 2 不会。区别就在 Broker 多记了一个标识符。' })
    } else if (fault === 'last') {
      m(P, B, 'PUBLISH #11', { hold: true, say: '发布者存下消息后发出。' })
      m(B, P, 'PUBREC #11', { brokerHold: true, say: 'Broker 记下标识符 11。' }); deliver()
      m(P, B, 'PUBREL #11', { say: '发布者丢弃消息体，开始等 PUBCOMP。' })
      m(B, P, 'PUBCOMP #11', { lost: true, brokerRelease: true, say: 'Broker 已经删除了标识符，但 PUBCOMP 丢了。' })
      reconnect()
      m(P, B, 'PUBREL #11', { dup: true, say: '发布者重发的是 PUBREL，而不是 PUBLISH——消息体它早就丢弃了。' })
      m(B, P, 'PUBCOMP #11', { release: true, say: 'Broker 对不认识的标识符也回 PUBCOMP，让流程收尾。' })
      note('完成：订阅者收到 1 次', {})
    } else {
      m(P, B, 'PUBLISH #11', { hold: true, say: '第 1 步：发布者存下消息后发出。' })
      m(B, P, 'PUBREC #11', { brokerHold: true, say: '第 2 步：Broker 记下标识符 11，回复「已收到」。' }); deliver()
      m(P, B, 'PUBREL #11', { release: true, say: '第 3 步：发布者丢弃消息体，告诉对方「可以释放了」。' })
      m(B, P, 'PUBCOMP #11', { brokerRelease: true, say: '第 4 步：Broker 删除标识符，流程结束。' })
      note('完成：4 个报文', { say: '四步握手，双方各存一份状态，换来不丢也不重。' })
    }
    return steps
  }
  function mountQos(root) {
    const st = { qos: 1, fault: 'ack', idx: 0, timer: null }
    const X = { pub: 110, broker: 380, sub: 650 }, W = 760, ROW = 40, TOP = 62
    const stage = h('div', { class: 'qs-stage' }), logEl = h('div', { class: 'qs-log', 'aria-live': 'polite' })
    const kPub = h('div', { class: 'v' }), kBroker = h('div', { class: 'v' }), kSub = h('div', { class: 'v' })
    const stateEl = h('div', { class: 'qs-state' }, [
      h('div', { class: 'w-kpi' }, [h('div', { class: 'k', text: '发布者的待确认队列' }), kPub]),
      h('div', { class: 'w-kpi' }, [h('div', { class: 'k', text: 'Broker 记住的 QoS 2 标识符' }), kBroker]),
      h('div', { class: 'w-kpi' }, [h('div', { class: 'k', text: '订阅者收到的次数' }), kSub])])
    let steps = []
    const btnStep = h('button', { class: 'w-btn', type: 'button', text: '下一步', onclick: function () { stop(); advance() } })
    const btnPlay = h('button', { class: 'w-btn primary', type: 'button', text: '播放', onclick: function () { st.timer ? stop() : play() } })
    function color(s) {
      if (s.lost) return 'var(--danger)'
      return 'var(--qos' + st.qos + ')'
    }
    function draw() {
      const shown = steps.slice(0, st.idx)
      const H = TOP + Math.max(steps.length, 4) * ROW + 20
      const root2 = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'QoS ' + st.qos + ' 报文交互示意' })
      root2.appendChild(svg('defs', {}, [svg('marker', { id: 'qs-ar', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' },
        [svg('path', { d: 'M0 0L10 5L0 10z', fill: 'context-stroke' })])]))
      ;[['pub', '发布者'], ['broker', 'Broker'], ['sub', '订阅者']].forEach(function (p) {
        root2.appendChild(svg('line', { x1: X[p[0]], x2: X[p[0]], y1: 40, y2: H - 8, class: 'qs-life' }))
        root2.appendChild(svg('rect', { x: X[p[0]] - 52, y: 10, width: 104, height: 28, rx: 6, class: 'qs-box' + (p[0] === 'broker' ? ' broker' : '') }))
        root2.appendChild(svg('text', { x: X[p[0]], y: 29, 'text-anchor': 'middle', class: 'qs-lbl', text: p[1] }))
      })
      let hold = 0, bHold = 0, recv = 0
      shown.forEach(function (s, i) {
        const y = TOP + i * ROW
        if (s.hold) hold = 1
        if (s.release) hold = 0
        if (s.brokerHold) bHold = 1
        if (s.brokerRelease) bHold = 0
        if (s.kind === 'note') {
          root2.appendChild(svg('rect', { x: 60, y: y - 14, width: W - 120, height: 24, rx: 5, fill: 'var(--surface-2)', stroke: 'var(--border)' }))
          root2.appendChild(svg('text', { x: W / 2, y: y + 3, 'text-anchor': 'middle', class: 'qs-noteline', text: s.text }))
          return
        }
        const x1 = X[s.from], x2f = X[s.to]
        const x2 = s.lost ? x1 + (x2f - x1) * 0.62 : x2f
        if (s.recv) recv++
        root2.appendChild(svg('line', { x1: x1, x2: x2, y1: y, y2: y, stroke: color(s), 'stroke-width': 2, 'stroke-dasharray': s.dup ? '6 4' : null, 'marker-end': s.lost ? null : 'url(#qs-ar)' }))
        if (s.lost) {
          root2.appendChild(svg('line', { x1: x2 - 6, x2: x2 + 6, y1: y - 6, y2: y + 6, class: 'qs-x' }))
          root2.appendChild(svg('line', { x1: x2 - 6, x2: x2 + 6, y1: y + 6, y2: y - 6, class: 'qs-x' }))
        }
        root2.appendChild(svg('text', { x: (x1 + x2f) / 2, y: y - 7, 'text-anchor': 'middle', class: 'qs-msg', fill: color(s), text: s.label + (s.lost ? '（丢失）' : '') }))
      })
      stage.textContent = ''; stage.appendChild(root2)
      kPub.textContent = st.qos === 0 ? '不保存' : hold ? '1 条（等待确认）' : '空'
      kBroker.textContent = st.qos === 2 ? (bHold ? '#11' : '空') : '不需要'
      kSub.innerHTML = ''
      kSub.appendChild(document.createTextNode(String(recv)))
      if (st.idx >= steps.length) {
        kSub.appendChild(h('span', { class: 'badge ' + (recv === 1 ? 'ok' : recv === 0 ? 'danger' : 'warn'), style: 'margin-left:8px', text: recv === 1 ? '正好一次' : recv === 0 ? '丢失' : '重复' }))
      }
      const cur = shown[shown.length - 1]
      logEl.textContent = cur ? (cur.say || cur.text || cur.label) : '选好 QoS 和丢包位置，点「播放」或「下一步」。'
      btnStep.disabled = st.idx >= steps.length
      btnPlay.textContent = st.timer ? '暂停' : st.idx >= steps.length ? '重播' : '播放'
    }
    function advance() { if (st.idx < steps.length) { st.idx++; draw() } }
    function stop() { clearInterval(st.timer); st.timer = null; draw() }
    function play() {
      if (st.idx >= steps.length) st.idx = 0
      st.timer = setInterval(function () { advance(); if (st.idx >= steps.length) stop() }, reduced ? 250 : 1250)
      advance()
    }
    function reset() { clearInterval(st.timer); st.timer = null; st.idx = 0; steps = qosScript(st.qos, st.fault); draw() }
    root.appendChild(head('互动', 'QoS 报文交互', '示意动画：按 MQTT 5.0 规范 4.3、4.4 节的规则编排。真实抓包见演示工程的实验 2、3。'))
    root.appendChild(h('div', { class: 'w-body' }, [
      h('div', { class: 'w-row' }, [
        field('QoS', seg([{ label: 'QoS 0', value: 0 }, { label: 'QoS 1', value: 1 }, { label: 'QoS 2', value: 2 }], st.qos, function (v) { st.qos = v; reset() }, 'QoS 等级')),
        field('在哪里丢包', seg([{ label: '不丢', value: 'none' }, { label: '丢 PUBLISH', value: 'first' }, { label: '丢第一个确认', value: 'ack' }, { label: '丢最后一个确认', value: 'last' }],
          st.fault, function (v) { st.fault = v; reset() }, '丢包位置')),
        btnPlay, btnStep, h('button', { class: 'w-btn', type: 'button', text: '重置', onclick: reset })]),
      stage, logEl, stateEl]))
    reset()
  }

  // =====================================================================
  // 3. 主题通配符匹配器
  // =====================================================================
  function validateFilter(f) {
    if (!f) return '过滤器不能为空'
    const parts = f.split('/')
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].indexOf('#') >= 0 && (parts[i] !== '#' || i !== parts.length - 1)) return '# 必须独占一层，并且只能放在最后'
      if (parts[i].indexOf('+') >= 0 && parts[i] !== '+') return '+ 必须独占一层'
    }
    if (f.indexOf('$share/') === 0 && parts.length < 3) return '共享订阅的格式是 $share/组名/过滤器'
    return null
  }
  function matchDetail(filter, topic) {
    let f = filter, shared = null
    if (f.indexOf('$share/') === 0) { const p = f.split('/'); shared = p[1]; f = p.slice(2).join('/') }
    const fs = f.split('/'), ts = topic.split('/')
    const segs = []
    if (topic[0] === '$' && (fs[0] === '#' || fs[0] === '+')) return { ok: false, segs: ts.map(function (t) { return { t: t, c: 'miss' } }), why: '通配符不匹配 $ 开头的主题', shared: shared }
    for (let i = 0; i < ts.length; i++) {
      if (fs[i] === '#') { for (let k = i; k < ts.length; k++) segs.push({ t: ts[k], c: 'wild' }); return { ok: true, segs: segs, shared: shared } }
      if (i >= fs.length) { for (let k = i; k < ts.length; k++) segs.push({ t: ts[k], c: 'miss' }); return { ok: false, segs: segs, why: '主题层数比过滤器多', shared: shared } }
      if (fs[i] === '+') segs.push({ t: ts[i], c: 'wild' })
      else if (fs[i] === ts[i]) segs.push({ t: ts[i], c: 'hit' })
      else { for (let k = i; k < ts.length; k++) segs.push({ t: ts[k], c: 'miss' }); return { ok: false, segs: segs, why: '第 ' + (i + 1) + ' 层不同', shared: shared } }
    }
    if (fs.length === ts.length) return { ok: true, segs: segs, shared: shared }
    if (fs.length === ts.length + 1 && fs[fs.length - 1] === '#') return { ok: true, segs: segs, shared: shared, why: '# 也匹配父层级本身' }
    return { ok: false, segs: segs, why: '主题层数比过滤器少', shared: shared }
  }
  function mountTopicMatcher(root) {
    const st = {
      filter: 'iov/v1/+/veh/+/up/telemetry',
      topics: ['iov/v1/demo/veh/LSV001/up/telemetry', 'iov/v1/demo/veh/LSV002/up/telemetry', 'iov/v1/demo/veh/LSV001/up/dtc',
        'iov/v1/demo/pile/PILE-0001/up/telemetry', 'iov/v1/demo/veh/LSV001/down/cmd', 'iov/v1/demo/veh/LSV001', '$SYS/brokers/emqx/uptime'].join('\n'),
    }
    const list = h('div', { class: 'tm-list' }), msg = h('div', { class: 'w-note' })
    function render() {
      const err = validateFilter(st.filter)
      list.textContent = ''
      const topics = st.topics.split('\n').map(function (t) { return t.trim() }).filter(Boolean)
      let n = 0, shared = null
      topics.forEach(function (t) {
        const r = err ? { ok: false, segs: t.split('/').map(function (x) { return { t: x, c: '' } }) } : matchDetail(st.filter, t)
        if (r.ok) n++
        shared = r.shared
        const topicEl = h('span', { class: 'tm-topic' })
        r.segs.forEach(function (s, i) {
          if (i) topicEl.appendChild(document.createTextNode('/'))
          topicEl.appendChild(h('span', { class: s.c ? 'seg-' + s.c : '', text: s.t }))
        })
        list.appendChild(h('div', { class: 'tm-item ' + (r.ok ? 'yes' : 'no') }, [
          h('span', { class: 'badge ' + (r.ok ? 'ok' : ''), text: r.ok ? '匹配' : '不匹配' }), topicEl,
          r.why ? h('span', { class: 'w-note', text: r.why }) : null]))
      })
      msg.textContent = err ? '过滤器不合法：' + err : '匹配 ' + n + ' / ' + topics.length + ' 个主题。'
        + (shared ? '这是共享订阅，组名「' + shared + '」：匹配到的消息只会投给组内的一个订阅者。' : '绿色是字面相同的层，青色是被通配符匹配的层。')
      msg.style.color = err ? 'var(--danger)' : ''
    }
    const presets = [['所有车的遥测', 'iov/v1/+/veh/+/up/telemetry'], ['一辆车的全部', 'iov/v1/demo/veh/LSV001/#'], ['全部上行', 'iov/v1/+/+/+/up/#'],
      ['只有 #', '#'], ['共享订阅', '$share/workers/iov/v1/+/veh/+/up/telemetry'], ['错误写法', 'iov/v1/veh+/up']]
    const input = h('input', { type: 'text', value: st.filter, spellcheck: 'false', oninput: function () { st.filter = this.value.trim(); render() } })
    root.appendChild(head('互动', '主题通配符匹配器', '输入订阅用的过滤器，看它能匹配哪些主题。下面的主题列表可以自己改，每行一个。'))
    root.appendChild(h('div', { class: 'w-body' }, [
      h('div', { class: 'w-row' }, [field('主题过滤器', input, true)]),
      h('div', { class: 'w-row' }, presets.map(function (p) {
        return h('button', { class: 'w-btn', type: 'button', text: p[0], onclick: function () { st.filter = p[1]; input.value = p[1]; render() } })
      })),
      msg, list,
      field('主题列表（可编辑）', h('textarea', { rows: '4', spellcheck: 'false', oninput: function () { st.topics = this.value; render() } }, [st.topics]))]))
    render()
  }

  // =====================================================================
  // 4. 架构探索器：点节点看职责，或跟着一条遥测走完全程
  // =====================================================================
  const AX_NODES = [
    { id: 'veh', x: 20, y: 70, w: 124, label: '车端 T-Box', sub: '采集 · 缓存 · 重连', title: '车端（T-Box）',
      duty: '采集信号，按主题发布；断网时把数据存在本地，恢复后补传。', guarantee: 'MQTT QoS 1 + 本地缓存：至少一次', risk: '缓存溢出时丢最旧的数据；QoS 0 在链路中断但尚未察觉的窗口内静默丢失。', see: '6.5 节' },
    { id: 'emqx', x: 200, y: 70, w: 124, label: 'EMQX', sub: '认证 · 会话 · 路由', title: 'EMQX：接入与路由',
      duty: '维持海量长连接，校验身份与权限，把消息路由给订阅者，替离线客户端保存下行消息。', guarantee: '对订阅者按 QoS 投递；内存会话在节点重启时丢失', risk: '会话队列溢出、同 Client ID 互踢、重连风暴。', see: '3.3、3.8 节' },
    { id: 'rule', x: 380, y: 70, w: 124, label: '规则引擎', sub: 'SQL 取字段 · 分发', title: '规则引擎与数据集成',
      duty: '用 SQL 从消息和事件里取字段，经 Kafka 动作写出；也负责即时阈值告警和安全审计事件。', guarantee: '写 Kafka 等全部同步副本确认：至少一次', risk: 'Kafka 不可用时进缓冲，缓冲满了丢弃；取不到的字段变成字符串 undefined。', see: '3.7 节' },
    { id: 'kafka', x: 560, y: 70, w: 124, label: 'Kafka', sub: '分区 · 缓冲 · 重放', title: 'Kafka：汇聚与缓冲',
      duty: '按设备 ID 分区保证单车有序；作为缓冲区，让下游可以停机、重放、各自按节奏消费。', guarantee: '多副本持久化；分区内有序', risk: '保留期短于下游恢复时间就会丢数据；分区数不足限制下游并行度。', see: '5.2 节' },
    { id: 'flink', x: 560, y: 190, w: 124, label: 'Flink', sub: '事件时间窗口 · 告警', title: 'Flink：有状态流计算',
      duty: '按车端采集时间做窗口聚合和持续性告警，结果写回 Kafka。', guarantee: '状态恰好一次；输出到 Kafka 默认至少一次', risk: '迟到数据（如离线补传）进不了已关闭的窗口；检查点失败导致重启后重算。', see: '5.3 节' },
    { id: 'dw', x: 740, y: 70, w: 124, label: 'ClickHouse', sub: '明细 · 去重 · 查询', title: '数仓：ClickHouse / StarRocks',
      duty: '从 Kafka 摄入明细与聚合结果，按业务键去重，支撑历史查询和对账。', guarantee: 'ClickHouse 的 Kafka 引擎至少一次；StarRocks Routine Load 恰好一次', risk: '重复行在后台合并前一直存在，查询要用 FINAL 或主键表。', see: '5.4 节' },
    { id: 'svc', x: 200, y: 190, w: 124, label: '云端业务', sub: '实时订阅 · 下发指令', title: '云端业务服务',
      duty: '以 MQTT 客户端身份订阅上行、下发指令，用请求/响应模式跟踪指令结果。', guarantee: '用持久会话或共享订阅消费；指令在业务层做超时与幂等', risk: '订阅者重启期间的消息靠会话代存；PUBACK 不代表车辆已执行。', see: '6.4 节' },
    { id: 'api', x: 740, y: 190, w: 124, label: '查询服务', sub: '大屏 · 诊断 · 报表', title: '查询服务与应用',
      duty: '查询数仓，提供大屏、诊断和报表；把实时事件推给前端。', guarantee: '推送队列有界，慢消费者丢最旧事件', risk: '把实时推送当成可靠通道。', see: '7.4 节' },
  ]
  const AX_EDGES = [
    { id: 'e1', from: 'veh', to: 'emqx', label: 'MQTT 上行' }, { id: 'e2', from: 'emqx', to: 'rule', label: '发布钩子' },
    { id: 'e3', from: 'rule', to: 'kafka', label: '键=设备ID' }, { id: 'e4', from: 'kafka', to: 'dw', label: '摄入' },
    { id: 'e5', from: 'kafka', to: 'flink', label: '消费', off: -16 }, { id: 'e6', from: 'flink', to: 'kafka', label: '聚合/告警', off: 16 },
    { id: 'e7', from: 'emqx', to: 'svc', label: '订阅', off: -16 }, { id: 'e8', from: 'svc', to: 'emqx', label: '指令', off: 16, down: true },
    { id: 'e9', from: 'dw', to: 'api', label: '查询', off: 0 }, { id: 'e10', from: 'emqx', to: 'veh', label: '指令下行', down: true, back: true },
  ]
  const AX_JOURNEY = [
    { nodes: ['veh'], edges: [], text: '① 车端采集：打上采集时间和递增序号。这两个字段是之后去重、排序、对账的依据。' },
    { nodes: ['veh', 'emqx'], edges: ['e1'], text: '② 发布：以 QoS 1 发往自己的上行主题，收到 PUBACK 前在本地保留副本。' },
    { nodes: ['emqx'], edges: [], text: '③ 认证与授权：EMQX 校验这台设备有没有权限发布到这个主题，越权的发布被拒绝并留下审计事件。' },
    { nodes: ['emqx', 'svc'], edges: ['e7'], text: '④ 路由：主题树匹配出订阅者，投给云端业务服务，用于实时展示和状态维护。' },
    { nodes: ['emqx', 'rule'], edges: ['e2'], text: '⑤ 规则引擎：SQL 命中这条消息，取出需要的字段，并补上 EMQX 收到的时间。' },
    { nodes: ['rule', 'kafka'], edges: ['e3'], text: '⑥ 写入 Kafka：消息键是设备 ID，所以同一辆车的数据落在同一个分区，保持有序。' },
    { nodes: ['kafka', 'flink'], edges: ['e5'], text: '⑦ Flink：按采集时间进入 10 秒窗口。如果这是一条迟到太久的补传数据，它进不了窗口。' },
    { nodes: ['kafka', 'dw', 'flink'], edges: ['e6', 'e4'], text: '⑧ 落库：明细直接从 Kafka 摄入并按业务键去重；Flink 的聚合与告警先写回 Kafka，再入库。' },
    { nodes: ['dw', 'api'], edges: ['e9'], text: '⑨ 查询：大屏和诊断服务从数仓读取，按「设备 + 采集时间 + 序号」得到不重复的结果。' },
  ]
  function mountArch(root) {
    const st = { sel: 'emqx', step: -1 }
    const by = {}; AX_NODES.forEach(function (n) { by[n.id] = n })
    const NH = 54
    const stage = h('div', { class: 'ax-stage' }), panel = h('div', { class: 'ax-panel', 'aria-live': 'polite' })
    const stepText = h('div', { class: 'qs-log' })
    function edgePath(e) {
      const a = by[e.from], b = by[e.to]
      if (e.back) return 'M' + a.x + ' ' + (a.y + NH - 14) + ' L' + (b.x + b.w) + ' ' + (b.y + NH - 14)
      if (a.x === b.x) { // 上下相邻：竖线，用 off 把往返两条线错开
        const x = a.x + a.w / 2 + (e.off || 0)
        return a.y < b.y ? 'M' + x + ' ' + (a.y + NH) + ' L' + x + ' ' + b.y : 'M' + x + ' ' + a.y + ' L' + x + ' ' + (b.y + NH)
      }
      return 'M' + (a.x + a.w) + ' ' + (a.y + 18) + ' L' + b.x + ' ' + (b.y + 18)
    }
    function labelPos(e) {
      const a = by[e.from], b = by[e.to]
      if (e.back) return { x: (a.x + b.x + b.w) / 2, y: a.y + NH + 14, anchor: 'middle' }
      if (a.x === b.x) {
        const right = (e.off || 0) >= 0
        return { x: a.x + a.w / 2 + (e.off || 0) + (right ? 7 : -7), y: (Math.min(a.y, b.y) + NH + Math.max(a.y, b.y)) / 2 + 4, anchor: right ? 'start' : 'end' }
      }
      return { x: (a.x + a.w + b.x) / 2, y: a.y - 8, anchor: 'middle' }
    }
    function draw() {
      const j = st.step >= 0 ? AX_JOURNEY[st.step] : null
      const s = svg('svg', { viewBox: '0 0 884 280', role: 'group', 'aria-label': '数据管道架构图，可点击节点' })
      s.appendChild(svg('defs', {}, [
        svg('marker', { id: 'ax-ar', viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto' }, [svg('path', { d: 'M0 0L10 5L0 10z', fill: 'context-stroke' })])]))
      AX_EDGES.forEach(function (e) {
        const on = j ? j.edges.indexOf(e.id) >= 0 : true
        s.appendChild(svg('path', { d: edgePath(e), class: 'ax-edge' + (e.down ? ' down' : '') + (j && on && !reduced ? ' flow' : '') + (j && !on ? ' dim' : ''), 'marker-end': 'url(#ax-ar)' }))
        if (e.label) {
          const lp = labelPos(e)
          s.appendChild(svg('text', { x: lp.x, y: lp.y, 'text-anchor': lp.anchor, class: 'ax-elabel' + (j && !on ? ' dim' : ''), text: e.label }))
        }
      })
      AX_NODES.forEach(function (n) {
        const dim = j && j.nodes.indexOf(n.id) < 0
        const g = svg('g', {
          class: 'ax-node' + (st.sel === n.id ? ' sel' : '') + (dim ? ' dim' : ''), tabindex: '0', role: 'button', 'aria-label': n.title,
          onclick: function () { st.sel = n.id; draw() },
          onkeydown: function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); st.sel = n.id; draw() } },
        }, [svg('rect', { x: n.x, y: n.y, width: n.w, height: NH, rx: 8 }),
          svg('text', { x: n.x + n.w / 2, y: n.y + 23, 'text-anchor': 'middle', text: n.label }),
          svg('text', { x: n.x + n.w / 2, y: n.y + 40, 'text-anchor': 'middle', class: 'sub', text: n.sub })])
        s.appendChild(g)
      })
      s.appendChild(svg('text', { x: 20, y: 34, class: 'ax-elabel', text: '青色：上行数据　　琥珀色：下行指令' }))
      stage.textContent = ''; stage.appendChild(s)
      const n = by[st.sel]
      panel.textContent = ''
      panel.appendChild(h('h4', { text: n.title }))
      panel.appendChild(h('div', { text: n.duty }))
      panel.appendChild(h('dl', {}, [h('dt', { text: '这一段的保证' }), h('dd', { text: n.guarantee }), h('dt', { text: '常见问题' }), h('dd', { text: n.risk }), h('dt', { text: '正文位置' }), h('dd', { text: n.see })]))
      stepText.textContent = j ? j.text : '点「跟着一条遥测走」，逐步查看一条消息从车端到查询的全过程；也可以直接点图里的节点。'
      prev.disabled = st.step <= 0; next.textContent = st.step < 0 ? '跟着一条遥测走' : st.step >= AX_JOURNEY.length - 1 ? '重新开始' : '下一步'
    }
    const prev = h('button', { class: 'w-btn', type: 'button', text: '上一步', onclick: function () { if (st.step > 0) { st.step--; sync() } } })
    const next = h('button', { class: 'w-btn primary', type: 'button', onclick: function () { st.step = st.step >= AX_JOURNEY.length - 1 ? 0 : st.step + 1; sync() } })
    const all = h('button', { class: 'w-btn', type: 'button', text: '显示全图', onclick: function () { st.step = -1; draw() } })
    function sync() { const j = AX_JOURNEY[st.step]; st.sel = j.nodes[j.nodes.length - 1]; draw() }
    root.appendChild(head('互动', '数据管道探索器', '点节点查看它的职责、保证和常见问题；或一步一步跟着一条遥测消息走完全程。'))
    root.appendChild(h('div', { class: 'w-body' }, [stage, h('div', { class: 'w-row' }, [next, prev, all]), stepText, panel]))
    draw()
  }

  // =====================================================================
  // 5. 重连风暴模拟：固定间隔 / 指数退避 / 指数退避 + 抖动
  // =====================================================================
  function simulateBackoff(n, cap, mode, seed) {
    let s = seed
    const rnd = function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 }
    const next = new Array(n).fill(0), attempt = new Array(n).fill(0), done = new Array(n).fill(false)
    const tries = [], oks = []
    let left = n, t = 0
    while (left > 0 && t < 240) {
      const due = []
      for (let i = 0; i < n; i++) if (!done[i] && next[i] <= t) due.push(i)
      // 同一秒内到达的顺序随机，服务端只接受前 cap 个
      for (let i = due.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const x = due[i]; due[i] = due[j]; due[j] = x }
      let ok = 0
      due.forEach(function (i, k) {
        attempt[i]++
        if (k < cap) { done[i] = true; ok++; left-- } else {
          const base = mode === 'fixed' ? 2 : Math.min(60, Math.pow(2, attempt[i] - 1))
          const wait = mode === 'jitter' ? base * (0.5 + rnd() / 2) + rnd() : base
          next[i] = t + Math.max(1, Math.round(wait))
        }
      })
      tries.push(due.length); oks.push(ok); t++
    }
    return { tries: tries, oks: oks, seconds: t, total: tries.reduce(function (a, b) { return a + b }, 0), peak: Math.max.apply(null, tries.slice(1).concat([0])), left: left }
  }
  function mountBackoff(root) {
    const st = { n: 20000, cap: 800, mode: 'jitter' }
    const canvas = h('canvas', { role: 'img', 'aria-label': '每秒连接尝试数与成功数的柱状图' })
    const kpis = h('div', { class: 'w-kpis' }), noteEl = h('div', { class: 'w-note' }), cmp = h('div', { class: 'table-wrap bk-cmp' })
    function draw() {
      const r = simulateBackoff(st.n, st.cap, st.mode, 42)
      const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth || 600, H = 220
      canvas.width = W * dpr; canvas.height = H * dpr
      const c = canvas.getContext('2d'); c.scale(dpr, dpr); c.clearRect(0, 0, W, H)
      const pad = { l: 46, r: 8, t: 10, b: 24 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b
      const len = Math.max(r.tries.length, 20), maxY = Math.max.apply(null, r.tries)
      c.font = '11px ' + cssVar('--font-mono'); c.fillStyle = cssVar('--text-3'); c.strokeStyle = cssVar('--grid-line'); c.lineWidth = 1
      for (let i = 0; i <= 4; i++) {
        const y = pad.t + ih - (ih * i) / 4
        c.beginPath(); c.moveTo(pad.l, y); c.lineTo(W - pad.r, y); c.stroke()
        c.textAlign = 'right'; c.fillText(fmt((maxY * i) / 4), pad.l - 6, y + 4)
      }
      const bw = iw / len
      r.tries.forEach(function (v, i) {
        const x = pad.l + i * bw
        c.fillStyle = cssVar('--danger'); c.globalAlpha = 0.55
        c.fillRect(x + 0.5, pad.t + ih - (v / maxY) * ih, Math.max(1, bw - 1), (v / maxY) * ih)
        c.globalAlpha = 1; c.fillStyle = cssVar('--ok')
        c.fillRect(x + 0.5, pad.t + ih - (r.oks[i] / maxY) * ih, Math.max(1, bw - 1), (r.oks[i] / maxY) * ih)
      })
      c.fillStyle = cssVar('--text-3'); c.textAlign = 'center'
      for (let i = 0; i < len; i += Math.max(1, Math.ceil(len / 8))) c.fillText(i + 's', pad.l + i * bw + bw / 2, H - 6)
      // 服务端容量线
      const cy = pad.t + ih - (Math.min(st.cap, maxY) / maxY) * ih
      c.strokeStyle = cssVar('--warn'); c.setLineDash([5, 4]); c.beginPath(); c.moveTo(pad.l, cy); c.lineTo(W - pad.r, cy); c.stroke(); c.setLineDash([])
      kpis.textContent = ''
      const kpi = function (k, v, unit, f) { kpis.appendChild(h('div', { class: 'w-kpi' }, [h('div', { class: 'k', text: k }), h('div', { class: 'v' }, [v, h('small', { text: unit })]), h('div', { class: 'f', text: f })])) }
      kpi('全部恢复用时', r.left ? '超过 240' : String(r.seconds), '秒', '理论下限 ' + Math.ceil(st.n / st.cap) + ' 秒')
      kpi('首秒之后的峰值', fmt(r.peak), '次/秒', '服务端每秒只能接 ' + fmt(st.cap))
      kpi('连接尝试总数', fmt(r.total), '次', '其中 ' + fmt(r.total - st.n + r.left) + ' 次是白费的')
      kpi('无效尝试占比', fmt(((r.total - st.n + r.left) / r.total) * 100, 1), '%', '每次失败的 TLS 握手都在消耗服务端 CPU')
      // 三种策略在同一组参数下的对照，结论以这张表的数字为准
      cmp.textContent = ''
      const names = { fixed: '固定 2 秒', expo: '指数退避', jitter: '退避 + 抖动' }
      const head2 = h('tr', {}, ['策略', '全部恢复用时', '连接尝试总数', '无效尝试占比'].map(function (t) { return h('th', { text: t }) }))
      const tbody = h('tbody', {}, ['fixed', 'expo', 'jitter'].map(function (m) {
        const x = m === st.mode ? r : simulateBackoff(st.n, st.cap, m, 42)
        const wasted = x.total - st.n + x.left
        return h('tr', { class: m === st.mode ? 'cur' : '' }, [
          h('td', { text: names[m] + (m === st.mode ? '（当前）' : '') }), h('td', { text: x.left ? '240 秒内未恢复完' : x.seconds + ' 秒' }),
          h('td', { text: fmt(x.total) + ' 次' }), h('td', { text: fmt((wasted / x.total) * 100, 1) + '%' })])
      }))
      cmp.appendChild(h('table', {}, [h('thead', {}, [head2]), tbody]))
      noteEl.textContent = { fixed: '固定间隔：所有车每 2 秒一起重试，每一轮都是同样的洪峰，服务端每轮只能接下容量那么多，其余的握手白做。',
        expo: '指数退避：重试越来越稀，但所有车的节奏完全一致。每一波仍然只有「服务端容量」那么多能连上，剩下的一起等更久，恢复时间反而被拉得最长。',
        jitter: '指数退避 + 随机抖动：每一波被打散到相邻的几秒里，连接尝试总数是三者中最少的，也不会像不带抖动的退避那样卡在「一波只进来一小批」上。固定间隔恢复得同样快，代价是服务端要白扛几倍的握手。' }[st.mode]
    }
    const num = function (key, min, max, step) {
      return h('input', { type: 'number', min: String(min), max: String(max), step: String(step), value: String(st[key]), style: 'width:130px',
        oninput: function () { st[key] = Math.min(max, Math.max(min, +this.value || min)); draw() } })
    }
    root.appendChild(head('互动', '重连风暴模拟', '假设所有车在第 0 秒同时掉线并立刻重连，服务端每秒只能接受有限的新连接。比较三种重连策略。'))
    root.appendChild(h('div', { class: 'w-body' }, [
      h('div', { class: 'w-row' }, [
        field('重连策略', seg([{ label: '固定 2 秒', value: 'fixed' }, { label: '指数退避', value: 'expo' }, { label: '退避 + 抖动', value: 'jitter' }], st.mode, function (v) { st.mode = v; draw() }, '重连策略')),
        field('掉线车辆数', num('n', 1000, 100000, 1000)), field('服务端每秒可接受连接数', num('cap', 100, 10000, 100))]),
      h('div', { class: 'bk-chart' }, [canvas]),
      h('div', { class: 'bk-legend' }, [h('span', {}, [h('i', { style: 'background:var(--danger);opacity:.55' }), '每秒连接尝试']),
        h('span', {}, [h('i', { style: 'background:var(--ok)' }), '成功建立']), h('span', {}, [h('i', { style: 'background:var(--warn)' }), '服务端容量（虚线）'])]),
      kpis, cmp, noteEl]))
    draw()
    addEventListener('resize', draw); document.addEventListener('themechange', draw)
  }

  // =====================================================================
  // 6. 容量估算器：按业务模型算出各层的量级（纯算术，不含任何厂商性能数据）
  // =====================================================================
  function mountCapacity(root) {
    const st = { vehicles: 1000000, online: 60, interval: 10, bytes: 500, keepalive: 60, rowBytes: 220, ratio: 6, retainDays: 3, replicas: 3 }
    const kpis = h('div', { class: 'w-kpis' })
    function draw() {
      const online = (st.vehicles * st.online) / 100
      const rate = online / st.interval
      const mbps = (rate * st.bytes * 8) / 1e6
      const ping = st.interval >= st.keepalive ? online / st.keepalive : 0
      const rows = rate * 86400
      const rawTb = (rows * st.rowBytes) / 1e12
      const kafkaTb = (rate * st.bytes * 86400 * st.retainDays * st.replicas) / 1e12
      kpis.textContent = ''
      const kpi = function (k, v, unit, f) { kpis.appendChild(h('div', { class: 'w-kpi' }, [h('div', { class: 'k', text: k }), h('div', { class: 'v' }, [v, h('small', { text: unit })]), h('div', { class: 'f', text: f })])) }
      kpi('同时在线', fmt(online), '辆', '车辆数 × 在线率')
      kpi('上行消息速率', fmt(rate), '条/秒', '在线数 ÷ 上报间隔')
      kpi('上行带宽', fmt(mbps, 1), 'Mbit/s', '速率 × 报文字节 × 8（未计 TCP/TLS 开销）')
      kpi('心跳报文', fmt(ping), '个/秒', ping ? '在线数 ÷ Keep Alive' : '上报间隔小于 Keep Alive，业务报文已起到保活作用')
      kpi('每日明细行数', fmt(rows / 1e8, 2), '亿行', '速率 × 86400')
      kpi('数仓每日新增', fmt(rawTb / st.ratio, 2), 'TB', '行数 × 行大小 ÷ 压缩比（压缩前 ' + fmt(rawTb, 2) + ' TB）')
      kpi('Kafka 磁盘', fmt(kafkaTb, 2), 'TB', '速率 × 报文字节 × 保留天数 × 副本数')
      kpi('全量重连 60 秒恢复需要', fmt(online / 60), '连接/秒', '在线数 ÷ 可接受的恢复时间')
    }
    const num = function (label, key, min, max, step) {
      return field(label, h('input', { type: 'number', min: String(min), max: String(max), step: String(step), value: String(st[key]), style: 'width:132px',
        oninput: function () { st[key] = Math.min(max, Math.max(min, +this.value || min)); draw() } }))
    }
    root.appendChild(head('互动', '容量估算器', '填入业务模型，得到各层的量级。这里只有算术，不含任何性能数据；机器规格要拿这些数字去压测得出。'))
    root.appendChild(h('div', { class: 'w-body' }, [
      h('div', { class: 'w-row' }, [num('车辆总数', 'vehicles', 1000, 50000000, 1000), num('在线率 %', 'online', 1, 100, 1), num('上报间隔（秒）', 'interval', 0.1, 600, 0.1),
        num('平均报文字节', 'bytes', 20, 100000, 10), num('Keep Alive（秒）', 'keepalive', 5, 1200, 5)]),
      h('div', { class: 'w-row' }, [num('数仓每行字节', 'rowBytes', 20, 5000, 10), num('列存压缩比', 'ratio', 1, 30, 0.5), num('Kafka 保留天数', 'retainDays', 1, 30, 1), num('Kafka 副本数', 'replicas', 1, 5, 1)]),
      kpis,
      h('div', { class: 'w-note', text: '稳态流量往往不是最先遇到的瓶颈。最后一格的「建连速率」、离线会话的内存占用、主题与订阅数量，都要单独评估。' })]))
    draw()
  }

  const MOUNT = { 'packet-builder': mountPacketBuilder, 'qos-sim': mountQos, 'topic-matcher': mountTopicMatcher, 'arch-explorer': mountArch,
    'backoff-sim': mountBackoff, 'capacity-calc': mountCapacity }
  document.querySelectorAll('.widget[data-widget]').forEach(function (el) {
    const fn = MOUNT[el.dataset.widget]
    if (!fn) return
    try { fn(el) } catch (err) { el.textContent = '交互组件加载失败：' + err.message }
  })
})()
