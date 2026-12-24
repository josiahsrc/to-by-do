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
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).current.items, KEY)
  const titles = async () => (await saved()).map((it) => it.title)
  const notes = async () => (await saved())[0].notes
  const input = (q = 0) => page.locator(`.pane[data-q="${q}"] .add input`)
  const add = async (...names) => { await input().click(); for (const name of names) { await type(name); await press('Enter') } }
  const openNotes = async (source = '') => {
    await page.evaluate(([key, source]) => localStorage.setItem(key, JSON.stringify({ current: { id: 'm', startedAt: 1, items: [{ id: 'a', q: 0, title: 'Trip', notes: source, done: false }] }, archive: [] })), [KEY, source])
    await page.reload()
    await page.locator('.item .title').click()
    await press('Enter')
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
  works('Clean up choices survive closing the app halfway', async () => {
    await add('One', 'Two', 'Three')
    await page.locator('#cleanUp').click()
    await press('ArrowLeft'); await pause()
    await press('ArrowRight'); await pause()
    assert.deepEqual(await titles(), ['Two', 'Three'])
    await page.reload()
    assert.deepEqual(await page.locator('.item .title').allTextContents(), ['Two', 'Three'])
  })
  works('going back a card in Clean up restores the item', async () => {
    await add('One', 'Two')
    await page.locator('#cleanUp').click()
    await press('ArrowLeft'); await pause()
    assert.deepEqual(await titles(), ['Two'])
    await press(`${command}+z`)
    assert.deepEqual(await titles(), ['One', 'Two'])
  })

  works('dash and space makes a list, Enter continues it, Enter twice ends it', async () => {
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
    await page.locator('.item.open .line').first().click({ position: { x: 8, y: 10 } })
    assert.equal(await notes(), '- [x] passport\n- [ ] visa')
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
    await page.locator('.item.open .line img').waitFor()
    assert.match(await notes(), /^look\n!\[\]\(data:image\/png;base64,[^)]+\)\n$/)
    await type('after')
    assert.match(await notes(), /\)\nafter$/)
    await press('Escape')
    await page.reload()
    await page.locator('.item .title').click()
    const image = page.locator('.item.open .line img')
    assert.equal(await image.evaluate((img) => img.naturalWidth), 10)
    await image.click()
    await press('Backspace')
    assert.equal(await notes(), 'look\nafter')
    await press(`${command}+z`)
    assert.equal(await image.count(), 1)
  })
  works('the image button adds a file', async () => {
    await openNotes()
    const chooser = page.waitForEvent('filechooser')
    await page.locator('.tools [data-do="image"]').click()
    await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(PIXEL, 'base64') })
    await page.locator('.item.open .line img').waitFor()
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
    assert.equal(await page.locator('.item.open .line').nth(2).textContent(), 'C:\\temp 2 * 3 * 4 snake_case **not bold**')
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
    const kept = await page.evaluate(() => window.calls.filter(([name]) => name === 'save').at(-1)[1].doc.current.items.map((it) => it.title))
    assert.deepEqual(kept, ['One', 'Half typed'])
  })
  works('no update button when there is nothing newer', async () => {
    assert.equal(await page.locator('#update').isVisible(), false)
  })
  works('Clean up shows notes with their lists', async () => {
    await openNotes('- [ ] a\n- [x] b')
    await press('Escape')
    await page.locator('#cleanUp').click()
    assert.equal(await page.locator('.card .line[data-kind="todo"]').count(), 2)
  })
})
