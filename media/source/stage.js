const LENGTH = 19.8
const VIEW = { x: 200, y: 248, scale: 1.9 }
const PILE_SCALE = 3.6

const TASKS = [
  { q: 0, title: 'Return library book', keep: true, pile: [-20, 1130, -4], drop: -1.0 },
  { q: 0, title: 'Buy a birthday gift', keep: true, pile: [640, 1140, 3], drop: -0.94 },
  { q: 0, title: 'Find my keys', keep: true, pile: [1400, 1150, -5], drop: -0.86 },
  { q: 1, title: 'Water the fake plant', keep: false, pile: [110, 1000, 6], drop: -0.76 },
  { q: 1, title: 'Reply to group chat', keep: true, pile: [770, 1050, -6], drop: -0.68 },
  { q: 1, title: 'Buy more snacks', keep: false, pile: [1330, 960, 7], drop: -0.6 },
  { q: 2, title: 'Back up my photos', keep: true, pile: [10, 940, -8], drop: -0.5 },
  { q: 2, title: 'Plan summer trip', keep: true, pile: [560, 890, 5], drop: -0.42 },
  { q: 2, title: 'Learn to cook rice', keep: false, pile: [1090, 900, -7], drop: -0.33 },
  { q: 3, title: 'Alphabetize spices', keep: false, pile: [300, 770, -4], drop: -0.24 },
  { q: 3, title: 'Name the vacuum', keep: false, pile: [960, 730, 6], drop: 0.44 },
  { q: 3, title: 'Do my taxes', keep: true, pile: [660, 690, -7], drop: 0.74 },
  { q: 3, title: 'Learn to juggle', keep: false, pile: [400, 560, 8], drop: 1.02 },
]

const WORDS = [
  { text: 'Too much to do', in: -0.8, out: 1.62, x: 960, y: 270, size: 262, align: 'center' },
  { text: 'Four boxes', in: 2.1, out: 3.6, x: 960, y: 134, size: 190, align: 'center' },
  { text: 'Do this', in: 3.75, out: 5.85, x: 212, y: 134, size: 180, align: 'left' },
  { text: 'Not this', in: 4.55, out: 5.9, x: 1712, y: 134, size: 180, align: 'right' },
  { text: 'Drag it', in: 5.98, out: 7.72, x: 960, y: 134, size: 190, align: 'center' },
  { text: 'Clean up', in: 7.85, out: 8.9, x: 960, y: 134, size: 190, align: 'center' },
  { text: 'Remove', in: 9.08, out: 11.95, x: 1123, y: 134, size: 180, align: 'right', bump: -1 },
  { text: 'Keep', in: 9.15, out: 12, x: 1223, y: 134, size: 180, align: 'left', bump: 1 },
  { text: 'Done', in: 12.35, out: 13.6, x: 960, y: 134, size: 190, align: 'center' },
  { text: 'Archive', in: 13.7, out: 14.8, x: 1700, y: 134, size: 190, align: 'right' },
  { text: 'Fresh start', in: 14.95, out: 16.5, x: 1210, y: 134, size: 190, align: 'center' },
  { text: 'Saved', in: 15.25, out: 16.5, x: 412, y: 890, size: 118, align: 'center' },
  { text: 'To by do', in: 17, out: 18.66, x: 960, y: 880, size: 300, align: 'center' },
  { text: 'The small to-do list', in: 17.25, out: 18.68, x: 960, y: 1080, size: 100, align: 'center' },
]

const ARROWS = [
  { path: 'M470 222C450 330 520 412 684 412', in: 3.98, out: 5.85 },
  { path: 'M1742 150C1880 260 1890 900 1722 930', in: 4.78, out: 5.9 },
  { path: 'M463 140H305', in: 9.2, out: 11.95, bump: -1 },
  { path: 'M1653 140H1811', in: 9.3, out: 12, bump: 1 },
  { path: 'M1732 150C1880 280 1890 1140 1724 1187', in: 13.88, out: 14.8 },
  { path: 'M412 800C400 750 380 710 372 654', in: 15.42, out: 16.5 },
]

