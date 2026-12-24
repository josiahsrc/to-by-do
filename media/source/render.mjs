import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const FPS = 50
const SIZE = { width: 1920, height: 1280 }
const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../..')
const work = resolve(process.argv[2])
const stills = process.argv[3]?.split(',').map(Number)
const { chromium } = createRequire(join(work, 'package.json'))('playwright-core')
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.ttf': 'font/ttf' }

const server = createServer(async (request, response) => {
  const path = join(repo, new URL(request.url, 'http://x').pathname)
  try {
    const body = await readFile(path)
    response.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body)
  } catch {
    response.writeHead(404).end()
  }
}).listen(0, '127.0.0.1')
await new Promise((done) => server.once('listening', done))

async function findShell() {
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  const builds = (await readdir(cache).catch(() => [])).filter((name) => name.startsWith('chromium_headless_shell-')).sort().reverse()
  for (const build of builds) {
    for (const folder of await readdir(join(cache, build))) {
      const path = join(cache, build, folder, 'chrome-headless-shell')
      if (await stat(path).catch(() => null)) return path
    }
  }
}

const frames = join(work, stills ? 'stills' : 'frames')
await rm(frames, { recursive: true, force: true })
await mkdir(frames, { recursive: true })

const browser = await chromium.launch({ executablePath: await findShell(), args: ['--force-color-profile=srgb', '--hide-scrollbars'] })
const page = await browser.newPage({ viewport: SIZE, colorScheme: 'light' })
page.on('pageerror', (error) => { throw error })
await page.addInitScript({ path: join(here, 'clock.js') })
await page.goto(`http://127.0.0.1:${server.address().port}/media/source/stage.html`)
await page.evaluate(() => window.ready)
const { length, input } = await page.evaluate(() => window.film)
const lens = await page.context().newCDPSession(page)
const total = Math.round(length * FPS)
const wanted = stills && new Set(stills.map((t) => Math.round(t * FPS)))
const queue = [...input].sort((a, b) => a[0] - b[0])

for (let n = 0; n < total; n++) {
  const t = n / FPS
  const spot = await page.evaluate(([t, ms]) => {
    const app = document.querySelector('iframe').contentWindow
    app.tick(ms)
    app.pose()
    return window.draw(t)
  }, [t, 1000 / FPS])
  await page.mouse.move(spot.x, spot.y)
  while (queue.length && queue[0][0] <= t + 1e-6) {
    const [, what] = queue.shift()
    if (what === 'down' || what === 'up') await page.mouse[what]()
    else await page.keyboard.press(what)
  }
  await page.evaluate(async (t) => {
    const app = document.querySelector('iframe').contentWindow
    app.pose()
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
    app.pose()
    window.draw(t)
  }, t)
  if (wanted && !wanted.has(n)) continue
  const { data } = await lens.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })
  await writeFile(join(frames, stills ? `${t.toFixed(2).padStart(5, '0')}.png` : `${String(n).padStart(5, '0')}.png`), Buffer.from(data, 'base64'))
}
await browser.close()
server.close()

if (!stills) {
  const input = ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(frames, '%05d.png')]
  const rough = join(work, 'rough.gif')
  execFileSync('ffmpeg', [...input,
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(here, '../to-by-do.mp4')])
  execFileSync('ffmpeg', [...input,
    '-filter_complex', "select='not(mod(n,2))',scale=1080:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:reserve_transparent=1[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
    '-r', String(FPS / 2), rough])
  execFileSync(join(work, 'node_modules/gifsicle/vendor/gifsicle'), ['-O3', '--lossy=20', rough, '-o', join(here, '../to-by-do.gif')], { stdio: ['ignore', 'inherit', 'ignore'] })
}
