const $ = (id) => document.getElementById(id)
const PLACES = ['Important, due soon', 'Not important, due soon', 'Important, due later', 'Not important, due later']
const mac = /Mac/.test(navigator.platform)
const linux = /Linux/.test(navigator.platform)
const command = (e) => mac ? e.metaKey : e.ctrlKey
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const uid = () => Math.random().toString(36).slice(2, 10)

function spring(stiffness, damping) {
  const points = [0]
  let x = 0, v = 0, frames = 0
  while (frames < 120) {
    for (let i = 0; i < 8; i++) {
      v += (stiffness * (1 - x) - damping * v) / 480
      x += v / 480
    }
    points.push(+x.toFixed(4))
    frames++
    if (Math.abs(1 - x) < 0.0015 && Math.abs(v) < 0.02) break
  }
  points.push(1)
  return { easing: `linear(${points.join(',')})`, duration: calm ? 1 : Math.round((frames + 1) * 1000 / 60) }
}
const SNAP = spring(420, 34)
const BOUNCE = spring(480, 21)
const SOFT = spring(210, 23)
const GLIDE = spring(260, 32)
const ZOOM = spring(1000, 62)
const root = document.documentElement
root.classList.toggle('titled', store.menu && !mac)
root.style.setProperty('--spring', SNAP.easing)
root.style.setProperty('--spring-ms', SNAP.duration + 'ms')
root.style.setProperty('--bounce', BOUNCE.easing)
root.style.setProperty('--bounce-ms', BOUNCE.duration + 'ms')

const blank = () => ({ current: { id: uid(), startedAt: Date.now(), items: [] }, archive: [] })

let doc = blank()
let viewing = null
let openId = null
let openSnapshot = null
let sheet = null
let menu = null
let pen = null
let undoStack = []
let redoStack = []
let sift = null
let drag = null
let grown = null
const nodes = new Map()
const panes = [...document.querySelectorAll('.pane')].sort((a, b) => a.dataset.q - b.dataset.q)
const lists = []

const titlesIn = (text) => text.split('\n').map((t) => t.replace(/^\s*([-*•]\s+)?/, '').trim()).filter(Boolean)
const newItem = (q, title, notes = '') => ({ id: uid(), q, title, notes, done: false })
function finished() {
  const typed = lists.flatMap((list, q) => titlesIn(list.querySelector('input').value).map((title) => newItem(q, title)))
  const kept = doc.current.items.filter((it) => !sift?.removed.includes(it.id))
  return { ...doc, current: { ...doc.current, items: [...kept, ...typed] } }
}
const save = () => store.save(finished())
const matrix = () => (viewing && doc.archive.find((m) => m.id === viewing)) || doc.current
const find = (id) => matrix().items.find((it) => it.id === id)
const ordered = (m, q) => {
  const mine = m.items.filter((it) => it.q === q)
  return m === doc.current ? mine : doneLast(mine)
}
const doneLast = (list) => [...list.filter((it) => !it.done), ...list.filter((it) => it.done)]

let hovered = null
let tidyTimer
function tidySoon(wait = 140) {
  clearTimeout(tidyTimer)
  tidyTimer = setTimeout(tidy, wait)
}
function tidy() {
  if (drag || sift) return
  const busy = openId && !viewing ? find(openId)?.q : null
  const next = [0, 1, 2, 3].flatMap((q) => {
    const mine = doc.current.items.filter((it) => it.q === q)
    return q === hovered || q === busy ? mine : doneLast(mine)
  })
  const moved = [0, 1, 2, 3].some((q) => {
    const was = doc.current.items.filter((it) => it.q === q)
    return next.filter((it) => it.q === q).some((it, i) => it !== was[i])
  })
  if (!moved) return
  doc.current.items = next
  save()
  if (!viewing) render()
}

function remember(snapshot = JSON.stringify(doc)) {
  undoStack.push(snapshot)
  if (undoStack.length > 200) undoStack.shift()
  redoStack = []
}
function change(fn) {
  remember()
  fn()
  save()
  render()
}

function buildPanes() {
  panes.forEach((pane, q) => {
    pane.innerHTML = `<div class="list scroller"><label class="add"><svg viewBox="0 0 18 18"><path d="M9 4.5v9M4.5 9h9"/></svg><input placeholder="Add" aria-label="Add to ${PLACES[q]}" autocomplete="off" spellcheck="true"></label></div>
      <div class="hints up"><button class="hint above"><svg viewBox="0 0 12 12"><path d="M3 7.5 6 4.5l3 3"/></svg><span><b></b> more</span></button></div>
      <div class="hints"><button class="hint below"><svg viewBox="0 0 12 12"><path d="M3 4.5 6 7.5l3-3"/></svg><span><b></b> more</span></button><button class="hint less"><svg viewBox="0 0 12 12"><path d="M3 2.2 6 4.7l3-2.5M3 9.8 6 7.3l3 2.5"/></svg>Show less</button></div>`
    const list = pane.firstElementChild
    lists[q] = list
    pane.querySelector('.above').addEventListener('click', () => reveal(q, 0))
    pane.querySelector('.below').addEventListener('click', () => reveal(q, list.scrollHeight))
    pane.querySelector('.less').addEventListener('click', () => grow(null))
    list.addEventListener('scroll', () => tally(q), { passive: true })
    sizes.observe(list)
    const input = list.querySelector('input')
    const take = () => { const text = input.value; input.value = ''; return text }
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) addItems(q, take())
      if (e.key === 'Escape') { take(); save(); input.blur() }
    })
    input.addEventListener('input', save)
    input.addEventListener('focus', () => yieldTo(q))
    input.addEventListener('blur', () => addItems(q, take()))
    input.addEventListener('paste', (e) => {
      const text = e.clipboardData.getData('text')
      if (!/\n/.test(text.trim())) return
      e.preventDefault()
      addItems(q, take() + text)
    })
    pane.addEventListener('pointerenter', () => { hovered = q })
    pane.addEventListener('pointerleave', () => { if (hovered === q) hovered = null; tidySoon() })
    list.addEventListener('click', (e) => { if (e.target === list && !viewing) input.focus() })
  })
}

