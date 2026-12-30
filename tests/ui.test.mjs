import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, resolve } from 'node:path'
import { after, before, beforeEach, describe, test } from 'node:test'

const playwright = createRequire(join(resolve(process.env.PLAYWRIGHT_HOME || '.'), 'package.json'))('playwright')
const repo = resolve(import.meta.dirname, '..')
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' }
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CAB+GTG8HSALfKY52fTcuYAAAAAElFTkSuQmCC'
const KEY = 'two-by-do-wireframe'
const mac = process.platform === 'darwin'
const command = mac ? 'Meta' : 'Control'
const home = mac ? 'Meta+ArrowLeft' : 'Home'
const end = mac ? 'Meta+ArrowRight' : 'End'

const server = createServer(async (request, response) => {
  const path = join(repo, new URL(request.url, 'http://x').pathname)
  const body = await readFile(path).catch(() => null)
  response.writeHead(body ? 200 : 404, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body)
})
before(() => new Promise((done) => server.listen(0, '127.0.0.1', done)))
after(() => server.close())

for (const engine of (process.env.ENGINES || 'chromium,webkit').split(',')) describe(engine, () => {
  let browser, page, errors
  before(async () => { browser = await playwright[engine].launch() })
  after(() => browser.close())
  beforeEach(async () => {
    await page?.context().close()
    page = await (await browser.newContext({ viewport: { width: 1100, height: 740 } })).newPage()
    errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`http://127.0.0.1:${server.address().port}/ui/index.html`)
  })

  const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key) }
  const type = (text) => page.keyboard.type(text)
  const pause = (ms = 350) => page.waitForTimeout(ms)
  const boards = async () => JSON.parse(await page.evaluate((key) => localStorage.getItem(key), KEY)).boards
  const openBoard = () => page.evaluate((key) => { const doc = JSON.parse(localStorage.getItem(key)); return doc.boards.find((b) => b.id === doc.open) }, KEY)
  const saved = async () => (await openBoard()).current.items
  const choose = async (name, choice) => {
    await page.locator('.slot', { hasText: name }).hover()
    await page.locator('.slot', { hasText: name }).locator('.more').click()
    await page.locator('.menu button', { hasText: choice }).click()
  }
  const addBoard = async (name) => { await page.locator('#addBoard').click(); await type(name); await press('Enter') }
  const names = () => page.locator('#boards .row b').allTextContents()
  const titles = async () => (await saved()).map((it) => it.title)
  const notes = async () => (await saved())[0].notes
  const input = (q = 0) => page.locator(`.pane[data-q="${q}"] .add input`)
  const add = async (...names) => { await input().click(); for (const name of names) { await type(name); await press('Enter') } }
  const openNotes = async (source = '') => {
    await page.evaluate(([key, source]) => localStorage.setItem(key, JSON.stringify({ current: { id: 'm', startedAt: 1, items: [{ id: 'a', q: 0, title: 'Trip', notes: source, done: false }] }, archive: [] })), [KEY, source])
    await page.reload()
    await page.locator('.item .title').click()
    await page.locator('.sheet .line').last().click({ position: { x: 400, y: 12 } })
  }
  const paste = (parts) => page.evaluate((parts) => {
    const data = new DataTransfer()
    for (const [kind, value] of Object.entries(parts)) {
      if (kind === 'png') data.items.add(new File([Uint8Array.from(atob(value), (c) => c.charCodeAt(0))], 'x.png', { type: 'image/png' }))
      else data.setData(kind, value)
    }
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, parts)
  const works = (name, run) => test(name, async () => { await run(); assert.deepEqual(errors, []) })

  works('an item still being typed survives closing the app', async () => {
    await add('One')
    await type('Call the dentist')
    await page.reload()
    assert.deepEqual(await page.locator('.item .title').allTextContents(), ['One', 'Call the dentist'])
  })
  works('finishing or cancelling an item saves it once or not at all', async () => {
    await add('One')
    assert.deepEqual(await titles(), ['One'])
    await type('Two')
    await input(1).click()
    assert.deepEqual(await titles(), ['One', 'Two'])
    await type('Never mind')
    await press('Escape')
    assert.deepEqual(await titles(), ['One', 'Two'])
  })
  works('Prune choices survive closing the app halfway', async () => {
    await add('One', 'Two', 'Three')
    await page.locator('#prune').click()
    await press('ArrowLeft'); await pause()
    await press('ArrowRight'); await pause()
    assert.deepEqual(await titles(), ['Two', 'Three'])
    await page.reload()
    assert.deepEqual(await page.locator('.item .title').allTextContents(), ['Two', 'Three'])
  })
  works('going back a card in Prune restores the item', async () => {
    await add('One', 'Two')
    await page.locator('#prune').click()
    await press('ArrowLeft'); await pause()
    assert.deepEqual(await titles(), ['Two'])
    await press(`${command}+z`)
    assert.deepEqual(await titles(), ['One', 'Two'])
  })

  works('dash and space makes a list, Enter continues it, twice ends it', async () => {
    await openNotes()
    await type('- socks'); await press('Enter'); await type('charger'); await press('Enter', 'Enter'); await type('done')
    assert.equal(await notes(), '- socks\n- charger\ndone')
    assert.equal(await page.locator('.line[data-kind="bullet"]').count(), 2)
  })
  works('Tab and Shift+Tab make and undo sublists', async () => {
    await openNotes()
    await type('- a'); await press('Enter', 'Tab'); await type('b'); await press('Enter', 'Tab'); await type('c'); await press('Enter', 'Shift+Tab', 'Shift+Tab'); await type('d')
    assert.equal(await notes(), '- a\n  - b\n    - c\n- d')
  })
  works('moving a line moves its sublist', async () => {
    await openNotes('- a\n- b\n  - c')
    await press('ArrowUp', 'Tab')
    assert.equal(await notes(), '- a\n  - b\n    - c')
  })
  works('brackets make a checkbox that can be clicked', async () => {
    await openNotes()
    await type('[] passport'); await press('Enter'); await type('visa')
    assert.equal(await notes(), '- [ ] passport\n- [ ] visa')
    await page.locator('.sheet .line').first().click({ position: { x: 8, y: 10 } })
    assert.equal(await notes(), '- [x] passport\n- [ ] visa')
    assert.deepEqual(await page.locator('.sheet .line').evaluateAll((all) => all.map((el) => getComputedStyle(el).textDecorationLine)), ['line-through', 'none'])
    await type('!')
    assert.equal(await notes(), '- [x] passport\n- [ ] visa!')
  })
  works('dash then brackets, as in Markdown, makes a checkbox', async () => {
    await openNotes()
    await type('- [ ] milk'); await press('Enter'); await type('[x] eggs')
    assert.match(await notes(), /^- \[ \] milk\n- \[[ x]\] /)
  })
  works('Backspace at the start undoes the bullet, then joins the line above', async () => {
    await openNotes('one\n- two')
    await press(home, 'Backspace')
    assert.equal(await notes(), 'one\ntwo')
    await press('Backspace')
    assert.equal(await notes(), 'onetwo')
    await type('X')
    assert.equal(await notes(), 'oneXtwo')
  })
  works('selecting across lines and typing replaces them', async () => {
    await openNotes('- one\n- two\n- three')
    await press(home, 'Shift+ArrowUp', 'Shift+ArrowUp'); await type('Z')
    assert.equal(await notes(), '- Zthree')
    await press(`${command}+a`, 'Backspace')
    assert.equal((await notes()).replace('- ', ''), '')
    await type('new')
    assert.match(await notes(), /new$/)
  })
  works('bold and italic work from the keyboard, the buttons and Markdown', async () => {
    await openNotes()
    await type('a '); await press(`${command}+b`); await type('b'); await press(`${command}+b`); await type(' c')
    assert.equal(await notes(), 'a <b>b</b> c')
    await press('Shift+ArrowLeft')
    await page.locator('.tools [data-do="italic"]').click()
    assert.equal(await notes(), 'a <b>b</b> <i>c</i>')
    await press(end, 'Enter'); await page.locator('.tools [data-do="italic"]').click(); await type('see **this** and *that* ok')
    assert.equal((await notes()).split('\n')[1].replace(/<\/?i>/g, ''), 'see <b>this</b> and that ok')
  })
  works('the buttons turn lines into lists and back', async () => {
    await openNotes('one\ntwo')
    await press(`${command}+a`)
    await page.locator('.tools [data-do="bullet"]').click()
    assert.equal(await notes(), '- one\n- two')
    assert.equal(await page.locator('.tools [data-do="bullet"]').getAttribute('aria-pressed'), 'true')
    await page.locator('.tools [data-do="todo"]').click()
    assert.equal(await notes(), '- [ ] one\n- [ ] two')
    await page.locator('.tools [data-do="todo"]').click()
    assert.equal(await notes(), 'one\ntwo')
  })
  works('undo steps back through notes without touching the list', async () => {
    await openNotes()
    await type('- '); await pause(50); await type('milk'); await press('Enter'); await type('eggs')
    await press(`${command}+z`)
    assert.equal(await notes(), '- milk\n- ')
    await press(`${command}+z`, `${command}+z`, `${command}+z`)
    assert.equal(await notes(), '\\- ')
    await press(`${command}+Shift+z`, `${command}+Shift+z`)
    assert.equal(await notes(), '- milk')
    assert.deepEqual(await titles(), ['Trip'])
  })
  works('a pasted picture shows, saves, and can be removed', async () => {
    await openNotes('look')
    await paste({ png: PIXEL })
    await page.locator('.sheet .line img').waitFor()
    assert.match(await notes(), /^look\n!\[\]\(data:image\/png;base64,[^)]+\)\n$/)
    await type('after')
    assert.match(await notes(), /\)\nafter$/)
    await press('Escape')
    await page.reload()
    await page.locator('.item .title').click()
    const image = page.locator('.sheet .line img')
    assert.equal(await image.evaluate((img) => img.naturalWidth), 10)
    await image.click()
    await press('Backspace')
    assert.equal(await notes(), 'look\nafter')
    await press(`${command}+z`)
    assert.equal(await image.count(), 1)
  })
  works('a picture the paste event leaves out is read from the clipboard on Linux', async () => {
    await page.addInitScript((png) => {
      const blob = new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' })
      Object.defineProperty(navigator, 'platform', { value: 'Linux x86_64' })
      Object.defineProperty(navigator, 'clipboard', { value: { read: async () => [{ types: ['image/png'], getType: async () => blob }] } })
    }, PIXEL)
    await openNotes('look')
    await press(end)
    await paste({ 'text/plain': 'words' })
    await pause()
    assert.equal(await notes(), 'lookwords')
    for (const parts of [{}, { 'text/html': '<img src="https://example.com/a.png">' }]) {
      await paste(parts)
      await page.locator('.sheet .line img').waitFor()
      assert.match(await notes(), /^lookwords\n!\[\]\(data:image\/png;base64,[^)]+\)\n$/)
      await press('Control+z')
      assert.equal(await notes(), 'lookwords')
    }
  })
  works('the image button adds a file', async () => {
    await openNotes()
    const chooser = page.waitForEvent('filechooser')
    await page.locator('.tools [data-do="image"]').click()
    await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL, 'base64') })
    await page.locator('.sheet .line img').waitFor()
    assert.match(await notes(), /^!\[\]\(data:image\/png/)
  })
  works('lists pasted from a web page stay lists', async () => {
    await openNotes()
    await paste({ 'text/plain': 'x', 'text/html': '<b style="font-weight:normal"><p>Pack</p><ul><li><p><span style="font-weight:700">Tent</span> poles</p></li><ul><li>pegs</li></ul><li>Stove<ul><li>gas</li></ul></li></ul></b><img src=x onerror="window.hacked=1"><script>window.hacked=1</script>' })
    assert.equal(await notes(), 'Pack\n- <b>Tent</b> poles\n  - pegs\n- Stove\n  - gas')
    assert.equal(await page.evaluate(() => window.hacked), undefined)
  })
  works('Markdown pasted as plain text becomes lists', async () => {
    await openNotes('- first')
    await press('Enter')
    await paste({ 'text/plain': '- a\n  - b\n- [x] c' })
    assert.equal(await notes(), '- first\n- a\n  - b\n- [x] c')
  })
  works('notes written before this version look the same', async () => {
    const old = 'Photo has to be < 6 months old & signed.\n\nC:\\temp 2 * 3 * 4 snake_case **not bold**\n1. walk in'
    await openNotes(old)
    await type('.')
    assert.equal(await notes(), old + '.')
    assert.equal(await page.locator('.sheet .line').nth(2).textContent(), 'C:\\temp 2 * 3 * 4 snake_case **not bold**')
  })
  works('whatever is saved reads back the same', async () => {
    const strange = await page.evaluate(() => {
      const bits = ['- ', '  - ', '[ ] ', '[x] ', '\\', '<b>', '</i>', '![](a)', 'a', ' ', '*']
      let seed = 7
      const pick = (n) => (seed = (seed * 48271) % 2147483647) % n
      for (let n = 0; n < 5000; n++) {
        const lines = settleLines(Array.from({ length: 1 + pick(4) }, () => {
          const text = Array.from({ length: pick(6) }, () => bits[pick(bits.length)]).join('')
          const kind = ['text', 'bullet', 'todo'][pick(3)]
          return { kind, depth: kind === 'text' ? 0 : pick(4), done: kind === 'todo' && !pick(2), text, marks: Array.from(text, () => pick(4)).join('') }
        }))
        const back = readNotes(writeNotes(lines))
        const shape = (all) => JSON.stringify(all.map(({ kind, depth, done, text, marks }) => [kind, depth, done, text, marks]))
        if (shape(back) !== shape(lines)) return [shape(lines), writeNotes(lines), shape(back)]
      }
    })
    assert.equal(strange, undefined)
  })
  works('an update is offered, installed on click, and can be tried again', async () => {
    await page.addInitScript(() => {
      window.calls = []
      window.fails = true
      const answers = { load: () => null, newer_version: () => '0.2.0', update: () => window.fails ? Promise.reject('offline') : new Promise(() => {}) }
      window.__TAURI__ = {
        core: { invoke: async (name, value) => { window.calls.push([name, value]); return answers[name]?.() }, convertFileSrc: (name) => name },
        event: { listen: () => {} },
      }
    })
    await page.reload()
    const button = page.locator('#update')
    await button.waitFor()
    assert.match(await button.textContent(), /Update to 0\.2\.0/)
    await add('One')
    await type('Half typed')
    await button.click()
    await page.getByText('Click to try again').waitFor()
    await page.evaluate(() => { window.fails = false })
    await button.click()
    await page.getByText('Updating').waitFor()
    const kept = await page.evaluate(() => window.calls.filter(([name]) => name === 'save').at(-1)[1].doc.boards[0].current.items.map((it) => it.title))
    assert.deepEqual(kept, ['One', 'Half typed'])
  })
  works('no update button when there is nothing newer', async () => {
    assert.equal(await page.locator('#update').isVisible(), false)
  })
  works('Prune shows notes with their lists', async () => {
    await openNotes('- [ ] a\n- [x] b')
    await press('Escape')
    await page.locator('#prune').click()
    assert.equal(await page.locator('.card .line[data-kind="todo"]').count(), 2)
  })
  const PICTURE = `![](data:image/png;base64,${PIXEL})`
  const settle = () => page.waitForFunction(() => !document.querySelector('.sheet'))
  works('Enter and Shift+Enter make new lines, Escape and the X close', async () => {
    await openNotes('one')
    await press('Enter'); await type('two'); await press('Shift+Enter'); await type('three')
    assert.equal(await notes(), 'one\ntwo\nthree')
    await page.locator('.sheet .title').click()
    await press('Enter'); await type('zero')
    assert.equal(await notes(), 'zero\none\ntwo\nthree')
    assert.deepEqual(await titles(), ['Trip'])
    await page.locator('.shut').click(); await settle()
    await page.locator('.item').click()
    await press('Escape'); await settle()
    assert.equal(await notes(), 'zero\none\ntwo\nthree')
  })
  works('clicking anywhere on the page puts the cursor at the nearest text', async () => {
    await openNotes(`one\n- two\n${PICTURE}\nafter`)
    await pause(500)
    const spots = await page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect().toJSON()
      return { page: box(document.querySelector('.sheet .page')), title: box(document.querySelector('.sheet .title')), lines: [...document.querySelectorAll('.sheet .line')].map(box) }
    })
    const left = spots.page.left + 12, right = spots.page.right - 12
    const middle = (box) => box.top + box.height / 2
    const [one, two, image, after] = spots.lines
    for (const [x, y, want] of [
      [left, middle(one), 'Xone\n- two\nIMG\nafter'],
      [right, middle(one), 'oneX\n- two\nIMG\nafter'],
      [left, middle(two), 'one\n- Xtwo\nIMG\nafter'],
      [right, middle(two), 'one\n- twoX\nIMG\nafter'],
      [right, middle(image), 'one\n- two\nIMG\nXafter'],
      [image.right - 20, middle(image), 'one\n- two\nIMG\nXafter'],
      [right, middle(after), 'one\n- two\nIMG\nafterX'],
      [left + 60, spots.page.bottom - 90, 'one\n- two\nIMG\nafterX'],
    ]) {
      assert.equal(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, [x, y]), 'text')
      await page.mouse.click(x, y)
      await type('X')
      assert.equal((await notes()).replace(PICTURE, 'IMG'), want)
      await press('Backspace')
    }
    await page.locator('.sheet .line img').click()
    assert.equal(await page.locator('.line[data-picked]').count(), 1)
    await page.mouse.click(right, middle(spots.title))
    await type('s')
    assert.deepEqual(await titles(), ['Trips'])
    await page.mouse.move(right, middle(two)); await page.mouse.down(); await page.mouse.move(left, middle(one), { steps: 4 }); await page.mouse.up()
    await type('Z')
    assert.equal((await notes()).replace(PICTURE, 'IMG'), 'Z\nIMG\nafter')
  })
  works('a long note runs edge to edge and its end clears the buttons', async () => {
    await openNotes(Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n'))
    await pause(700)
    const edges = () => page.evaluate(() => ['.sheet', '.sheet .page', '.foot button', '.sheet .line:last-child'].map((name) => document.querySelector(name).getBoundingClientRect().toJSON()))
    const [sheet, area, button, last] = await edges()
    assert.deepEqual([area.top, area.bottom], [sheet.top, sheet.bottom])
    assert.ok(last.bottom <= button.top)
  })
  works('right-clicking an item deletes it, here or in the archive', async () => {
    await add('One', 'Two', 'Three')
    await page.locator('.item').nth(1).click({ button: 'right' })
    assert.deepEqual(await titles(), ['One', 'Two', 'Three'])
    await press('Escape')
    assert.equal(await page.locator('.menu').count(), 0)
    await page.locator('.item').nth(1).click({ button: 'right' })
    await page.locator('.menu button', { hasText: 'Delete' }).click()
    assert.deepEqual(await titles(), ['One', 'Three'])
    await page.locator('#say button').click()
    assert.deepEqual(await titles(), ['One', 'Two', 'Three'])
    await page.locator('#archive').click()
    const archived = async () => (await openBoard()).archive.map((m) => m.items.map((it) => it.title))
    await choose('My board', 'View archive')
    await page.locator('#past .row').click()
    await page.locator('.item').first().click({ button: 'right' })
    await page.locator('.menu button', { hasText: 'Delete' }).click()
    assert.deepEqual(await archived(), [['Two', 'Three']])
    await page.locator('#past .row').click({ button: 'right' })
    await page.locator('.menu button', { hasText: 'Delete' }).click()
    assert.deepEqual(await archived(), [])
    await page.locator('#say button').click()
    assert.deepEqual(await archived(), [['Two', 'Three']])
  })
  works('an open note fills the page and gives it back', async () => {
    await openNotes('one')
    await pause(700)
    const [sheet, main] = await page.evaluate(() => ['.sheet', '#main'].map((name) => document.querySelector(name).getBoundingClientRect().toJSON()))
    assert.ok(sheet.width >= main.width - 16 && sheet.height >= main.height - 16)
    assert.equal(await page.locator('#board').evaluate((el) => getComputedStyle(el).opacity), '0')
    await page.locator('.shut').click(); await settle(); await pause()
    assert.equal(await page.locator('#board').evaluate((el) => getComputedStyle(el).opacity), '1')
    await page.locator('.item').click()
    await press('Escape', 'Enter', 'Escape'); await settle()
    assert.equal(await page.locator('#bar #say').count(), 1)
  })
  works('an item can be checked off from its open note', async () => {
    await openNotes('one')
    await page.locator('.sheet .check').click()
    assert.equal((await saved())[0].done, true)
    await press('Escape'); await settle()
    assert.equal(await page.locator('.item.done').count(), 1)
  })
  works('pictures show at full strength', async () => {
    await openNotes(PICTURE)
    await pause(700)
    const faded = () => page.evaluate(() => { let el = document.querySelector('.line img'); for (; el; el = el.parentElement) if (getComputedStyle(el).opacity !== '1') return el.className })
    assert.equal(await faded(), undefined)
  })
  works('Download hands over the note with its lists and pictures', async () => {
    await openNotes(`- [x] <b>a</b>b\n${PICTURE}`)
    await page.evaluate(() => { store.savePdf = async (note) => { window.sent = note; return '<i>Trip.pdf' } })
    await page.locator('.save').click()
    await page.locator('.say', { hasText: 'Saved \u201c<i>Trip.pdf\u201d to Downloads' }).waitFor()
    const { title, lines } = await page.evaluate(() => window.sent)
    assert.equal(title, 'Trip')
    assert.deepEqual(lines.map(({ kind, done, runs, src }) => [kind, done, runs, src]), [
      ['todo', true, [{ bits: 1, text: 'a' }, { bits: 0, text: 'b' }], undefined],
      ['image', false, [], PICTURE.slice(4, -1)],
    ])
  })
  works('Clean archives what is checked off and keeps the rest', async () => {
    await add('One', 'Two', 'Three')
    assert.equal(await page.locator('#clean').isDisabled(), true)
    await page.locator('.item .check').nth(1).click()
    await page.locator('#clean').click()
    const all = async () => { const { current, archive } = await openBoard(); return [current, ...archive].map((m) => m.items.map((it) => it.title)) }
    assert.deepEqual(await all(), [['One', 'Three'], ['Two']])
    await page.locator('#say button').click()
    assert.deepEqual(await all(), [['One', 'Two', 'Three']])
  })

  works('lists saved before boards open as the first board', async () => {
    const list = (id, title) => ({ id, startedAt: 1, items: [{ id: id + '1', q: 0, title, notes: '', done: false }] })
    await page.evaluate(([key, doc]) => localStorage.setItem(key, JSON.stringify(doc)), [KEY, { current: list('m', 'Now'), archive: [{ ...list('n', 'Then'), archivedAt: 2 }] }])
    await page.reload()
    assert.deepEqual(await names(), ['My board'])
    assert.deepEqual(await page.locator('.item .title').allTextContents(), ['Now'])
    await choose('My board', 'View archive')
    await page.locator('#past .row').click()
    assert.deepEqual(await page.locator('.item .title').allTextContents(), ['Then'])
  })
  works('each board keeps its own list and archive', async () => {
    await add('One')
    await addBoard('Work')
    assert.deepEqual(await names(), ['My board', 'Work'])
    assert.equal(await page.locator('.item').count(), 0)
    await add('Two')
    await page.locator('#archive').click()
    await add('Three')
    await page.locator('.slot', { hasText: 'My board' }).click()
    assert.deepEqual(await page.locator('.pane .item .title').allTextContents(), ['One'])
    await page.reload()
    assert.deepEqual(await page.locator('.pane .item .title').allTextContents(), ['One'])
    await choose('My board', 'View archive')
    assert.equal(await page.locator('#none').isVisible(), true)
    await page.locator('#back').click()
    await choose('Work', 'View archive')
    assert.equal(await page.locator('#back').textContent(), 'Work')
    assert.deepEqual(await page.locator('.pane .item .title').allTextContents(), ['Three'])
    await page.locator('#past .row').click()
    assert.deepEqual(await page.locator('.pane .item .title').allTextContents(), ['Two'])
    await page.locator('#back').click()
    assert.deepEqual(await page.locator('.pane .item .title').allTextContents(), ['Three'])
    assert.deepEqual(await names(), ['My board', 'Work'])
  })
  works('one click switches boards even while an item is being typed', async () => {
    await addBoard('Work')
    await input().click()
    await type('Half typed')
    await page.locator('.slot', { hasText: 'My board' }).click()
    assert.deepEqual((await boards()).map((b) => b.current.items.map((it) => it.title)), [[], ['Half typed']])
    assert.equal((await openBoard()).name, 'My board')
  })
  works('renaming saves as you type, and Escape or an empty name keeps the old one', async () => {
    await choose('My board', 'Rename')
    await type('Home')
    assert.equal((await openBoard()).name, 'Home')
    await press('Enter')
    assert.deepEqual(await names(), ['Home'])
    await choose('Home', 'Rename')
    await type('Oops'); await press('Escape')
    assert.deepEqual(await names(), ['Home'])
    await choose('Home', 'Rename')
    await press('Backspace', 'Enter')
    assert.deepEqual(await names(), ['Home'])
    await press(`${command}+z`)
    assert.deepEqual(await names(), ['My board'])
  })
  works('deleting a board can be undone, and the last one cannot be deleted', async () => {
    await add('One')
    await page.locator('.slot .more').click()
    assert.deepEqual(await page.locator('.menu button').allTextContents(), ['View archive', 'Rename'])
    await press('Escape')
    await addBoard('Work')
    await add('Two')
    await choose('Work', 'Delete')
    assert.deepEqual(await names(), ['My board'])
    assert.deepEqual(await page.locator('.item .title').allTextContents(), ['One'])
    await page.locator('#say button').click()
    assert.deepEqual(await names(), ['My board', 'Work'])
    assert.deepEqual(await page.locator('.item .title').allTextContents(), ['Two'])
  })
  const dragTo = async (title, target, drop = true) => {
    const from = await page.locator('.pane .item', { hasText: title }).boundingBox()
    const to = await target.boundingBox()
    await page.mouse.move(from.x + 60, from.y + 12)
    await page.mouse.down()
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 })
    await pause(120)
    if (drop) await page.mouse.up()
  }
  const lists = async () => (await boards()).map((b) => b.current.items.map((it) => `${it.q} ${it.title}`))
  const slot = (name) => page.locator('.slot', { hasText: name })
  works('dragging an item onto a board moves it there, notes and box included', async () => {
    await addBoard('Work')
    await add('Old')
    await page.locator('.item .check').click()
    await slot('My board').click()
    await add('Stay')
    await press('Escape')
    await input(3).click(); await type('Go'); await press('Enter', 'Escape')
    await page.locator('.item', { hasText: 'Go' }).click()
    await press('Enter'); await type('a note'); await press('Escape')
    await page.waitForFunction(() => !document.querySelector('.sheet'))
    await dragTo('Go', slot('Work'), false)
    await page.locator('.slot.into', { hasText: 'Work' }).waitFor()
    assert.equal(await page.locator('.pane.target').count(), 0)
    await page.mouse.up()
    assert.deepEqual(await lists(), [['0 Stay'], ['3 Go', '0 Old']])
    assert.equal((await boards())[1].current.items[0].notes, 'a note')
    assert.equal((await openBoard()).name, 'My board')
    await page.waitForFunction(() => !document.querySelector('.ghost, .slot.into, .leaving'))
    await page.locator('#say button').click()
    assert.deepEqual(await lists(), [['0 Stay', '3 Go'], ['0 Old']])
    assert.equal((await openBoard()).name, 'My board')
    await page.locator('.pane .item', { hasText: 'Go' }).waitFor()
    await press(`${command}+Shift+z`)
    assert.deepEqual(await lists(), [['0 Stay'], ['3 Go', '0 Old']])
    await slot('Work').click()
    assert.deepEqual(await page.locator('.pane .item .title').allTextContents(), ['Old', 'Go'])
  })
  works('dragging within a board, over its own row, or out of a board and back stays put', async () => {
    await addBoard('Work')
    await slot('My board').click()
    await add('One')
    await press('Escape')
    await dragTo('One', slot('My board'))
    assert.deepEqual(await lists(), [['0 One'], []])
    await page.waitForFunction(() => !document.querySelector('.ghost'))
    await input(1).click(); await type('Two'); await press('Enter'); await type('Three'); await press('Enter', 'Escape')
    await dragTo('Two', page.locator('#update').locator('xpath=..').locator('.lights'))
    assert.deepEqual(await lists(), [['0 One', '1 Two', '1 Three'], []])
    await page.waitForFunction(() => !document.querySelector('.ghost'))
    await dragTo('One', slot('Work'), false)
    const box = await page.locator('.pane[data-q="3"]').boundingBox()
    await page.locator('.slot.into').waitFor()
    await page.mouse.move(box.x + 80, box.y + 80, { steps: 8 })
    await page.locator('.pane[data-q="3"].target').waitFor()
    assert.equal(await page.locator('.slot.into').count(), 0)
    await page.mouse.up()
    assert.deepEqual(await lists(), [['1 Two', '1 Three', '3 One'], []])
  })
  works('dragging the current list while the archive is showing lends the boards to drop on', async () => {
    await addBoard('Work')
    await slot('My board').click()
    await add('One')
    await press('Escape')
    const work = await slot('Work').boundingBox()
    await choose('My board', 'View archive')
    await dragTo('One', { boundingBox: async () => work })
    assert.deepEqual(await lists(), [[], ['0 One']])
    await page.locator('#shelf').waitFor()
  })
  works('dragging out of the archive moves the item to any board and leaves it to do', async () => {
    await addBoard('Work')
    await slot('My board').click()
    await add('One', 'Two', 'Three')
    await press('Escape')
    await page.locator('.item .check').first().click()
    await page.locator('#archive').click()
    const [mine, work] = [await slot('My board').boundingBox(), await slot('Work').boundingBox()]
    const archived = async () => (await boards())[0].archive.map((m) => m.items.map((it) => it.title).sort())
    await choose('My board', 'View archive')
    await page.locator('#past .row').click()
    await page.waitForFunction(() => !document.querySelector('.fly'))
    await dragTo('One', { boundingBox: async () => work })
    assert.deepEqual(await lists(), [[], ['0 One']])
    assert.equal((await boards())[1].current.items[0].done, false)
    assert.deepEqual(await archived(), [['Three', 'Two']])
    await page.locator('#shelf').waitFor()
    assert.equal(await page.locator('#past .row').getAttribute('aria-current'), 'true')
    await dragTo('Two', { boundingBox: async () => mine })
    assert.deepEqual(await lists(), [['0 Two'], ['0 One']])
    await page.locator('#shelf').waitFor()
    await press(`${command}+z`, `${command}+z`)
    assert.deepEqual(await lists(), [[], []])
    assert.deepEqual(await archived(), [['One', 'Three', 'Two']])
    assert.equal(await page.locator('#past .row').getAttribute('aria-current'), 'true')
    await page.locator('.pane .item', { hasText: 'Two' }).waitFor()
    await pause(500)
    const before = await boards()
    await dragTo('Two', page.locator('.pane[data-q="3"]'))
    assert.deepEqual(await boards(), before)
    await page.locator('#shelf').waitFor()
    await page.waitForFunction(() => !document.querySelector('.ghost, .held, .pane.target'))
    await page.locator('.pane .item', { hasText: 'Two' }).click()
    await page.locator('.sheet').waitFor()
  })
  works('undo and redo go to the board they change', async () => {
    await add('One')
    await addBoard('Work')
    await page.locator('.slot', { hasText: 'My board' }).click()
    await add('Two')
    await press('Escape')
    await page.locator('.slot', { hasText: 'Work' }).click()
    await press(`${command}+z`)
    assert.equal((await openBoard()).name, 'My board')
    assert.deepEqual(await titles(), ['One'])
    await page.locator('.slot', { hasText: 'Work' }).click()
    await press(`${command}+Shift+z`)
    assert.equal((await openBoard()).name, 'My board')
    assert.deepEqual(await titles(), ['One', 'Two'])
    await press(`${command}+z`, `${command}+z`)
    assert.deepEqual(await names(), ['My board'])
    await press(`${command}+Shift+z`)
    assert.deepEqual(await names(), ['My board', 'Work'])
  })
})
