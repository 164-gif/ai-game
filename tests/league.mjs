import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
const browser = await chromium.launch({ executablePath: process.env.CHROME })
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
page.on('pageerror', (err) => console.error(err))
page.on('console', (e) => {
  if (e.type() === 'error') console.log(e.text())
})
try {
  await mkdir('test-output', { recursive: true })
  await page.goto(process.env.URL || 'http://127.0.0.1:5173/')
  for (let i = 0; i < 4; i++) await page.click('#minus')
  await page.check('#fog')
  await page.click('[data-rule=zone]')
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-output/zone.png' })
  await page.locator('.edit').first().click()
  await page.waitForSelector('#editor[open]')
  await page.setInputFiles('#file', 'examples/oracle.py')
  await page.waitForFunction(() => document.querySelector('#filename').textContent === 'oracle.py')
  await page.click('#check')
  await page.waitForFunction(() => !document.querySelector('#check').disabled)
  console.log(await page.innerText('#error'))
  assert.match(await page.innerText('#error'), /без ошибок/)
  await page.click('#save')
  await page.click('#cup')
  await page.fill('#rounds', '3')
  await page.click('#seriesRun')
  await page.waitForFunction(
    () => document.querySelector('#seriesRun').textContent === 'Начать турнир',
    null,
    { timeout: 100000 },
  )
  console.log(await page.innerText('#league'))
  assert.match(await page.innerText('#seriesStatus'), /Завершено/)
  await page.screenshot({ path: 'test-output/league.png' })
  const result = page.waitForEvent('download')
  await page.click('#export')
  const json = JSON.parse(await readFile(await (await result).path(), 'utf8'))
  assert.equal(json.completed, 3)
  assert.equal(Object.keys(json.players[0].memory).length, 3)
  await page.click('#league .close')
  await page.click('[data-rule=royale]')
  await page.click('[data-speed="4"]')
  await page.click('#play')
  await page.waitForSelector('#results[open]', { timeout: 65000 })
  console.log(await page.innerText('#results'))
  assert.doesNotMatch(await page.innerText('#results'), /Ошибка/)
} finally {
  await browser.close()
}
