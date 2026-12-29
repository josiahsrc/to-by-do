const TAG = /(\\*)(<\/?[bi]>)/g
const BIT = { b: 1, i: 2 }
const DEEPEST = 5
const listed = (line) => line.kind === 'bullet' || line.kind === 'todo'
const plain = (text = '', marks = '0'.repeat(text.length)) => ({ kind: 'text', depth: 0, done: false, text, marks })
const picture = (src) => ({ ...plain(), kind: 'image', src })

function readInline(source) {
  let text = '', marks = '', bits = 0, from = 0
  const add = (part) => { text += part; marks += String(bits).repeat(part.length) }
  for (const { 0: all, 1: slashes, 2: tag, index } of source.matchAll(TAG)) {
    add(source.slice(from, index) + '\\'.repeat(slashes.length >> 1))
    if (slashes.length % 2) add(tag)
    else if (tag[1] === '/') bits &= ~BIT[tag[2]]
    else bits |= BIT[tag[1]]
    from = index + all.length
  }
  add(source.slice(from))
  return { text, marks }
}
function runsOf({ text, marks }) {
  const runs = []
  for (let i = 0; i < text.length; i++) {
    if (runs.at(-1)?.bits === +marks[i]) runs.at(-1).text += text[i]
    else runs.push({ bits: +marks[i], text: text[i] })
  }
  return runs
}
function writeInline(line) {
  return runsOf(line).map(({ bits, text }, i, runs) => {
    let safe = text.replace(TAG, '$1$1\\$2')
    if (bits || runs[i + 1]) safe = safe.replace(/\\+$/, '$&$&')
    if (bits & 2) safe = `<i>${safe}</i>`
    return bits & 1 ? `<b>${safe}</b>` : safe
  }).join('')
}