let measuring = false
const sizes = new ResizeObserver(() => measure())
function measure() {
  if (measuring) return
  measuring = true
  requestAnimationFrame(() => {
    measuring = false
    fit()
    for (let q = 0; q < 4; q++) tally(q)
  })
}
const SLIVER = 112
function fit() {
  const room = panes[0].offsetHeight + panes[2].offsetHeight
  let share = 0.5
  if (grown !== null) {
    const list = lists[grown]
    const last = viewing ? [...list.querySelectorAll('.item')].pop() : list.querySelector('.add')
    const need = last ? last.offsetTop + last.offsetHeight + 44 : 0
    if (need - 36 <= room / 2) grown = null
    else share = Math.max(0.5, Math.min(need, room - SLIVER) / room)
  }
  const top = grown === null || grown < 2 ? share : 1 - share
  $('board').style.gridTemplateRows = `42px ${(top * 100).toFixed(2)}fr ${(100 - top * 100).toFixed(2)}fr`
  panes.forEach((pane, q) => {
    pane.classList.toggle('grown', q === grown)
    pane.querySelector('.less').classList.toggle('on', q === grown)
  })
}
function grow(q) {
  grown = q
  fit()
  measure()
}
function reveal(q, end) {
  if (grown === q) lists[q].scrollTo({ top: end, behavior: calm ? 'auto' : 'smooth' })
  else grow(q)
}
function yieldTo(q) {
  if (grown !== null && grown >> 1 !== q >> 1) grow(null)
}
function tally(q) {
  const list = lists[q]
  const top = list.scrollTop
  const left = Math.max(0, list.scrollHeight - list.clientHeight - top)
  const from = top + Math.min(30, Math.max(0, top))
  const to = top + list.clientHeight - Math.min(30, left)
  let above = 0, below = 0
  for (const el of list.querySelectorAll('.item:not(.leaving)')) {
    const middle = el.offsetTop + el.offsetHeight / 2
    if (middle < from) above++
    else if (middle > to) below++
  }
  hint(panes[q].querySelector('.above'), above)
  hint(panes[q].querySelector('.below'), below)
}
function hint(el, n) {
  const label = el.querySelector('b')
  const was = el.classList.contains('on') ? +label.textContent : 0
  if (was === n) return
  el.classList.toggle('on', n > 0)
  if (!n) return
  label.textContent = n
  if (!was) { pop(el); return }
  label.animate([{ transform: `translateY(${n > was ? 7 : -7}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: calm ? 1 : 170, easing: 'cubic-bezier(.2,.8,.3,1)' })
}

function addItems(q, text) {
  const titles = titlesIn(text)
  if (!titles.length) return
  change(() => doc.current.items.push(...titles.map((title) => newItem(q, title))))
  const add = lists[q].querySelector('.add')
  add.scrollIntoView({ block: 'nearest' })
  setTimeout(() => add.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 120)
}

const TOOLS = [
  ['bullet', 'Bulleted list: type - and a space', '<circle cx="2.6" cy="4.5" r="0.6"/><circle cx="2.6" cy="11.5" r="0.6"/><path d="M6.5 4.5h7.5M6.5 11.5h7.5"/>'],
  ['todo', 'Checkbox: type [] and a space', '<rect x="2.2" y="2.2" width="11.6" height="11.6" rx="3"/><path d="m5.2 8.2 2 2 3.7-4.2"/>'],
  ['bold', `Bold: ${mac ? '\u2318B' : 'Ctrl+B'}`, '<path d="M4.8 3h3.8a2.45 2.45 0 0 1 0 4.9H4.8zM4.8 7.9h4.5a2.55 2.55 0 0 1 0 5.1H4.8z"/>'],
  ['italic', `Italic: ${mac ? '\u2318I' : 'Ctrl+I'}`, '<path d="M6.8 3h4.4M4.8 13h4.4M9.2 3 6.8 13"/>'],
  ['image', 'Image: choose one, or paste it', '<rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2.2"/><circle cx="5.4" cy="6.2" r="1"/><path d="m2.4 11.6 3-2.6 2 1.7 3.2-3.2 3.4 3.3"/>'],
].map(([name, title, art]) => `<button data-do="${name}" title="${title}" aria-label="${title}"><svg viewBox="0 0 16 16">${art}</svg></button>`).join('')

const TRASH = '<svg viewBox="0 0 16 16"><path d="M2.6 4.3h10.8M6 4.3V3.1a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.2M4 4.3l.6 8.2a1.4 1.4 0 0 0 1.4 1.3h4a1.4 1.4 0 0 0 1.4-1.3l.6-8.2M6.7 7v4M9.3 7v4"/></svg>'
const CHECK = '<button class="check" role="checkbox" tabindex="-1"><svg viewBox="0 0 10 10"><path d="M1.8 5.4 4 7.6l4.2-5"/></svg></button>'

function buildItem(it) {
  const el = document.createElement('div')
  el.className = 'item'
  el.tabIndex = 0
  el.dataset.id = it.id
  sizes.observe(el)
  el.innerHTML = `${CHECK}<div class="title"></div><span class="mark"><svg viewBox="0 0 12 9"><path d="M1 1.5h10M1 4.5h10M1 7.5h6"/></svg></span>`
  el.querySelector('.check').addEventListener('click', (e) => { e.stopPropagation(); toggle(it.id) })
  el.addEventListener('pointerdown', (e) => startDrag(e, it.id, el))
  el.addEventListener('click', () => { if (!el.dataset.dragged) open(it.id) })
  el.addEventListener('keydown', (e) => itemKey(e, it.id, el))
  el.addEventListener('contextmenu', (e) => openMenu(e, el, [
    viewing && ['Copy to Current', () => copyToCurrent(it.id)],
    ['Delete', () => remove(it.id), true],
  ]))
  return el
}

function buildSheet(it) {
  const el = document.createElement('article')
  el.className = 'sheet paper'
  el.tabIndex = -1
  el.dataset.q = it.q
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-label', it.title)
  el.innerHTML = `
    <button class="shut" title="Close: Esc" aria-label="Close"><svg viewBox="0 0 16 16"><path d="m4 4 8 8M12 4l-8 8"/></svg></button>
    <div class="page scroller"><div class="lead" data-tauri-drag-region></div><div class="body">${CHECK}<div class="title"></div><div class="notes" data-hint="${viewing ? 'No details' : 'Add details'}"></div></div></div>
    <div class="foot"><div class="tools">${TOOLS}</div><button class="save" title="Save as a PDF in Downloads"><svg viewBox="0 0 16 16"><path d="M8 2.5v7.6M4.8 7.2 8 10.4l3.2-3.2M2.8 13.2h10.4"/></svg>Download</button><button class="drop">${viewing ? 'Copy to Current' : `${TRASH}Delete`}</button></div>`
  const title = el.querySelector('.title')
  showNotes(el.querySelector('.notes'), it.notes)
  paint(el, it)
  el.querySelector('.check').addEventListener('click', () => toggle(it.id))
  el.querySelector('.shut').addEventListener('click', () => putAway(it.id))
  el.querySelector('.save').addEventListener('click', () => download(it.id))
  el.querySelector('.drop').addEventListener('click', () => viewing ? copyToCurrent(it.id) : remove(it.id))
  for (const name of ['.check', '.shut', '.foot']) el.querySelector(name).addEventListener('mousedown', (e) => e.preventDefault())
  el.querySelector('.tools').addEventListener('click', (e) => {
    const name = e.target.closest('button')?.dataset.do
    if (name) pen?.act(name)
  })
  el.querySelector('.page').addEventListener('mousedown', (e) => {
    if (e.button || e.defaultPrevented || !pen || e.target.closest('.title, .notes, .check, .lead')) return
    e.preventDefault()
    if (e.clientY < title.getBoundingClientRect().bottom) {
      title.focus({ preventScroll: true })
      getSelection().collapse(...caretNear(title, e.clientX, e.clientY))
    } else pen.reach(e)
  })
  el.addEventListener('keydown', (e) => sheetKey(e, it.id, title))
  title.addEventListener('input', () => { const live = find(it.id); if (live) { live.title = title.textContent; save() } })
  const receive = (e, data) => {
    if (openId !== it.id || !pen || data.getData('text/plain').trim()) return
    const files = [...data.files].filter((file) => file.type.startsWith('image/'))
    if (files.length) { e.preventDefault(); addImages(it.id, files) }
    else if (linux && e.type === 'paste' && !data.files.length) addImages(it.id, copiedImages())
  }
  el.addEventListener('paste', (e) => receive(e, e.clipboardData))
  el.addEventListener('drop', (e) => receive(e, e.dataTransfer))
  return el
}

function paint(el, it) {
  const title = el.querySelector('.title')
  if (title.textContent !== it.title) title.textContent = it.title
  el.classList.toggle('done', it.done)
  el.classList.toggle('noted', !!it.notes.trim())
  const check = el.querySelector('.check')
  check.setAttribute('aria-checked', it.done)
  check.setAttribute('aria-label', `Done: ${it.title}`)
}

const move = (el, from, to, how) => el.animate([from, to], { duration: how.duration, easing: how.easing })

function render({ still = false } = {}) {
  const m = matrix()
  $('main').classList.toggle('readonly', !!viewing)
  const before = new Map()
  if (!still) for (const [id, el] of nodes) before.set(id, { rect: el.getBoundingClientRect(), list: el.parentElement })
  const live = new Set(m.items.map((it) => it.id))
  for (const [id, el] of nodes) {
    if (live.has(id)) continue
    nodes.delete(id)
    if (still) el.remove()
    else leave(el)
  }
  const fresh = []
  for (let q = 0; q < 4; q++) {
    let cursor = lists[q].firstElementChild
    for (const it of ordered(m, q)) {
      while (cursor && cursor.classList.contains('leaving')) cursor = cursor.nextElementSibling
      let el = nodes.get(it.id)
      if (!el) { el = buildItem(it); nodes.set(it.id, el); fresh.push(el) }
      paint(el, it)
      if (el === cursor) cursor = cursor.nextElementSibling
      else lists[q].insertBefore(el, cursor)
    }
  }
  if (!still) {
    slide(before)
    for (const el of fresh) enter(el)
  }
  renderSidebar()
  measure()
  renderActions()
}
function renderActions() {
  const { items } = doc.current
  $('archive').disabled = !items.length
  $('clean').disabled = !items.some((it) => it.done)
  $('prune').disabled = !items.some((it) => !it.done)
}

function slide(before) {
  const jobs = []
  for (const [id, was] of before) {
    const el = nodes.get(id)
    if (!el || el.classList.contains('held')) continue
    el.getAnimations().filter((a) => a.id === 'slide').forEach((a) => a.cancel())
    const now = el.getBoundingClientRect()
    if (was.list !== el.parentElement) { jobs.push(() => pop(el)); continue }
    const dy = was.rect.top - now.top
    if (Math.abs(dy) > 0.5) jobs.push(() => { move(el, { transform: `translateY(${dy}px)` }, { transform: 'none' }, SNAP).id = 'slide' })
  }
  jobs.forEach((job) => job())
}
const pop = (el) => { el.animate([{ opacity: 0 }, { opacity: 1 }], 120); move(el, { transform: 'scale(0.86)' }, { transform: 'none' }, BOUNCE) }
function enter(el) {
  const h = el.offsetHeight
  move(el, { height: '0px', paddingTop: '0px', paddingBottom: '0px' }, { height: h + 'px' }, SNAP)
  pop(el)
}
function leave(el) {
  el.classList.add('leaving')
  el.style.overflow = 'hidden'
  const h = el.offsetHeight
  el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.9)' }], { duration: 140, fill: 'forwards', easing: 'ease-out' })
  el.animate([{ height: h + 'px' }, { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px' }], { duration: calm ? 1 : 240, delay: 40, fill: 'forwards', easing: 'cubic-bezier(.3,.8,.3,1)' }).onfinish = () => el.remove()
}

const day = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const span = (m) => {
  const a = new Date(m.startedAt), b = new Date(m.archivedAt)
  if (a.toDateString() === b.toDateString()) return day(b)
  return a.getMonth() === b.getMonth() ? `${day(a)} \u2013 ${b.getDate()}` : `${day(a)} \u2013 ${day(b)}`
}
function glyph(m) {
  return `<span class="glyph" aria-hidden="true">${[0, 1, 2, 3].map((q) => {
    const n = m.items.filter((it) => it.q === q).length
    return `<i data-q="${q}" style="--fill:${n ? 0.4 + 0.6 * Math.min(n, 5) / 5 : 0.16}"></i>`
  }).join('')}</span>`
}
function row(m, current) {
  const el = document.createElement('button')
  const done = m.items.filter((it) => it.done).length
  const total = m.items.length
  el.className = current ? 'row now' : 'row'
  el.dataset.id = m.id
  el.setAttribute('aria-current', current ? !viewing : viewing === m.id)
  el.innerHTML = `${glyph(m)}<span><b>${current ? 'Current' : span(m)}</b><small>${total ? `${done} of ${total} done` : 'Empty'}</small></span>`
  el.addEventListener('click', () => show(current ? null : m.id))
  if (!current) el.addEventListener('contextmenu', (e) => openMenu(e, el, [['Delete', () => removeArchived(m), true]]))
  return el
}
function renderSidebar() {
  $('now').replaceChildren(row(doc.current, true))
  $('past').replaceChildren(...doc.archive.map((m) => row(m, false)))
  $('pastTitle').hidden = !doc.archive.length
}

function show(id) {
  if (sift) closeSift()
  close()
  if (viewing === id) return
  viewing = id
  grown = null
  hush()
  render({ still: true })
  lists.forEach((list) => {
    list.scrollTop = 0
    list.animate([{ opacity: 0 }, { opacity: 1 }], 140)
    move(list, { transform: 'scale(0.975)' }, { transform: 'none' }, SNAP)
  })
  if (viewing) sayWhen()
}

let hushTimer
function say(text, undoable = false, brief = undoable) {
  clearTimeout(hushTimer)
  $('say').innerHTML = `<span></span>${undoable ? `<button>Undo<kbd>${mac ? '\u2318Z' : 'Ctrl+Z'}</kbd></button>` : ''}`
  $('say').firstChild.textContent = text
  $('say').querySelector('button')?.addEventListener('click', undo)
  $('say').classList.add('on')
  if (brief) hushTimer = setTimeout(() => viewing ? sayWhen() : hush(), 9000)
}
const sayWhen = () => say(`Archived ${day(matrix().archivedAt)}`)
const hush = () => $('say').classList.remove('on')
const items = (n) => `${n} item${n === 1 ? '' : 's'}`

function open(id) {
  if (openId === id) return
  close()
  openId = id
  openSnapshot = JSON.stringify(doc)
  sheet = buildSheet(find(id))
  $('main').append(sheet)
  sheet.querySelector('.tools').after($('say'))
  if (viewing) sheet.focus({ preventScroll: true })
  else {
    const title = sheet.querySelector('.title')
    title.setAttribute('contenteditable', 'plaintext-only')
    pen = editNotes(sheet.querySelector('.notes'), {
      changed: (source) => { const live = find(id); if (live) { live.notes = source; save() } },
      addImages: () => chooseImages(id),
    })
    title.focus({ preventScroll: true })
    getSelection().selectAllChildren(title)
    getSelection().collapseToEnd()
  }
  cover(true)
  morph(sheet, nodes.get(id), true)
}
function close() {
  if (!openId) return
  const id = openId
  const page = sheet
  openId = null
  sheet = null
  pen?.stop()
  pen = null
  page.inert = true
  $('bar').prepend($('say'))
  cover(false)
  const it = viewing ? null : find(id)
  if (it) {
    it.title = it.title.trim()
    it.notes = trimNotes(it.notes)
    if (JSON.stringify(doc) !== openSnapshot) remember(openSnapshot)
    if (!it.title) doc.current.items = doc.current.items.filter((x) => x.id !== id)
    save()
    render({ still: true })
    tidySoon(ZOOM.duration + 140)
  }
  morph(page, nodes.get(id), false)
}
function putAway(id) {
  close()
  nodes.get(id)?.focus({ preventScroll: true })
}
function cover(on) {
  $('main').classList.toggle('reading', on)
  $('board').inert = on
  $('bar').inert = on
}
function morph(page, item, opening) {
  const how = { duration: ZOOM.duration, easing: ZOOM.easing, fill: 'both' }
  const run = (el, name, small, full, timing = how) => {
    const now = getComputedStyle(el)[name]
    const from = opening ? small : el.getAnimations().length ? now : full
    return el.animate([{ [name]: from }, { [name]: opening ? full : small }], timing)
  }
  const jobs = []
  const quick = (el, wait, time) => jobs.push(() => run(el, 'opacity', 0, 1, { duration: calm ? 1 : time, delay: calm ? 0 : wait, fill: 'both', easing: 'ease-out' }))
  if (item) {
    const big = page.getBoundingClientRect()
    const box = item.getBoundingClientRect()
    const small = `inset(${box.top - big.top}px ${big.right - box.right}px ${big.bottom - box.bottom}px ${box.left - big.left}px round 11px)`
    jobs.push(() => run(page, 'clipPath', small, 'inset(0px 0px 0px 0px round 14px)'))
    const base = page.querySelector('.body').getBoundingClientRect()
    for (const name of ['.check', '.title']) {
      const el = page.querySelector(name)
      const to = item.querySelector(name)
      const size = (x) => name === '.title' ? parseFloat(getComputedStyle(x).fontSize) : x.offsetWidth
      const at = to.getBoundingClientRect()
      const scale = size(to) / size(el)
      jobs.push(() => run(el, 'transform', `translate(${at.left - base.left - el.offsetLeft}px, ${at.top - base.top - el.offsetTop}px) scale(${scale})`, 'translate(0px, 0px) scale(1)'))
    }
  }
  for (const name of ['.notes', '.foot', '.shut']) quick(page.querySelector(name), opening ? 40 : 0, opening ? 130 : 70)
  quick(page, opening || !item ? 0 : ZOOM.duration * 0.45, opening ? 60 : 90)
  const running = jobs.map((job) => job())
  Promise.all(running.map((a) => a.finished)).then(() => opening ? running.forEach((a) => a.cancel()) : page.remove(), () => {})
}
async function download(id) {
  const it = find(id)
  const lines = readNotes(trimNotes(it.notes)).map((line) => ({ ...line, runs: runsOf(line) }))
  if (lines.at(-1).kind === 'text' && !lines.at(-1).text) lines.pop()
  try { say(`Saved \u201c${await store.savePdf({ title: it.title.trim(), lines })}\u201d to Downloads`, false, true) }
  catch (reason) { say(`Not downloaded: ${reason}`, false, true) }
}
function chooseImages(id) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.multiple = true
  input.addEventListener('change', () => addImages(id, [...input.files]))
  input.click()
}
async function addImages(id, files) {
  const mine = pen
  const sources = []
  for (const file of await files) {
    try { sources.push(await store.addImage(await usable(file))) } catch { say(`${file.name || 'That image'} could not be added`) }
  }
  if (!sources.length) return
  if (pen === mine) { mine.insertImages(sources); return }
  const it = doc.current.items.find((x) => x.id === id)
  if (it) change(() => { it.notes = [it.notes, ...sources.map((src) => `![](${src})`)].filter(Boolean).join('\n') })
}
// WebKitGTK leaves a copied picture out of the paste event, so ask the clipboard for it.
async function copiedImages() {
  const images = []
  try {
    for (const entry of await navigator.clipboard.read()) {
      const type = entry.types.find((type) => type.startsWith('image/'))
      if (type) images.push(await entry.getType(type))
    }
  } catch {}
  return images
}
async function usable(file) {
  if (/^image\/(png|jpeg|gif|webp)$/.test(file.type)) return file
  const bitmap = await createImageBitmap(file)
  const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height })
  canvas.getContext('2d').drawImage(bitmap, 0, 0)
  return new Promise((done, fail) => canvas.toBlob((blob) => blob ? done(blob) : fail(), 'image/png'))
}
function remove(id) {
  close()
  const m = matrix()
  change(() => { m.items = m.items.filter((it) => it.id !== id) })
  say('Deleted 1 item', true)
}
function removeArchived(m) {
  if (sift) closeSift()
  if (viewing === m.id) show(null)
  else close()
  change(() => { doc.archive = doc.archive.filter((x) => x.id !== m.id) })
  say(`Deleted ${span(m)}`, true)
}

function openMenu(e, target, choices) {
  e.preventDefault()
  e.stopPropagation()
  closeMenu()
  const box = document.createElement('div')
  box.className = 'menu'
  box.setAttribute('role', 'menu')
  for (const [label, run, risky] of choices.filter(Boolean)) {
    const button = document.createElement('button')
    button.setAttribute('role', 'menuitem')
    button.textContent = label
    if (risky) { button.className = 'risky'; button.insertAdjacentHTML('afterbegin', TRASH) }
    button.addEventListener('click', () => { closeMenu(); run() })
    box.append(button)
  }
  document.body.append(box)
  box.style.left = clamp(e.clientX, 6, innerWidth - box.offsetWidth - 6) + 'px'
  box.style.top = clamp(e.clientY, 6, innerHeight - box.offsetHeight - 6) + 'px'
  target.classList.add('aimed')
  menu = { box, target }
}
function closeMenu() {
  if (!menu) return
  menu.box.remove()
  menu.target.classList.remove('aimed')
  menu = null
}
function copyToCurrent(id) {
  const it = find(id)
  close()
  remember()
  doc.current.items.push(newItem(it.q, it.title, it.notes))
  save()
  render()
  move(document.querySelector('.now .glyph'), { transform: 'scale(1.5)' }, { transform: 'none' }, BOUNCE)
  say('Copied to Current', true)
}
function toggle(id) {
  if (viewing) return
  if (openId !== id) remember()
  const it = find(id)
  it.done = !it.done
  save()
  paint(nodes.get(id), it)
  if (openId === id) paint(sheet, it)
  renderSidebar()
  renderActions()
  move((openId === id ? sheet : nodes.get(id)).querySelector('.check'), { transform: 'scale(0.7)' }, { transform: 'none' }, BOUNCE)
  tidySoon(420)
}

function sheetKey(e, id, title) {
  if (e.isComposing || e.keyCode === 229) return
  if (e.key === 'Escape' || (e.key === 'Enter' && command(e))) { e.preventDefault(); e.stopPropagation(); putAway(id) }
  else if (e.key === 'Enter' && e.target === title) { e.preventDefault(); if (!e.repeat) pen?.begin() }
  else if (e.key === 'Backspace' && e.target === title && !title.textContent) { e.preventDefault(); remove(id) }
}

function itemKey(e, id, el) {
  if (e.target !== el) return
  const all = [...document.querySelectorAll('.item:not(.leaving)')]
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) open(id) }
  else if (e.key === ' ') { e.preventDefault(); toggle(id) }
  else if ((e.key === 'Backspace' || (!mac && e.key === 'Delete')) && !viewing) { e.preventDefault(); all[all.indexOf(el) + 1]?.focus(); remove(id) }
  else if (e.altKey && e.key.startsWith('Arrow') && !viewing) {
    e.preventDefault()
    const it = find(id)
    const to = { ArrowLeft: it.q & 2, ArrowRight: it.q | 1, ArrowUp: it.q & 1, ArrowDown: it.q | 2 }[e.key]
    if (to !== it.q) { change(() => { it.q = to }); nodes.get(id).focus() }
  }
  else if (step) { e.preventDefault(); all[all.indexOf(el) + step]?.focus() }
}

function startDrag(e, id, el) {
  if (e.button || (mac && e.ctrlKey) || viewing || e.target.closest('.check')) return
  delete el.dataset.dragged
  const from = { x: e.clientX, y: e.clientY }
  const onMove = (ev) => {
    if (!drag) {
      if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4) return
      lift(id, el, from)
    }
    drag.px = ev.clientX
    drag.py = ev.clientY
  }
  const onUp = () => {
    removeEventListener('pointermove', onMove)
    removeEventListener('pointerup', onUp)
    removeEventListener('pointercancel', onUp)
    if (drag) land()
  }
  addEventListener('pointermove', onMove)
  addEventListener('pointerup', onUp)
  addEventListener('pointercancel', onUp)
}

function lift(id, el, from) {
  close()
  const rect = el.getBoundingClientRect()
  const ghost = el.cloneNode(true)
  ghost.classList.add('ghost')
  ghost.removeAttribute('tabindex')
  ghost.style.width = rect.width + 'px'
  ghost.dataset.q = find(id).q
  document.body.append(ghost)
  el.classList.add('held')
  el.dataset.dragged = '1'
  document.body.classList.add('dragging')
  drag = { id, el, ghost, snapshot: JSON.stringify(doc), px: from.x, py: from.y, gx: from.x - rect.left, gy: from.y - rect.top, h: rect.height, x: rect.left, y: rect.top, vx: 0, vy: 0, tilt: 0, size: 1, sizeV: 0, landing: false }
  const mine = drag
  let last = performance.now()
  const tick = (t) => {
    const dt = Math.min(0.032, (t - last) / 1000) || 0.001
    last = t
    if (!mine.landing) aim(mine)
    if (advance(mine, dt)) requestAnimationFrame(tick)
    else settle(mine)
  }
  requestAnimationFrame(tick)
}

function advance(d, dt) {
  let tx = d.px - d.gx, ty = d.py - d.gy
  if (d.landing) { const r = d.el.getBoundingClientRect(); tx = r.left; ty = r.top }
  const k = d.landing ? 520 : 1500, c = d.landing ? 34 : 62
  const grow = d.landing ? 1 : 1.035
  for (let i = 0; i < 4; i++) {
    const s = dt / 4
    d.vx += (k * (tx - d.x) - c * d.vx) * s
    d.vy += (k * (ty - d.y) - c * d.vy) * s
    d.x += d.vx * s
    d.y += d.vy * s
    d.sizeV += (600 * (grow - d.size) - 24 * d.sizeV) * s
    d.size += d.sizeV * s
  }
  d.tilt += (clamp(d.vx * 0.0045, -6, 6) - d.tilt) * Math.min(1, dt * 14)
  const stretch = clamp(Math.abs(d.vy) * 0.00003, 0, 0.05)
  d.ghost.style.transformOrigin = `${d.gx}px ${d.gy}px`
  d.ghost.style.transform = `translate(${d.x}px, ${d.y}px) rotate(${calm ? 0 : d.tilt}deg) scale(${d.size - stretch}, ${d.size + stretch})`
  if (!d.landing) return true
  return Math.hypot(tx - d.x, ty - d.y) > 0.4 || Math.hypot(d.vx, d.vy) > 8 || Math.abs(d.size - 1) > 0.003
}

function aim(d) {
  let q = 0, best = Infinity
  panes.forEach((pane, i) => {
    const r = pane.getBoundingClientRect()
    const gap = Math.hypot(d.px - clamp(d.px, r.left, r.right), d.py - clamp(d.py, r.top, r.bottom))
    if (gap < best) { best = gap; q = i }
  })
  const list = lists[q]
  const box = list.getBoundingClientRect()
  const edge = 44
  const up = clamp((box.top + edge - d.py) / edge, 0, 1)
  const down = clamp((d.py - box.bottom + edge) / edge, 0, 1)
  if (up || down) list.scrollTop += (down * down - up * up) * 14
  if (d.q !== q) {
    d.q = q
    d.ghost.dataset.q = q
    panes.forEach((p, i) => p.classList.toggle('target', i === q))
    document.querySelectorAll('.axis').forEach((a) => a.classList.toggle('lit', a.dataset.col === String(q % 2) || a.dataset.line === String(q >> 1)))
  }
  const middle = d.py - d.gy + d.h / 2 - box.top + list.scrollTop
  const others = [...list.querySelectorAll('.item:not(.leaving)')].filter((x) => x !== d.el)
  const heldAt = d.el.parentElement === list ? d.el.offsetTop : Infinity
  const next = others.find((x) => {
    const top = x.offsetTop - (x.offsetTop > heldAt ? d.el.offsetHeight : 0)
    return middle < top + (x.offsetHeight + d.h) / 2
  }) || list.querySelector('.add')
  if (d.el.parentElement === list && d.el.nextElementSibling === next) return
  const before = new Map()
  for (const [id, el] of nodes) before.set(id, { rect: el.getBoundingClientRect(), list: el.parentElement })
  const adds = lists.map((l) => l.querySelector('.add')).map((el) => [el, el.getBoundingClientRect().top])
  list.insertBefore(d.el, next)
  slide(before)
  for (const [el, top] of adds) {
    el.getAnimations().forEach((a) => a.cancel())
    const dy = top - el.getBoundingClientRect().top
    if (Math.abs(dy) > 0.5) move(el, { transform: `translateY(${dy}px)` }, { transform: 'none' }, SNAP)
  }
}

function land() {
  const d = drag
  aim(d)
  drag = null
  d.landing = true
  d.ghost.classList.add('landing')
  document.body.classList.remove('dragging')
  panes.forEach((p) => p.classList.remove('target'))
  document.querySelectorAll('.axis').forEach((a) => a.classList.remove('lit'))
  const byId = new Map(doc.current.items.map((it) => [it.id, it]))
  byId.get(d.id).q = d.q
  doc.current.items = lists.flatMap((list) => [...list.querySelectorAll('.item:not(.leaving)')].map((el) => byId.get(el.dataset.id)))
  if (JSON.stringify(doc) !== d.snapshot) remember(d.snapshot)
  save()
  render()
  setTimeout(() => delete d.el.dataset.dragged, 0)
  tidySoon(420)
}
function settle(d) {
  d.el.classList.remove('held')
  d.ghost.animate([{ opacity: 1 }, { opacity: 0 }], 140).onfinish = () => d.ghost.remove()
}

function archive() {
  if (!doc.current.items.length || viewing) return
  close()
  remember()
  const count = doc.current.items.length
  const flights = capture()
  grown = null
  const put = { ...doc.current, archivedAt: Date.now() }
  doc.archive.unshift(put)
  doc.current = { id: uid(), startedAt: Date.now(), items: [] }
  save()
  render({ still: true })
  makeRow()
  fly(flights, cellsOf(put.id), false)
  panes.forEach((pane, i) => pane.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], { duration: BOUNCE.duration, easing: BOUNCE.easing, delay: calm ? 0 : 200 + i * 30, fill: 'backwards' }))
  say(`Archived ${items(count)}`, true)
}
function clean() {
  const done = doc.current.items.filter((it) => it.done)
  if (!done.length || viewing) return
  close()
  const put = { id: uid(), startedAt: doc.current.startedAt, archivedAt: Date.now(), items: done }
  change(() => {
    doc.archive.unshift(put)
    doc.current = { ...doc.current, startedAt: put.archivedAt, items: doc.current.items.filter((it) => !it.done) }
  })
  makeRow()
  cellsOf(put.id).forEach((cell, q) => { if (done.some((it) => it.q === q)) move(cell, { transform: 'scale(1.5)' }, { transform: 'none' }, BOUNCE) })
  say(`Archived ${items(done.length)} you checked off`, true)
}
function makeRow() {
  $('past').scrollTop = 0
  const rows = [...$('past').children]
  const drop = rows[0].offsetHeight
  rows.forEach((r, i) => i ? move(r, { transform: `translateY(${-drop}px)` }, { transform: 'none' }, SOFT) : r.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], calm ? 1 : 420))
}
const cellsOf = (id) => [...document.querySelectorAll(`.row[data-id="${id}"] .glyph i`)]
function capture() {
  return panes.map((pane, q) => {
    const list = lists[q].cloneNode(true)
    list.style.width = pane.clientWidth + 'px'
    list.style.height = pane.clientHeight + 'px'
    return { rect: pane.getBoundingClientRect(), list, scroll: lists[q].scrollTop, q }
  })
}
function fly(flights, cells, back) {
  if (calm) return
  flights.forEach((f, i) => {
    const small = cells[i].getBoundingClientRect ? cells[i].getBoundingClientRect() : cells[i]
    const el = document.createElement('div')
    el.className = 'fly'
    el.dataset.q = f.q
    el.append(f.list)
    document.body.append(el)
    f.list.scrollTop = f.scroll
    const styles = getComputedStyle(el)
    const frame = (r, radius, color) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: radius, background: color })
    const big = frame(f.rect, '14px', styles.getPropertyValue('--pane'))
    const tiny = frame(small, '3px', styles.getPropertyValue('--paper'))
    const how = { duration: GLIDE.duration, easing: GLIDE.easing, delay: i * 26, fill: 'both' }
    f.list.animate(back ? [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: back ? 340 : 150, fill: 'both' })
    el.animate(back ? [tiny, big] : [big, tiny], how).onfinish = () => {
      el.remove()
      if (!back) move(cells[i], { transform: 'scale(1.5)' }, { transform: 'none' }, BOUNCE)
    }
    if (back) panes[i].animate([{ opacity: 0 }, { opacity: 0 }], { duration: GLIDE.duration + i * 26 })
  })
}

function travel(from, to) {
  if (!from.length) return
  close()
  const was = doc
  const next = JSON.parse(from.pop())
  to.push(JSON.stringify(doc))
  const unarchived = next.archive.length < was.archive.length && next.current.id === was.archive[0].id
  const spots = unarchived ? cellsOf(was.archive[0].id).map((c) => c.getBoundingClientRect()) : null
  const leavingArchive = viewing && !next.archive.some((m) => m.id === viewing)
  doc = next
  if (leavingArchive || unarchived) viewing = null
  save()
  render({ still: unarchived })
  if (unarchived) fly(capture(), spots, true)
  hush()
}
const undo = () => sift ? siftBack() : travel(undoStack, redoStack)
const redo = () => travel(redoStack, undoStack)

function startSift() {
  if (viewing) return
  close()
  const queue = [0, 1, 2, 3].flatMap((q) => ordered(doc.current, q)).filter((it) => !it.done)
  if (!queue.length) return
  sift = { queue, at: 0, removed: [], sides: [], cards: new Map() }
  hush()
  $('main').classList.add('sifting')
  $('board').inert = true
  $('bar').inert = true
  drawDeck()
  move($('deck'), { transform: 'scale(0.8) translateY(30px)' }, { transform: 'none' }, BOUNCE)
  $('sift').focus({ preventScroll: true })
}
const rest = (depth) => `translateY(${depth * 13}px) scale(${1 - depth * 0.055})`
function drawDeck() {
  const { queue, at, cards } = sift
  $('count').textContent = `${Math.min(at + 1, queue.length)} of ${queue.length}`
  for (let depth = 3; depth >= 0; depth--) {
    const it = queue[at + depth]
    if (!it) continue
    let card = cards.get(it.id)
    if (!card) {
      card = document.createElement('article')
      card.className = 'card paper'
      card.dataset.q = it.q
      card.innerHTML = `<h3></h3><div class="notes scroller"></div><footer>${PLACES[it.q]}</footer>`
      card.querySelector('h3').textContent = it.title
      showNotes(card.querySelector('.notes'), it.notes)
      card.style.transform = rest(depth + 1)
      card.style.opacity = 0
      cards.set(it.id, card)
      $('deck').append(card)
      card.addEventListener('pointerdown', (e) => grabCard(e, it.id, card))
      card.getBoundingClientRect()
    }
    card.style.transition = `transform ${SNAP.duration}ms ${SNAP.easing}, opacity 180ms`
    card.style.zIndex = 10 - depth
    card.style.transform = rest(depth)
    card.style.opacity = depth > 2 ? 0 : 1
    card.classList.toggle('under', depth > 0)
  }
  for (const [id, card] of cards) if (queue.findIndex((it) => it.id === id) > at + 3) { card.remove(); cards.delete(id) }
}
function lean(amount) {
  for (const [el, sign] of [[$('no'), -1], [$('yes'), 1]]) {
    const pull = clamp(amount * sign, 0, 1)
    el.classList.toggle('settle', amount === 0)
    el.style.setProperty('--push', 1 + pull * 0.22)
    el.classList.toggle('lit', pull >= 1)
  }
}
function grabCard(e, id, card) {
  if (e.button || !sift || sift.queue[sift.at]?.id !== id) return
  const from = { x: e.clientX, y: e.clientY }
  const high = e.offsetY < card.offsetHeight / 2 ? 1 : -1
  let dx = 0, dy = 0, v = 0, lastX = e.clientX, lastT = e.timeStamp
  card.setPointerCapture(e.pointerId)
  card.style.transition = 'none'
  const onMove = (ev) => {
    dx = ev.clientX - from.x
    dy = ev.clientY - from.y
    const dt = Math.max(1, ev.timeStamp - lastT)
    v = v * 0.6 + ((ev.clientX - lastX) / dt) * 0.4
    lastX = ev.clientX
    lastT = ev.timeStamp
    card.style.transform = `translate(${dx}px, ${dy * 0.6}px) rotate(${dx * 0.045 * high}deg)`
    lean(dx / 110)
  }
  const onUp = () => {
    card.removeEventListener('pointermove', onMove)
    card.removeEventListener('pointerup', onUp)
    card.removeEventListener('pointercancel', onUp)
    if (!sift || sift.queue[sift.at]?.id !== id) return
    if (Math.abs(dx) > 110 || (Math.abs(v) > 0.55 && Math.abs(dx) > 24)) decide(Math.sign(dx))
    else {
      lean(0)
      card.style.transition = `transform ${BOUNCE.duration}ms ${BOUNCE.easing}`
      card.style.transform = rest(0)
    }
  }
  card.addEventListener('pointermove', onMove)
  card.addEventListener('pointerup', onUp)
  card.addEventListener('pointercancel', onUp)
}
function decide(side) {
  if (!sift || sift.at >= sift.queue.length) return
  const it = sift.queue[sift.at]
  const card = sift.cards.get(it.id)
  const start = getComputedStyle(card).transform
  sift.cards.delete(it.id)
  card.style.transition = 'none'
  card.style.zIndex = 20
  card.style.pointerEvents = 'none'
  card.animate([{ transform: start, opacity: 1 }, { opacity: 1, offset: 0.5 }, { transform: `translate(${side * 560}px, 30px) rotate(${side * 16}deg)`, opacity: 0 }], { duration: calm ? 1 : 340, easing: 'cubic-bezier(.25,.6,.4,1)', fill: 'forwards' }).onfinish = () => card.remove()
  if (side < 0) sift.removed.push(it.id)
  sift.sides.push(side)
  sift.at++
  save()
  lean(side)
  setTimeout(() => lean(0), 110)
  if (sift.at === sift.queue.length) { $('count').textContent = ''; const mine = sift; setTimeout(() => { if (sift === mine && sift.at === sift.queue.length) closeSift() }, calm ? 0 : 240) }
  else drawDeck()
}
function siftBack() {
  if (!sift.at) return
  sift.at--
  const side = sift.sides.pop()
  const it = sift.queue[sift.at]
  if (side < 0) sift.removed.pop()
  save()
  drawDeck()
  move(sift.cards.get(it.id), { transform: `translate(${side * 480}px, 30px) rotate(${side * 14}deg)` }, { transform: 'none' }, SNAP)
}
function closeSift() {
  if (!sift) return
  const gone = new Set(sift.removed)
  sift = null
  $('main').classList.remove('sifting')
  $('board').inert = false
  $('bar').inert = false
  lean(0)
  setTimeout(() => { if (!sift) $('deck').replaceChildren() }, 200)
  tidySoon()
  if (gone.size) {
    change(() => { doc.current.items = doc.current.items.filter((it) => !gone.has(it.id)) })
    say(`Removed ${items(gone.size)}`, true)
  }
}

addEventListener('pointerdown', (e) => { if (menu && !menu.box.contains(e.target)) closeMenu() }, true)
addEventListener('wheel', closeMenu, { passive: true })
addEventListener('resize', closeMenu)
addEventListener('blur', closeMenu)
addEventListener('keydown', (e) => {
  if (!menu) return
  const buttons = [...menu.box.children]
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (step) buttons.at((buttons.indexOf(document.activeElement) + (step < 0 && !menu.box.contains(document.activeElement) ? 0 : step)) % buttons.length).focus()
  else if (/^(Enter| )$/.test(e.key) && menu.box.contains(document.activeElement)) document.activeElement.click()
  else closeMenu()
  if (step || /^(Enter| |Escape)$/.test(e.key)) { e.preventDefault(); e.stopPropagation() }
}, true)
addEventListener('keydown', (e) => {
  if (!store.menu && command(e) && e.key.toLowerCase() === 'z' && (pen?.focused() || !typing())) { e.preventDefault(); COMMANDS[e.shiftKey ? 'redo' : 'undo'](); return }
  const shortcut = store.menu && !mac && e.ctrlKey && !e.altKey && SHORTCUTS[(e.shiftKey ? 'shift+' : '') + e.key.toLowerCase()]
  if (shortcut) { e.preventDefault(); COMMANDS[shortcut](); return }
  if (sift) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); decide(-1) }
    if (e.key === 'ArrowRight') { e.preventDefault(); decide(1) }
    if (e.key === 'Escape') closeSift()
  } else if (e.key === 'Escape') openId ? close() : grown !== null && grow(null)
})
$('archive').addEventListener('click', archive)
$('clean').addEventListener('click', clean)
$('prune').addEventListener('click', startSift)
$('update').addEventListener('click', update)
$('stop').addEventListener('click', closeSift)
$('no').addEventListener('click', () => decide(-1))
$('yes').addEventListener('click', () => decide(1))
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => e.preventDefault())
addEventListener('contextmenu', (e) => { if (!e.target.isContentEditable && !e.target.matches('input')) e.preventDefault() })

function start(saved) {
  if (sift) closeSift()
  close()
  doc = saved || blank()
  viewing = null
  grown = null
  undoStack = []
  redoStack = []
  hush()
  render({ still: true })
  tidy()
}

function newer(version) {
  const fresh = $('update').hidden
  $('update').hidden = false
  if (updating) return
  $('update').querySelector('b').textContent = `Update to ${version}`
  $('update').querySelector('small').textContent = 'Click to restart'
  if (fresh) pop($('update'))
}
let updating = false
async function update() {
  if (updating) return
  updating = true
  if (sift) closeSift()
  close()
  const label = $('update').querySelector('small')
  $('update').classList.add('busy')
  label.textContent = 'Updating\u2026'
  try {
    await store.update()
  } catch (reason) {
    updating = false
    $('update').classList.remove('busy')
    label.textContent = 'Click to try again'
    say(`The update did not work: ${reason}`)
  }
}

const typing = () => {
  const at = document.activeElement
  return at.isContentEditable || (at.matches('input') && !!at.value)
}
const COMMANDS = {
  undo: () => pen?.focused() ? pen.undo() : typing() ? document.execCommand('undo') : undo(),
  redo: () => pen?.focused() ? pen.redo() : typing() ? document.execCommand('redo') : !sift && redo(),
  new: () => { if (sift) closeSift(); show(null); close(); lists[0].querySelector('input').focus() },
  clean: () => { if (sift) closeSift(); show(null); clean() },
  prune: () => { if (!sift) { show(null); startSift() } },
  archive: () => { if (sift) closeSift(); show(null); archive() },
  quit: () => store.quit(),
}
const SHORTCUTS = { n: 'new', k: 'prune', 'shift+k': 'clean', 'shift+a': 'archive', z: 'undo', 'shift+z': 'redo', y: 'redo', w: 'quit', q: 'quit' }

buildPanes()
store.connect({
  start,
  command: (name) => COMMANDS[name]?.(),
  failed: (reason) => say(`Not saved: ${reason}`),
  newer,
})
