// Run compiled tournament logic without a window or a Phaser canvas.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
const { values } = parseArgs({
  options: {
    players: { type: 'string', default: '10' },
    rounds: { type: 'string', default: '10' },
    seed: { type: 'string', default: '42' },
    mode: { type: 'string', default: 'mix' },
    fog: { type: 'boolean' },
    out: { type: 'string', default: 'league-results.json' },
  },
})
const players = Number(values.players),
  rounds = Number(values.rounds),
  seed = Number(values.seed)
if (
  !Number.isInteger(players) ||
  players < 2 ||
  players > 10 ||
  !Number.isInteger(rounds) ||
  rounds < 1 ||
  rounds > 1000 ||
  !Number.isInteger(seed) ||
  seed < 0 ||
  seed > 2147483647 ||
  !['mix', 'deathmatch', 'zone', 'royale'].includes(values.mode)
) {
  throw Error(
    'Проверьте --players 2…10, --rounds 1…1000, --seed 0…2147483647, --mode mix|deathmatch|zone|royale',
  )
}
// The WASM cache and browser profile can exceed a small system tmpfs quota.
if (!process.env.TMPDIR) {
  const temp = resolve('node_modules/.cache/tankbots')
  await mkdir(temp, { recursive: true })
  process.env.TMPDIR = temp
}
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME })
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/?headless=1')
  await page.waitForSelector('#roster .player')
  for (let i = 0; i < Math.abs(players - 6); i++) await page.click(players > 6 ? '#plus' : '#minus')
  if (values.fog) await page.check('#fog')
  await page.click('#cup')
  await page.fill('#rounds', String(rounds))
  await page.fill('#seriesSeed', String(seed))
  await page.selectOption('#seriesMode', values.mode)
  await page.click('#seriesRun')
  const progress = setInterval(
    () =>
      page
        .innerText('#seriesStatus')
        .then(console.log)
        .catch(() => {}),
    15000,
  )
  try {
    await page.waitForFunction(() => !document.querySelector('#rounds').disabled, null, { timeout: 0 })
  } finally {
    clearInterval(progress)
  }
  const status = await page.innerText('#seriesStatus')
  if (!status.startsWith('Завершено')) throw Error(status)
  const download = page.waitForEvent('download')
  await page.click('#export')
  const file = await download
  await file.saveAs(values.out)
  console.log(status, await page.innerText('#ratings'), values.out)
} finally {
  await browser?.close()
  await server.close()
}