function readNotes(source) {
  return settleLines(source.split('\n').map((row) => {
    const image = row.match(/^!\[\]\(([^)\s]+)\)$/)
    if (image) return picture(image[1])
    const [, indent, box, rest] = row.match(/^( *)- (?:\[([ xX])\](?: |$))?(.*)$/) || []
    if (indent === undefined) return plain(...Object.values(readInline(row.replace(/^\\(?=\\*(?: *- |!\[\]\())/, ''))))
    return {
      ...readInline(rest.replace(/^\\(?=\\*\[[ xX]\](?: |$))/, '')),
      kind: box ? 'todo' : 'bullet',
      depth: indent.length >> 1,
      done: /x/i.test(box),
    }
  }))
}
function writeNotes(lines) {
  return lines.map((line) => {
    if (line.kind === 'image') return `![](${line.src})`
    const text = writeInline(line)
    if (!listed(line)) return text.replace(/^(?=\\*(?: *- |!\[\]\())/, '\\')
    const start = '  '.repeat(line.depth) + '- '
    if (line.kind === 'todo') return `${start}[${line.done ? 'x' : ' '}] ${text}`
    return start + text.replace(/^(?=\\*\[[ xX]\](?: |$))/, '\\')
  }).join('\n')
}
function settleLines(lines) {
  let room = 0
  lines.forEach((line) => {
    line.depth = listed(line) ? Math.min(line.depth, room, DEEPEST) : 0
    room = listed(line) ? line.depth + 1 : 0
  })
  if (!lines.length || lines.at(-1).kind === 'image') lines.push(plain())
  return lines
}
function trimNotes(source) {
  const lines = readNotes(source)
  while (lines.length && lines.at(-1).kind !== 'image' && !lines.at(-1).text.trim()) lines.pop()
  return writeNotes(lines)
}

function drawLine(line, picked) {
  const el = document.createElement('div')
  el.className = 'line'
  el.dataset.kind = line.kind
  if (line.kind === 'image') {
    const img = document.createElement('img')
    img.src = store.image(line.src)
    img.dataset.src = line.src
    img.alt = ''
    img.draggable = false
    el.contentEditable = 'false'
    if (picked) el.dataset.picked = ''
    el.append(img)
    return el
  }
  if (line.depth) el.dataset.depth = line.depth
  if (line.done) el.dataset.done = ''
  for (const { bits, text } of runsOf(line)) {
    let node = document.createTextNode(text)
    for (const tag of ['i', 'b']) if (bits & BIT[tag]) { const wrap = document.createElement(tag); wrap.append(node); node = wrap }
    el.append(node)
  }
  if (!line.text) el.append(document.createElement('br'))
  return el
}
function drawNotes(root, lines, picked = -1) {
  lines.forEach((line, i) => {
    const want = drawLine(line, i === picked)
    const have = root.childNodes[i]
    if (!have) root.append(want)
    else if (have.outerHTML !== want.outerHTML) have.replaceWith(want)
  })
  while (root.childNodes.length > lines.length) root.lastChild.remove()
  root.classList.toggle('blank', lines.length === 1 && lines[0].kind === 'text' && !lines[0].text)
}
function showNotes(root, source) {
  if (root.source === source) return
  root.source = source
  drawNotes(root, readNotes(source))
}

function scanLine(el) {
  if (el.dataset?.kind === 'image') return picture(el.querySelector('img').dataset.src)
  let text = '', marks = ''
  const walk = (node, bits) => {
    if (node.nodeType === 3) {
      const part = node.data.replace(/\u00a0/g, ' ').replace(/\n/g, '')
      text += part
      marks += String(bits).repeat(part.length)
    }
    const own = { B: 1, STRONG: 1, I: 2, EM: 2 }[node.nodeName] || 0
    node.childNodes.forEach((child) => walk(child, bits | own))
  }
  walk(el, 0)
  const { kind = 'text', depth = 0, done } = el.dataset || {}
  return { kind, depth: +depth, done: done !== undefined, text, marks }
}

function linesFromPage(html) {
  const lines = []
  let line = null
  const flush = () => { if (line && (line.text.trim() || listed(line))) lines.push(line); line = null }
  const walk = (node, bits, depth) => {
    if (node.nodeType === 3) {
      const text = node.data.replace(/\s+/g, ' ')
      const part = line?.text && !line.text.endsWith(' ') ? text : text.trimStart()
      if (!part) return
      line ||= plain()
      line.text += part
      line.marks += String(bits).repeat(part.length)
      return
    }
    if (node.nodeType !== 1 || /^(SCRIPT|STYLE|HEAD|TITLE)$/.test(node.nodeName)) return
    if (node.nodeName === 'BR') { flush(); return }
    if (node.nodeName === 'INPUT') {
      if (node.type === 'checkbox' && line) { line.kind = 'todo'; line.done = node.hasAttribute('checked') }
      return
    }
    const block = /^(P|DIV|LI|UL|OL|H[1-6]|TR|BLOCKQUOTE|PRE|SECTION|ARTICLE|TABLE)$/.test(node.nodeName)
    const inItem = node.nodeName !== 'LI' && node.parentNode.nodeName === 'LI' && line && !line.text
    if (block && !inItem) flush()
    if (node.nodeName === 'LI') {
      const box = node.getAttribute('role') === 'checkbox'
      line = { ...plain(), kind: box ? 'todo' : 'bullet', depth: Math.max(0, depth - 1), done: box && node.getAttribute('aria-checked') === 'true' }
    }
    const { fontWeight, fontStyle } = node.style || {}
    if (/^(B|STRONG)$/.test(node.nodeName) || +fontWeight >= 600 || fontWeight === 'bold') bits |= 1
    if (/^(I|EM)$/.test(node.nodeName) || fontStyle === 'italic') bits |= 2
    if (fontWeight === 'normal' || +fontWeight === 400) bits &= ~1
    const inner = /^(UL|OL)$/.test(node.nodeName) ? depth + 1 : depth
    node.childNodes.forEach((child) => walk(child, bits, inner))
    if (block) flush()
  }
  walk(new DOMParser().parseFromString(html, 'text/html').body, 0, 0)
  flush()
  return lines.map((l) => { const text = l.text.trimEnd(); return { ...l, text, marks: l.marks.slice(0, text.length) } })
}
const linesFromText = (text) => readNotes(text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').replace(/^([ \t]*)[*\u2022\u25e6\u25aa][ \t]+/gm, '$1- ').replace(/^(\t+)(?=- )/gm, (tabs) => '  '.repeat(tabs.length)))

function caretNear(el, x, y) {
  const box = el.getBoundingClientRect()
  const range = document.caretRangeFromPoint(clamp(x, box.left + 1, box.right - 1), clamp(y, box.top + 2, box.bottom - 2))
  return range && el.contains(range.startContainer) ? [range.startContainer, range.startOffset] : [el, el.childNodes.length]
}

function editNotes(root, { changed, addImages }) {
  const listeners = new AbortController()
  const on = (target, name, fn) => target.addEventListener(name, fn, { signal: listeners.signal })
  let lines = readNotes(root.source)
  let picked = -1
  let ink = null
  let composing = false
  let last = { anchor: { line: lines.length - 1, at: lines.at(-1).text.length } }
  last.focus = last.anchor
  let history = [{ source: writeNotes(lines), caret: last }]
  let now = 0

  root.contentEditable = 'true'
  drawNotes(root, lines)

  const inside = () => root.contains(getSelection().focusNode)
  function pointOf(node, offset) {
    if (node === root) {
      if (offset < root.childNodes.length) return { line: offset, at: 0 }
      return { line: lines.length - 1, at: lines.at(-1).text.length }
    }
    let el = node
    while (el.parentNode !== root) el = el.parentNode
    const line = [...root.childNodes].indexOf(el)
    if (el.dataset?.kind === 'image') return { line, at: 0 }
    const before = document.createRange()
    before.setStart(el, 0)
    before.setEnd(node, offset)
    return { line, at: before.toString().length }
  }
  function caret() {
    const s = getSelection()
    if (inside() && root.contains(s.anchorNode)) last = { anchor: pointOf(s.anchorNode, s.anchorOffset), focus: pointOf(s.focusNode, s.focusOffset) }
    return last
  }
  function span() {
    const { anchor, focus } = caret()
    const flip = anchor.line > focus.line || (anchor.line === focus.line && anchor.at > focus.at)
    return flip ? { from: focus, to: anchor } : { from: anchor, to: focus }
  }
  const same = ({ from, to }) => from.line === to.line && from.at === to.at
  function spotOf({ line, at }) {
    const el = root.childNodes[line]
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    let left = at, node
    while ((node = texts.nextNode())) {
      if (left <= node.length) return [node, left]
      left -= node.length
    }
    return [el, 0]
  }
  function place(anchor, focus = anchor) {
    last = { anchor, focus }
    root.focus({ preventScroll: true })
    getSelection().setBaseAndExtent(...spotOf(anchor), ...spotOf(focus))
    root.childNodes[focus.line].scrollIntoView({ block: 'nearest' })
  }

  function pointNear(x, y) {
    const boxes = [...root.childNodes].map((el) => el.getBoundingClientRect())
    let line = boxes.findIndex((box) => y < box.bottom)
    if (line < 0) line = lines.length - 1
    if (lines[line].kind !== 'image') return pointOf(...caretNear(root.childNodes[line], x, y))
    if (lines[line + 1].kind !== 'image') return { line: line + 1, at: 0 }
    if (line && lines[line - 1].kind !== 'image') return { line: line - 1, at: lines[line - 1].text.length }
    return { line, at: 0 }
  }
  function reach(e) {
    const focus = pointNear(e.clientX, e.clientY)
    if (lines[focus.line].kind === 'image') return pick(focus.line)
    if (picked >= 0) pick(-1)
    const anchor = e.shiftKey ? caret().anchor : focus
    place(anchor, focus)
    const drag = new AbortController()
    const follow = (name, fn) => addEventListener(name, fn, { signal: AbortSignal.any([drag.signal, listeners.signal]) })
    follow('mousemove', (ev) => ev.buttons & 1 ? place(anchor, pointNear(ev.clientX, ev.clientY)) : drag.abort())
    follow('mouseup', () => drag.abort())
  }

  function record(kind) {
    const source = writeNotes(lines)
    const entry = { source, caret: last, kind, time: Date.now() }
    if (source === history[now].source) history[now].caret = last
    else if (kind === 'type' && history[now].kind === 'type' && entry.time - history[now].time < 700) history[now] = entry
    else history = [...history.slice(0, now + 1), entry]
    if (history.length > 200) history.shift()
    now = history.length - 1
    root.source = source
    changed(source)
  }
  function apply(anchor, focus = anchor, kind = 'edit') {
    settleLines(lines)
    picked = -1
    drawNotes(root, lines)
    place(anchor, focus)
    record(kind)
    ink = null
    light()
  }
  function travel(step) {
    if (!history[now + step]) return
    now += step
    lines = readNotes(history[now].source)
    picked = -1
    drawNotes(root, lines)
    place(history[now].caret.anchor, history[now].caret.focus)
    root.source = history[now].source
    changed(root.source)
    light()
  }

  const part = (line, from, to) => ({ ...line, text: line.text.slice(from, to), marks: line.marks.slice(from, to) })
  const join = (a, b) => ({ ...a, text: a.text + b.text, marks: a.marks + b.marks })
  function cut({ from, to }) {
    const a = lines[from.line], b = lines[to.line]
    const head = a.kind === 'image' ? plain() : part(a, 0, from.at)
    lines.splice(from.line, to.line - from.line + 1, join(head, part(b, to.at)))
    return { line: from.line, at: head.text.length }
  }
  const clear = () => { const s = span(); return same(s) ? s.from : cut(s) }
  function insert(fresh, at) {
    const here = lines[at.line]
    if (here.kind === 'image') { lines.splice(at.line + 1, 0, ...fresh); return { line: at.line + fresh.length, at: fresh.at(-1).text.length } }
    const head = part(here, 0, at.at), tail = part(here, at.at)
    const out = [...fresh]
    if (out[0].kind === 'text') out[0] = join(head, out[0])
    else if (head.text) out.unshift(head)
    const spot = { line: at.line + out.length - 1, at: out.at(-1).text.length }
    if (out.at(-1).kind !== 'image') out.push(join(out.pop(), tail))
    else { out.push({ ...tail, kind: 'text', done: false }); spot.line++; spot.at = 0 }
    lines.splice(at.line, 1, ...out)
    return spot
  }
  function write(text, bits) {
    const at = clear()
    const line = lines[at.line]
    if (line.kind === 'image') return insert([plain(text)], at)
    const own = bits ?? +(line.marks[at.at - 1] ?? line.marks[at.at] ?? 0)
    lines[at.line] = join(join(part(line, 0, at.at), plain(text, String(own).repeat(text.length))), part(line, at.at))
    return { line: at.line, at: at.at + text.length }
  }

  function enter() {
    const at = clear()
    const line = lines[at.line]
    if (line.kind === 'image') { lines.splice(at.line + 1, 0, plain()); return apply({ line: at.line + 1, at: 0 }) }
    if (listed(line) && !line.text) return less(at.line, at)
    const head = part(line, 0, at.at), tail = part(line, at.at)
    if (at.at) tail.done = false
    else head.done = false
    lines.splice(at.line, 1, head, tail)
    apply({ line: at.line + 1, at: 0 })
  }
  function less(i, at) {
    if (lines[i].depth) shift(-1, i, i)
    else Object.assign(lines[i], { kind: 'text', done: false })
    apply(at)
  }
  function shift(by, from, to) {
    let end = to
    while (lines[end + 1] && listed(lines[end + 1]) && lines[end + 1].depth > lines[to].depth) end++
    for (let i = from; i <= end; i++) if (listed(lines[i])) lines[i].depth = Math.max(0, lines[i].depth + by)
  }
  function removeAt(i) {
    lines.splice(i, 1)
    settleLines(lines)
    const line = Math.min(i, lines.length - 1)
    apply({ line, at: 0 })
  }
  function backward(at) {
    const line = lines[at.line]
    if (line.kind === 'image') return removeAt(at.line)
    if (listed(line)) return less(at.line, at)
    if (!at.line) return
    if (lines[at.line - 1].kind === 'image') { lines.splice(at.line - 1, 1); return apply({ line: at.line - 1, at: 0 }) }
    apply(cut({ from: { line: at.line - 1, at: lines[at.line - 1].text.length }, to: at }))
  }
  function forward(at) {
    if (lines[at.line].kind === 'image') return removeAt(at.line)
    const next = lines[at.line + 1]
    if (!next) return
    if (next.kind === 'image') lines.splice(at.line + 1, 1)
    else cut({ from: at, to: { line: at.line + 1, at: 0 } })
    apply(at)
  }

  function shorthand() {
    const { from, to } = span()
    const line = lines[from.line]
    if (!same({ from, to }) || line.kind === 'image') return
    const before = line.text.slice(0, from.at)
    const start = before.match(/^(?:([-*])|\[([ xX]?)\]) $/)
    if (start && (line.kind === 'text' || (line.kind === 'bullet' && !start[1]))) {
      lines[from.line] = { ...part(line, from.at), kind: start[1] ? 'bullet' : 'todo', done: /x/i.test(start[2]) }
      return apply({ line: from.line, at: 0 })
    }
    const wrap = before.match(/(?<![*\w])(\*\*?)([^*\s]|[^*\s][^*]*[^*\s])\1$/)
    if (!wrap) return
    const begin = wrap.index, size = wrap[1].length, end = begin + size + wrap[2].length
    const middle = part(line, begin + size, end)
    middle.marks = [...middle.marks].map((m) => m | (size === 2 ? 1 : 2)).join('')
    lines[from.line] = join(join(part(line, 0, begin), middle), part(line, from.at))
    apply({ line: from.line, at: end - size })
    ink = 0
  }

  function sync(kind) {
    lines = [...root.childNodes].map(scanLine)
    const spot = caret()
    settleLines(lines)
    const drawn = root.innerHTML
    drawNotes(root, lines)
    if (root.innerHTML !== drawn) place(spot.anchor, spot.focus)
    else root.childNodes[spot.focus.line].scrollIntoView({ block: 'nearest' })
    picked = -1
    record(kind)
    light()
  }

  function setKind(kind) {
    const { from, to } = span()
    const mine = lines.slice(from.line, to.line + 1).filter((line) => line.kind !== 'image')
    const off = mine.every((line) => line.kind === kind)
    mine.forEach((line) => Object.assign(line, { kind: off ? 'text' : kind, done: false }))
    apply(last.anchor, last.focus)
  }
  function covered({ from, to }) {
    return lines.slice(from.line, to.line + 1).map((line, i, all) => [line, i ? 0 : from.at, i === all.length - 1 ? to.at : line.text.length])
  }
  function inkNow() {
    const s = span()
    if (same(s)) return ink ?? +(lines[s.from.line].marks[s.from.at - 1] ?? lines[s.from.line].marks[s.from.at] ?? 0)
    return [...covered(s).map(([line, a, b]) => line.marks.slice(a, b)).join('')].reduce((all, m) => all & m, 3)
  }
  function setInk(bit) {
    const s = span()
    const next = inkNow() ^ bit
    if (same(s)) { root.focus({ preventScroll: true }); ink = next; light(); return }
    for (const [line, a, b] of covered(s)) line.marks = [...line.marks].map((m, i) => i >= a && i < b ? (next & bit ? m | bit : m & ~bit) : m).join('')
    apply(last.anchor, last.focus)
  }
  const tools = root.closest('.sheet').querySelector('.tools')
  function light() {
    const { from } = span()
    const bits = inkNow()
    const state = { bullet: lines[from.line]?.kind === 'bullet', todo: lines[from.line]?.kind === 'todo', bold: !!(bits & 1), italic: !!(bits & 2) }
    const live = document.activeElement === root
    for (const [name, lit] of Object.entries(state)) tools.querySelector(`[data-do="${name}"]`).setAttribute('aria-pressed', live && lit)
  }
  function pick(i) {
    picked = i
    drawNotes(root, lines, picked)
    if (i >= 0) { last = { anchor: { line: i, at: 0 }, focus: { line: i, at: 0 } }; root.focus({ preventScroll: true }); getSelection().removeAllRanges() }
  }

  on(root, 'beforeinput', (e) => {
    const { inputType: type } = e
    if (composing || e.isComposing) return
    const s = span()
    const wide = s.from.line !== s.to.line
    const image = lines[s.from.line].kind === 'image'
    const stop = (fn) => { e.preventDefault(); fn?.() }
    if (type === 'insertParagraph' || type === 'insertLineBreak') return stop(enter)
    if (type === 'historyUndo') return stop(() => travel(-1))
    if (type === 'historyRedo') return stop(() => travel(1))
    if (type.startsWith('format') || /^(insertFrom(Paste|Drop)|deleteBy(Cut|Drag))/.test(type)) return stop()
    if (type.startsWith('delete')) {
      if (!same(s)) return wide || image ? stop(() => apply(cut(s))) : undefined
      if (/Backward$/.test(type) && (!s.from.at || image)) return stop(() => backward(s.from))
      if (/Forward$/.test(type) && (image || s.from.at === lines[s.from.line].text.length)) return stop(() => forward(s.from))
      return
    }
    if (type === 'insertText' && e.data != null && (wide || image || ink !== null)) stop(() => { apply(write(e.data, ink), undefined, 'type'); shorthand() })
  })
  on(root, 'compositionstart', () => {
    const s = span()
    if (s.from.line !== s.to.line) apply(cut(s))
    composing = true
  })
  on(root, 'compositionend', () => { composing = false; ink = null; sync('type') })
  on(root, 'input', (e) => {
    if (composing || e.isComposing) return
    sync(e.inputType === 'insertText' ? 'type' : 'erase')
    if (e.inputType === 'insertText') shorthand()
  })
  on(root, 'keydown', (e) => {
    if (e.isComposing) return
    const key = e.key.toLowerCase()
    const stop = (fn) => { e.preventDefault(); fn() }
    if (picked >= 0) {
      if (key === 'backspace' || key === 'delete') return stop(() => removeAt(picked))
      if (key === 'enter' && !command(e)) return stop(() => { const line = picked ? picked + 1 : 0; lines.splice(line, 0, plain()); apply({ line, at: 0 }) })
      if (key === 'arrowup' || key === 'arrowleft') return stop(() => { const line = Math.max(0, picked - 1); pick(-1); if (lines[line].kind === 'image') pick(line); else place({ line, at: lines[line].text.length }) })
      if (key === 'arrowdown' || key === 'arrowright') return stop(() => { const line = picked + 1; pick(-1); if (lines[line].kind === 'image') pick(line); else place({ line, at: 0 }) })
    }
    if (command(e) && !e.shiftKey && !e.altKey && (key === 'b' || key === 'i')) return stop(() => setInk(key === 'b' ? 1 : 2))
    if (key === 'tab' && !command(e) && !e.altKey) {
      const { from, to } = span()
      if (lines.slice(from.line, to.line + 1).some(listed)) stop(() => { shift(e.shiftKey ? -1 : 1, from.line, to.line); apply(last.anchor, last.focus) })
    }
  })
  on(root, 'mousedown', (e) => {
    const el = e.target.closest('.line')
    const i = [...root.childNodes].indexOf(el)
    if (picked >= 0 && picked !== i) pick(-1)
    if (!el || e.button) return
    if (el.dataset.kind === 'image') { e.preventDefault(); e.target === el ? reach(e) : pick(i); return }
    if (el.dataset.kind !== 'todo' || e.clientX - el.getBoundingClientRect().left > parseFloat(getComputedStyle(el).paddingLeft)) return
    e.preventDefault()
    const spot = caret()
    const live = document.activeElement === root
    lines[i].done = !lines[i].done
    if (live) apply(spot.anchor, spot.focus)
    else { drawNotes(root, lines); record('edit') }
  })
  on(root, 'dragstart', (e) => e.preventDefault())
  on(root, 'paste', (e) => {
    const text = e.clipboardData.getData('text/plain')
    const html = e.clipboardData.getData('text/html')
    if ((!text.trim() && e.clipboardData.files.length) || (!text && !html)) return
    e.preventDefault()
    const fresh = html && !html.includes('data-to-by-do') ? linesFromPage(html) : linesFromText(text)
    if (fresh.length) apply(insert(fresh, clear()))
  })
  const copy = (e) => {
    const s = span()
    if (same(s) && picked < 0) return false
    const chosen = picked >= 0 ? [lines[picked]] : covered(s).map(([line, a, b]) => line.kind === 'image' ? line : part(line, a, b))
    if (chosen.length === 1 && chosen[0].kind !== 'image') chosen[0] = { ...chosen[0], kind: 'text', depth: 0 }
    e.preventDefault()
    e.clipboardData.setData('text/plain', writeNotes(chosen))
    const page = document.createElement('div')
    page.dataset.toByDo = ''
    chosen.filter((line) => line.kind !== 'image').forEach((line) => { const el = drawLine(line); const row = document.createElement(listed(line) ? 'li' : 'p'); row.append(...el.childNodes); page.append(row) })
    e.clipboardData.setData('text/html', page.outerHTML)
    return true
  }
  on(root, 'copy', copy)
  on(root, 'cut', (e) => { if (copy(e)) picked >= 0 ? removeAt(picked) : apply(cut(span())) })
  on(root, 'blur', () => { if (picked >= 0) pick(-1); light() })
  on(root, 'focus', light)
  on(document, 'selectionchange', () => {
    if (!inside() || composing) return
    const was = last
    caret()
    if (was.focus.line !== last.focus.line || was.focus.at !== last.focus.at) ink = null
    light()
  })

  return {
    focused: () => document.activeElement === root,
    reach,
    begin() {
      if (lines[0].kind === 'text' && !lines[0].text) return place({ line: 0, at: 0 })
      lines.unshift(plain())
      apply({ line: 0, at: 0 })
    },
    undo: () => travel(-1),
    redo: () => travel(1),
    act(name) {
      if (name === 'image') return addImages()
      if (name === 'bullet' || name === 'todo') setKind(name)
      else setInk(name === 'bold' ? 1 : 2)
    },
    insertImages(sources) {
      apply(insert(sources.map(picture), clear()))
    },
    stop() {
      listeners.abort()
      root.removeAttribute('contenteditable')
      root.blur()
      drawNotes(root, lines)
      for (const button of tools.children) button.removeAttribute('aria-pressed')
    },
  }
}