const app = (selector) => () => inWindow(frame.contentDocument.querySelector(selector))
const box = (title) => () => inWindow([...frame.contentDocument.querySelectorAll('.item')].find((el) => el.querySelector('.title').textContent === title).querySelector('.check'))
const by = (dx, dy) => (from) => ({ x: from.x + dx, y: from.y + dy })
const at = (x, y) => () => ({ x, y })
const tap = (title) => (from) => by(5, 6)(box(title)(from))

const MOVES = [
  { from: 5.75, to: 6.4, go: (p) => by(130, 6)(box('Do my taxes')(p)) },
  { from: 6.6, to: 7.42, go: at(420, 72), bend: -40 },
  { from: 7.75, to: 8.3, go: app('#cleanUp'), bend: 30 },
  { from: 8.55, to: 9.15, go: app('#deck') },
  { from: 9.4, to: 9.8, go: by(170, -8) },
  { from: 9.88, to: 10.15, go: app('#deck') },
  { from: 10.72, to: 11.1, go: by(-170, -8) },
  { from: 12.1, to: 12.55, go: tap('Do my taxes') },
  { from: 12.68, to: 12.85, go: tap('Return library book') },
  { from: 12.95, to: 13.12, go: tap('Buy a birthday gift') },
  { from: 13.7, to: 14.25, go: app('#archive'), bend: 40 },
  { from: 14.75, to: 15.4, go: at(760, 620) },
]

const click = (t) => [[t, 'down'], [t + 0.09, 'up']]
const INPUT = [
  [6.5, 'down'], [7.48, 'up'],
  ...click(8.4),
  [9.34, 'down'], [9.82, 'up'],
  [10.02, 'ArrowRight'], [10.16, 'ArrowRight'], [10.3, 'ArrowRight'],
  [10.66, 'down'], [11.12, 'up'],
  ...TASKS.slice(4).filter((task) => task.title !== 'Do my taxes').map((task, i) => [11.32 + i * 0.09, task.keep ? 'ArrowRight' : 'ArrowLeft']),
  ...click(12.58), ...click(12.88), ...click(13.15),
  ...click(14.36),
]

const FLOODS = [
  { color: 'var(--pink)', at: 8.44, from: [1390, 1187] },
  { color: 'var(--blue)', at: 14.4, from: [1600, 1187] },
  { color: 'var(--yellow)', at: 16.6, from: [262, 578] },
]

const ICON = { x: 960, y: 420, size: 440 }
const TILES = ['oklch(0.925 0.115 98)', 'oklch(0.875 0.072 8)', 'oklch(0.865 0.068 248)', 'oklch(0.885 0.004 275)']

const clamp01 = (v) => Math.min(1, Math.max(0, v))
const mix = (a, b, p) => a + (b - a) * p
const during = (t, from, length) => clamp01((t - from) / length)
const easeOut = (p) => 1 - (1 - p) ** 3
const easeIn = (p) => p ** 3
const easeBoth = (p) => p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2
const springy = (s, rate = 9, wobble = 17) => s <= 0 ? 0 : 1 - Math.exp(-rate * s) * Math.cos(wobble * s)
const thud = (s, rate = 9, wobble = 24) => s <= 0 ? 0 : Math.exp(-rate * s) * Math.sin(wobble * s)

const stage = document.getElementById('stage')
const put = (html) => { stage.insertAdjacentHTML('beforeend', html); return stage.lastElementChild }

const floods = FLOODS.map((flood) => put(`<div class="flood" style="background:${flood.color}"></div>`))
const caseEl = put('<div class="case"></div>')
const windowEl = put('<div class="app"><iframe src="../../ui/index.html"></iframe><div class="dots"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div></div>')
const frame = windowEl.querySelector('iframe')
const tiles = TILES.map((color) => put(`<div class="tile" style="background:${color}"></div>`))
const tick = put('<svg id="tick"><path pathLength="1" stroke-dasharray="1.1"/></svg>')
const words = WORDS.map((word) => {
  const el = put(`<div class="word" style="font-size:${word.size}px">${[...word.text].map((c) => `<span>${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div>`)
  return el
})
const arrows = ARROWS.map((arrow) => put(`<svg class="arrow"><path d="${arrow.path}"/><path d="M-46 -40L0 0L-46 40"/></svg>`))
const tasks = TASKS.map((task) => {
  const el = put('<div class="item task"><span class="check"></span><div class="title"></div><span class="mark"></span></div>')
  el.querySelector('.title').textContent = task.title
  el.dataset.q = task.q
  return el
})
const cursor = put('<svg id="cursor" viewBox="0 0 24 24"><path d="M3 1.5v18.2l4.6-4.3 2.9 6.8 3.5-1.5-2.9-6.6h6.4z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>')

const camera = { x: 0, y: 0, scale: 1 }
let widths = []

function inWindow(el) {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}
const project = (p) => ({ x: camera.x + p.x * camera.scale, y: camera.y + p.y * camera.scale })

function drawFloods(t) {
  floods.forEach((el, i) => {
    const { at, from } = FLOODS[i]
    const p = easeBoth(during(t, at, 0.75))
    el.style.visibility = p > 0 ? 'visible' : 'hidden'
    el.style.clipPath = p < 1 ? `circle(${p * 2300}px at ${from[0]}px ${from[1]}px)` : 'none'
  })
}

function drawWindow(t) {
  const rise = springy(t - 1.72, 7, 6)
  const press = 0.012 * (thud(t - 8.4) + thud(t - 14.36))
  const leave = easeIn(during(t, 16.55, 0.42))
  const size = (1 - press) * mix(0.9, 1, clamp01(rise)) * (1 - 0.12 * leave)
  camera.scale = VIEW.scale * size
  camera.x = VIEW.x + 400 * VIEW.scale * (1 - size)
  camera.y = VIEW.y + 260 * VIEW.scale * (1 - size) + (1 - rise) * 1150 + leave * 1250
  windowEl.style.visibility = t > 1.72 && leave < 1 ? 'visible' : 'hidden'
  windowEl.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`
}

function drawTasks(t) {
  const doc = frame.contentDocument
  const cycle = t > LENGTH - 1.6 ? t - LENGTH : t
  tasks.forEach((el, i) => {
    const { pile, drop, title } = TASKS[i]
    const start = 1.7 + (TASKS.length - i) * 0.045
    const flight = 0.56
    const p = clamp01((cycle - start) / flight)
    const landed = cycle - start - flight
    const real = [...doc.querySelectorAll('.item')].find((x) => x.querySelector('.title').textContent === title)
    const visible = cycle > drop - 0.42 && landed < 0.16
    el.style.visibility = visible ? 'visible' : 'hidden'
    if (landed >= 0 && t < LENGTH - 1.6 && real?.dataset.waiting) {
      delete real.dataset.waiting
      real.classList.remove('held')
      frame.contentWindow.eval('pop')(real)
    }
    if (!visible) return
    const falling = during(cycle, drop - 0.42, 0.42)
    const hit = cycle - drop < 0.36 ? thud(cycle - drop, 12, 24) : 0
    let jolt = 0
    TASKS.forEach((other, j) => { if (j > i && Math.abs(other.pile[0] - pile[0]) < 480) jolt += thud(cycle - other.drop, 16, 30) * 15 })
    if (Math.abs(jolt) < 0.6) jolt = 0
    const crouch = easeOut(during(cycle, 1.5, 0.2)) * 26
    const pose = { x: pile[0], y: mix(-320, pile[1] - 40, falling ** 2) + jolt + crouch, turn: pile[2] + (1 - falling) * pile[2] * 2, scale: PILE_SCALE, width: widths[i] }
    let lift = 0
    if (p > 0) {
      const r = real.getBoundingClientRect()
      const spot = project({ x: r.left, y: r.top })
      const e = easeBoth(p)
      lift = Math.sin(Math.PI * e)
      pose.x = mix(pose.x, spot.x, e)
      pose.y = mix(pose.y, spot.y, e) - lift * 170
      pose.turn = mix(pose.turn, 0, easeOut(p))
      pose.scale = mix(pose.scale, camera.scale, e)
      pose.width = mix(widths[i], r.width, e)
    }
    const color = Math.round(100 * during(p, 0.35, 0.4))
    el.style.width = pose.width + 'px'
    el.style.background = `color-mix(in oklab, #fff, var(--paper) ${color}%)`
    el.style.opacity = 1 - during(landed, 0, 0.14)
    el.style.zIndex = p > 0 ? 5 : 'auto'
    el.style.transform = `translate(${pose.x}px, ${pose.y}px) rotate(${pose.turn}deg) scale(${pose.scale * (1 + hit * 0.05)}, ${pose.scale * (1 - hit * 0.14)})`
  })
}

const swipes = INPUT.filter(([, what]) => what.startsWith?.('Arrow')).map(([when, what]) => [when, what === 'ArrowRight' ? 1 : -1]).concat([[9.82, 1], [11.12, -1]])
const bumped = (t, side) => side ? swipes.reduce((sum, [when, way]) => sum + (way === side ? Math.max(0, thud(t - when, 8, 16)) : 0), 0) : 0

function drawWords(t) {
  words.forEach((el, i) => {
    const word = WORDS[i]
    const now = word.in < 0 && t > LENGTH / 2 ? t - LENGTH : t
    const gone = easeIn(during(now, word.out, 0.16))
    const shown = now > word.in && gone < 1
    el.style.visibility = shown ? 'visible' : 'hidden'
    if (!shown) return
    const w = el.offsetWidth
    const left = word.align === 'left' ? 0 : word.align === 'right' ? w : w / 2
    const push = Math.min(1, bumped(t, word.bump))
    el.style.transformOrigin = `${left}px 60%`
    el.style.transform = `translate(${word.x - left}px, ${word.y - word.size / 2 - gone * 70}px) scale(${1 - gone * 0.25 + push * 0.12})`
    el.style.opacity = 1 - gone
    ;[...el.children].forEach((letter, n) => {
      const s = now - word.in - n * 0.022
      const p = springy(s, 11, 19)
      letter.style.opacity = s > 0 ? 1 : 0
      letter.style.transform = `translateY(${(1 - p) * 0.55}em) scale(${mix(1.25, 1, p)}, ${mix(0.35, 1, p)})`
    })
  })
}

function drawArrows(t) {
  arrows.forEach((el, i) => {
    const arrow = ARROWS[i]
    const gone = during(t, arrow.out, 0.14)
    const p = easeBoth(during(t, arrow.in, 0.36))
    el.style.visibility = p > 0 && gone < 1 ? 'visible' : 'hidden'
    if (p <= 0) return
    const [line, head] = el.children
    const length = line.getTotalLength()
    const tip = line.getPointAtLength(length * p)
    const back = line.getPointAtLength(Math.max(0, length * p - 12))
    const angle = Math.atan2(tip.y - back.y, tip.x - back.x) * 180 / Math.PI
    const size = springy(t - arrow.in - 0.12, 9, 18)
    const push = Math.min(1, bumped(t, arrow.bump)) * 34 * (arrow.bump || 0)
    line.style.strokeDasharray = `${length * p} ${length * 2}`
    head.setAttribute('transform', `translate(${tip.x} ${tip.y}) rotate(${angle || 0}) scale(${Math.max(0, size)})`)
    el.style.opacity = 1 - gone
    el.style.transform = `translateX(${push}px)`
  })
}

function drawEnding(t) {
  const row = frame.contentDocument.querySelector('#past .glyph')
  const pop = springy(t - 16.95, 9, 15)
  const fall = easeIn(during(t, 18.62, 0.27))
  const squash = thud(t - 17.05, 7, 18) * 0.05
  const shown = t >= 16.62 && fall < 1
  const half = ICON.size / 2
  const down = fall * 1100
  caseEl.style.visibility = shown && pop > 0 ? 'visible' : 'hidden'
  caseEl.style.width = caseEl.style.height = ICON.size + 'px'
  caseEl.style.transform = `translate(${ICON.x - half}px, ${ICON.y - half + down}px) scale(${Math.max(0, pop) * (1 + squash)}, ${Math.max(0, pop) * (1 - squash)})`
  tiles.forEach((el, i) => {
    el.style.visibility = shown ? 'visible' : 'hidden'
    if (!shown || !row) return
    const cell = row.children[i].getBoundingClientRect()
    if (!el.dataset.from) {
      const p = project({ x: cell.left, y: cell.top })
      el.dataset.from = JSON.stringify([p.x, p.y, cell.width * camera.scale])
    }
    const [x, y, size] = JSON.parse(el.dataset.from)
    const p = easeBoth(during(t, 16.62 + i * 0.035, 0.46))
    const big = 141
    const goal = { x: ICON.x + (i % 2 ? 6.5 : -6.5 - big), y: ICON.y + (i > 1 ? 6.5 : -6.5 - big) }
    const side = mix(size, big, p)
    el.style.width = el.style.height = side + 'px'
    el.style.borderRadius = side * 0.24 + 'px'
    el.style.transform = `translate(${mix(x, goal.x, p)}px, ${mix(y, goal.y, p) - Math.sin(Math.PI * p) * 120 + down}px)`
  })
  const mark = tick.firstElementChild
  mark.setAttribute('d', `M${ICON.x - 106} ${ICON.y - 78 + down}l24 25l43 -48`)
  mark.style.strokeDashoffset = 1.1 * (1 - easeOut(during(t, 17.2, 0.25)))
  tick.style.visibility = shown && t > 17.2 ? 'visible' : 'hidden'
}

const pressed = (t) => INPUT.reduce((state, [when, what]) => when <= t && (what === 'down' || what === 'up') ? what === 'down' : state, false)
let place = { x: 860, y: 480 }
let leg = -1
let start = place
let goal = place
function drawCursor(t) {
  const now = MOVES.findLastIndex((move) => t >= move.from)
  if (now !== leg) {
    leg = now
    start = place
  }
  if (leg >= 0) {
    const move = MOVES[leg]
    const p = easeBoth(during(t, move.from, move.to - move.from))
    if (p < 1) goal = move.go(start)
    place = { x: mix(start.x, goal.x, p), y: mix(start.y, goal.y, p) - Math.sin(Math.PI * p) * (move.bend || 0) }
  }
  const spot = project(place)
  const down = pressed(t)
  const on = leg >= 0 && t < 15.6
  cursor.style.visibility = on ? 'visible' : 'hidden'
  cursor.style.opacity = 1 - during(t, 15.4, 0.2)
  cursor.style.transform = `translate(${spot.x - 8}px, ${spot.y - 4}px) scale(${down ? 0.86 : 1})`
  return on ? spot : { x: 4, y: 4 }
}

window.draw = (t) => {
  drawFloods(t)
  drawWindow(t)
  drawTasks(t)
  drawWords(t)
  drawArrows(t)
  drawEnding(t)
  return drawCursor(t)
}

window.film = { length: LENGTH, input: INPUT }

window.ready = new Promise((resolve) => {
  addEventListener('message', async ({ data }) => {
    if (data !== 'ready') return
    const startedAt = Date.UTC(2026, 2, 3, 17)
    const items = TASKS.map((task, i) => ({ id: 'task' + i, q: task.q, title: task.title, notes: '', done: false }))
    frame.contentWindow.postMessage({ theme: 'light', reset: true, doc: { current: { id: 'now', startedAt, items }, archive: [] } }, '*')
    await document.fonts.load('800 170px Punch')
    await new Promise((done) => setTimeout(done, 300))
    frame.contentDocument.querySelectorAll('.item').forEach((el) => { el.classList.add('held'); el.dataset.waiting = '1' })
    widths = tasks.map((el) => el.offsetWidth)
    resolve()
  })
})
