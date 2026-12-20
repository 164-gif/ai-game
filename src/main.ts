import legacy from '../examples/hunter.py?raw'
import './style.css'
import {
  createIcons,
  createElement,
  CircleQuestionMark,
  Maximize,
  Volume2,
  VolumeX,
  Map as MapIcon,
  Timer,
  ChevronDown,
  Users,
  Minus,
  Plus,
  CodeXml,
  Play,
  Pause,
  Square,
  Upload,
  Download,
  RotateCcw,
  Trophy,
  X,
  TriangleAlert,
  Swords,
  Crown,
  Flag,
  Shuffle,
} from 'lucide'
import { Tournament } from './tournament'
import promptText from '../docs/ai-bot-prompt.md?raw'
import { maps } from './maps'
import { colors, defaults, Brain, type Player } from './bots'
import {
  safeArea,
  Game,
  TICKS,
  TICKS_PER_SECOND,
  modes,
  compare,
  type Mode,
  type Command,
  type Direction,
} from './game'
import { tiles, paintTank, surface } from './pixels'
import { syncView, suspendView, startView, showBoard, stepView, speed, freeze } from './view'

const $ = (id: string) => document.getElementById(id)!
const button = (id: string) => $(id) as HTMLButtonElement
const dialog = (id: string) => $(id) as HTMLDialogElement
const map = $('map') as HTMLSelectElement
const play = button('play')
const roster = $('roster')
createIcons({
  icons: {
    CircleHelp: CircleQuestionMark,
    Maximize,
    Map: MapIcon,
    Timer,
    ChevronDown,
    Users,
    Minus,
    Plus,
    CodeXml,
    Play,
    Square,
    Upload,
    Download,
    RotateCcw,
    Trophy,
    Swords,
    Flag,
    Crown,
    Shuffle,
    X,
  },
})
document
  .querySelectorAll<HTMLButtonElement>('.close')
  .forEach((b) => (b.onclick = () => b.closest('dialog')!.close()))

let slots = Array.from({ length: 10 }, (_, i) => defaults(i)),
  count = 6,
  mapId = 0
let phase: 'setup' | 'loading' | 'race' | 'pause' | 'finished' = 'setup'
let game: Game,
  rate = 1,
  sound = false,
  audio: AudioContext | undefined
let brains: (Brain | undefined)[] = []
let errors: string[] = []
let timer: number | undefined
let rules: Mode = 'deathmatch',
  fog = false,
  seed = 44
const fogInput = $('fog') as HTMLInputElement
let lastTime = 0,
  accumulated = 0
let commands: Command[] = []
let pending: boolean[] = [],
  nextDecision: number[] = []
const custom = new Set<number>()
const turret: (Direction | undefined)[] = []
const keys = new Set<string>()
const storage = 'tankbots.v1'
try {
  const saved = JSON.parse(localStorage.getItem(storage) || 'null')
  if (saved?.slots?.length === 10) {
    ;({ count, mapId, sound } = saved)
    if (Object.hasOwn(modes, saved.rules)) rules = saved.rules
    fog = saved.fog ?? false
    seed = saved.seed ?? 44
    slots = slots.map((base, i) => {
      const old = saved.slots[i]
      const edited = saved.custom ? saved.custom.includes(i) : old.code !== legacy
      if (edited) {
        custom.add(i)
        return old
      }
      return { ...base, name: i === 0 && old.name === 'Blitz' ? base.name : old.name, mode: old.mode }
    })
  }
} catch {}
function persist() {
  try {
    localStorage.setItem(
      storage,
      JSON.stringify({ slots, count, mapId, sound, rules, fog, seed, custom: [...custom] }),
    )
  } catch {
    alert('Не удалось сохранить в браузере. Скачайте свои программы в редакторе.')
  }
}
function beep(frequency: number, duration: number, volume = 0.05) {
  if (!audio || !sound) return
  const o = audio.createOscillator(),
    gain = audio.createGain()
  o.type = 'square'
  o.frequency.setValueAtTime(frequency, audio.currentTime)
  o.frequency.exponentialRampToValueAtTime(frequency / 3, audio.currentTime + duration)
  gain.gain.setValueAtTime(volume, audio.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + duration)
  o.connect(gain)
  gain.connect(audio.destination)
  o.start()
  o.stop(audio.currentTime + duration)
}
function updateSound() {
  $('sound').replaceChildren(createElement(sound ? Volume2 : VolumeX))
  $('sound').title = sound ? 'Выключить звук' : 'Включить звук'
}
$('sound').onclick = () => {
  sound = !sound
  if (sound) audio ??= new AudioContext()
  updateSound()
  persist()
  beep(680, 0.14)
}
updateSound()
$('full').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
if (!document.fullscreenEnabled) $('full').hidden = true
document.onfullscreenchange = () => {
  $('full').title = document.fullscreenElement ? 'Выйти из полноэкранного режима' : 'На весь экран'
}
for (const [i, tile] of Object.values(tiles()).entries()) {
  const div = document.createElement('div')
  div.append(
    tile[0],
    ['Кирпич разрушается', 'Сталь держит удар', 'Кусты проходимы', 'Вода пропускает пули'][i],
  )
  $('legend').append(div)
}
$('help').onclick = () => {
  if (phase === 'race') pause()
  dialog('guide').showModal()
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('.copyPrompt')) {
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(promptText)
      btn.textContent = 'Промпт скопирован'
    } catch {
      download('tankbots-prompt.md', promptText)
      btn.textContent = 'Промпт скачан'
    }
    setTimeout(() => (btn.textContent = 'Скопировать промпт для ИИ'), 2200)
  }
}
function download(name: string, contents: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([contents], { type: 'text/plain;charset=utf-8' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const tabs = document.querySelectorAll<HTMLButtonElement>('[data-rule]')
function lock(on: boolean) {
  for (const tab of tabs) {
    tab.disabled = on
    tab.setAttribute('aria-pressed', String(tab.dataset.rule === rules))
  }
  fogInput.checked = fog
  fogInput.disabled = on
  button('cup').disabled = on
  $('reroll').hidden = mapId !== 3 || on
  map.disabled = on
}
tabs.forEach(
  (b) =>
    (b.onclick = () => {
      rules = b.dataset.rule as Mode
      setup()
    }),
)
fogInput.onchange = () => {
  fog = fogInput.checked
  setup()
}
$('reroll').onclick = () => {
  seed = Math.floor(Math.random() * 2 ** 31)
  setup()
}
maps.forEach((m, i) => map.add(new Option(m.name, String(i))))
map.onchange = () => {
  mapId = +map.value
  if (mapId === 3) seed = Math.floor(Math.random() * 2 ** 31)
  setup()
}
$('minus').onclick = () => {
  if (count > 2) {
    count--
    setup()
  }
}
$('plus').onclick = () => {
  if (count >= 10) return
  const player = slots[count]
  if (slots.slice(0, count).some((p) => p.mode === player.mode)) player.mode = 'python'
  count++
  setup()
  roster.scrollTop = roster.scrollHeight
}
document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach(
  (b) =>
    (b.onclick = () => {
      document.querySelector('.speeds .selected')?.classList.remove('selected')
      b.classList.add('selected')
      rate = Number(b.dataset.speed)
      speed(rate)
    }),
)
function clock() {
  const s = Math.ceil((TICKS - game.tick) / TICKS_PER_SECOND)
  const value = [Math.floor(s / 60), s % 60].map((v) => String(v).padStart(2, '0')).join(':')
  if ($('time').textContent !== value) $('time').textContent = value
}
function score() {
  clock()
  if (rules === 'royale') {
    const next = safeArea(game.tick).next
    $('scoreTitle').textContent =
      game.tanks.filter((t) => t.hp).length +
      ' в бою' +
      (next ? ' · сужение ' + Math.ceil((next - game.tick) / 100) + ' с' : ' · финал')
  }
  for (const t of game.tanks) {
    const row = roster.children[t.id] as HTMLElement
    if (t.disabled) continue
    const detail = t.hp
      ? '♥'.repeat(t.hp) + '  ⚡' + t.energy + (t.shield ? ' ◇' : t.boost ? ' »' : '')
      : rules === 'royale'
        ? 'Выбыл'
        : 'Возврат · ' + Math.ceil(t.respawn / TICKS_PER_SECOND) + ' с'
    const metric = rules === 'zone' ? (t.control / 100).toFixed(1) : String(t.kills)
    const sub = row.querySelector('small')!,
      score = row.querySelector('.score')!
    if (sub.textContent !== detail) sub.textContent = detail
    if (score.textContent !== metric) score.textContent = metric
    row.classList.toggle('out', !t.hp && rules === 'royale')
    row.classList.toggle('holding', game.owner === t.id)
  }
}
function drawRoster() {
  const setupMode = phase === 'setup'
  $('caption').textContent = setupMode ? 'Игроки' : 'Счёт'
  $('stepper').hidden = !setupMode
  $('scoreTitle').hidden = setupMode
  $('scoreTitle').textContent =
    rules === 'zone' ? 'Зона · с' : rules === 'royale' ? 'Фраги · 1 жизнь' : 'Фраги'
  $('count').textContent = String(count)
  button('minus').disabled = count <= 2
  button('plus').disabled = count >= 10
  roster.dataset.size = count > 6 ? 'max' : 'regular'
  roster.replaceChildren(
    ...slots.slice(0, count).map((p, id) => {
      const row = document.createElement('div')
      row.className = 'player'
      const c = surface(26, 26)
      c.translate(26, 0)
      c.rotate(Math.PI / 2)
      c.drawImage(paintTank(colors[id]), 0, 0)
      const info = document.createElement('div')
      info.className = 'identity'
      const title = document.createElement('strong')
      title.style.color = colors[id]
      title.textContent = p.name
      const sub = document.createElement('small')
      info.append(title, sub)
      row.append(c.canvas, info)
      if (setupMode) {
        if (p.mode === 'python') {
          const icon = new Image()
          icon.src = `${import.meta.env.BASE_URL}python.svg`
          icon.alt = ''
          sub.append(icon, p.file)
        } else sub.textContent = p.mode === 'wasd' ? 'WASD + Space' : '↑←↓→ + Enter'
        const edit = document.createElement('button')
        edit.className = 'edit'
        edit.title = 'Настроить ' + p.name
        edit.append(createElement(CodeXml))
        edit.onclick = async () => {
          const editor = await import('./editor')
          if (phase === 'setup')
            editor.edit(id, slots.slice(0, count), mapId, rules, fog, seed, (value) => {
              const base = defaults(id)
              if (base.code === value.code && base.file === value.file) custom.delete(id)
              else custom.add(id)
              slots[id] = value
              setup()
            })
        }
        row.append(edit)
      } else {
        const result = document.createElement('span')
        result.className = 'score'
        result.textContent = '0'
        sub.style.color = colors[id]
        row.append(result)
      }
      return row
    }),
  )
}
function notice(message = '') {
  $('overlay').hidden = !message
  $('notice').textContent = message
}
function stop() {
  window.clearTimeout(timer)
  brains.forEach((b) => b?.stop())
  brains = []
  keys.clear()
}
function setup() {
  stop()
  phase = 'setup'
  game = new Game(count, mapId, rules, fog, seed)
  showBoard(
    game,
    slots.slice(0, count).map((p) => p.name),
  )
  lock(false)
  map.value = String(mapId)
  $('mapname').textContent = maps[mapId].name
  $('reset').hidden = true
  play.disabled = false
  play.replaceChildren(createElement(Play), 'Начать бой')
  notice()
  drawRoster()
  clock()
  persist()
}
function fault(id: number, error: unknown) {
  errors[id] = String(error)
  brains[id]?.stop()
  brains[id] = undefined
  game.disable(id)
  const row = roster.children[id]
  row.querySelector('small')!.textContent = 'Ошибка кода'
  const warning = document.createElement('button')
  warning.className = 'edit'
  warning.title = 'Показать ошибку'
  warning.append(createElement(TriangleAlert))
  warning.onclick = () => {
    if (phase === 'race') pause()
    $('trace').textContent = errors[id]
    dialog('fault').showModal()
  }
  row.querySelector('.score')!.replaceWith(warning)
}
async function start() {
  stop()
  if (sound) audio ??= new AudioContext()
  const match = (game = new Game(count, mapId, rules, fog, seed))
  errors = []
  commands = []
  pending = []
  nextDecision = []
  turret.length = 0
  accumulated = 0
  phase = 'loading'
  lock(true)
  $('reset').hidden = false
  play.disabled = true
  play.textContent = 'Загрузка…'
  drawRoster()
  roster.scrollTop = 0
  score()
  showBoard(
    game,
    slots.slice(0, count).map((p) => p.name),
    true,
    slots.slice(0, count).flatMap((p, i) => (p.mode === 'python' ? [] : [i])),
  )
  const active = slots.slice(0, count).filter((p) => p.mode === 'python').length
  let loaded = 0
  notice('Запуск Python…')
  await Promise.all(
    slots.slice(0, count).map(async (p, id) => {
      if (p.mode !== 'python') return
      try {
        const brain = (brains[id] = new Brain())
        await brain.init(p.code, id, seed)
      } catch (e) {
        if (match === game) fault(id, e)
      }
      if (match === game) notice('Запуск Python · ' + ++loaded + '/' + active)
    }),
  )
  if (match !== game) return
  play.disabled = false
  if (game.ranking().length < 2) {
    finish()
    return
  }
  beep(880, 0.3)
  resume()
}
function pause() {
  phase = 'pause'
  window.clearTimeout(timer)
  keys.clear()
  notice('Пауза')
  freeze(true)
  play.replaceChildren(createElement(Play), 'Продолжить')
}
function resume() {
  phase = 'race'
  freeze(false)
  notice()
  play.replaceChildren(createElement(Pause), 'Пауза')
  lastTime = performance.now()
  run()
}
function manual(id: number): Command {
  const wasd = slots[id].mode === 'wasd'
  const controls = wasd
    ? ['KeyW', 'KeyS', 'KeyA', 'KeyD']
    : ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
  const dir: Direction[] = ['up', 'down', 'left', 'right']
  const move = dir[controls.findIndex((k) => keys.has(k))]
  const held = (first: string, second: string) => keys.has(wasd ? first : second)
  return {
    move,
    aim: turret[id] ?? move,
    shoot: held('Space', 'Enter'),
    ammo: held('ShiftLeft', 'ShiftRight') ? 'fast' : 'normal',
    ability: held('KeyQ', 'KeyU')
      ? 'shield'
      : held('KeyE', 'KeyI')
        ? 'boost'
        : held('KeyR', 'KeyO')
          ? 'mine'
          : undefined,
    bounce: held('KeyZ', 'Comma') ? 'left' : held('KeyX', 'Period') ? 'right' : undefined,
  }
}
function think(id: number, b: Brain) {
  const match = game,
    life = game.tanks[id].deaths
  pending[id] = true
  nextDecision[id] = game.tick + 8
  b.think(game.state(id))
    .then((action) => {
      if (match !== game || brains[id] !== b) return
      pending[id] = false
      if (game.tanks[id].hp && game.tanks[id].deaths === life) commands[id] = action
    })
    .catch((e) => {
      if (match === game && brains[id] === b) fault(id, e)
    })
}
function run() {
  if (phase !== 'race') return
  const now = performance.now()
  // Limit catch-up after a long browser stall so units don't skip whole cells.
  accumulated += Math.min(50, now - lastTime) * rate
  lastTime = now
  const ms = 1000 / TICKS_PER_SECOND
  for (const t of game.tanks) {
    const b = brains[t.id]
    if (!t.hp) {
      commands[t.id] = {}
      continue
    }
    if (!b) commands[t.id] = manual(t.id)
    else if (!pending[t.id] && game.tick >= (nextDecision[t.id] ?? 0)) think(t.id, b)
  }
  const hudFrame = Math.floor(game.tick / 5)
  while (accumulated >= ms && !game.over) {
    accumulated -= ms
    game.step(commands)
    stepView()
    for (const e of game.effects) {
      if (e.kind === 'shoot') beep(220, 0.11, 0.015)
      if (e.kind === 'boom') beep(85, 0.45, 0.09)
      if (e.kind === 'hit') beep(115, 0.12, 0.028)
      if (e.kind === 'pickup') beep(770, 0.16, 0.03)
    }
  }
  syncView(now, accumulated)
  if (game.over || Math.floor(game.tick / 5) !== hudFrame) score()
  if (game.over) {
    finish()
    return
  }
  timer = window.setTimeout(run, Math.max(0, (ms - accumulated) / rate - (performance.now() - now)))
}
function finish() {
  stop()
  phase = 'finished'
  freeze(true)
  notice()
  play.replaceChildren(createElement(Trophy), 'Итоги боя')
  const sorted = game.ranking()
  const winners = sorted.filter((t) => compare(t, sorted[0], rules) === 0)
  $('winner').textContent =
    sorted.length < 2
      ? 'Недостаточно исправных танков'
      : winners.length > 1
        ? 'Ничья'
        : 'Победитель — ' + slots[sorted[0].id].name
  const body = document.querySelector<HTMLTableSectionElement>('#results tbody')!
  $('resultMetric').hidden = rules === 'deathmatch'
  $('resultMetric').textContent = rules === 'zone' ? 'Зона, с' : 'Жизнь, с'
  body.replaceChildren()
  for (const t of [...sorted, ...game.tanks.filter((t) => t.disabled)]) {
    const row = body.insertRow()
    row.style.color = colors[t.id]
    row.insertCell().textContent = slots[t.id].name
    if (t.disabled) {
      const cell = row.insertCell()
      cell.colSpan = rules === 'deathmatch' ? 3 : 4
      cell.textContent = 'Ошибка кода'
      cell.title = errors[t.id]
    } else {
      if (rules !== 'deathmatch')
        row.insertCell().textContent = (
          (rules === 'zone' ? t.control : t.eliminated || game.tick) / 100
        ).toFixed(2)
      for (const v of [t.kills, t.damage, t.deaths]) row.insertCell().textContent = String(v)
    }
  }
  if (!document.querySelector('dialog[open]')) dialog('results').showModal()
  beep(970, 0.35)
}
$('again').onclick = () => {
  dialog('results').close()
  void start()
}
$('lobby').onclick = () => {
  dialog('results').close()
  setup()
}
$('reset').onclick = setup
play.onclick = () => {
  play.blur()
  if (phase === 'setup') void start()
  else if (phase === 'race') pause()
  else if (phase === 'pause') resume()
  else if (phase === 'finished') dialog('results').showModal()
}
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return
  if (phase === 'race' && !e.repeat) {
    for (const t of game.tanks) {
      if (slots[t.id].mode === 'python') continue
      const turn = (
        slots[t.id].mode === 'wasd' ? ['KeyF', 'KeyG', 'KeyT'] : ['KeyK', 'KeyL', 'KeyP']
      ).indexOf(e.code)
      if (turn < 0) continue
      const dirs: Direction[] = ['up', 'right', 'down', 'left']
      turret[t.id] =
        turn === 2 ? undefined : dirs[(dirs.indexOf(turret[t.id] ?? t.dir) + (turn ? 1 : 3)) % 4]
    }
  }
  if (e.code === 'Escape' && !e.repeat) {
    if (phase === 'race') pause()
    else if (phase === 'pause') resume()
  }
  if (
    phase === 'race' &&
    [
      'KeyQ',
      'KeyU',
      'KeyE',
      'KeyI',
      'KeyR',
      'KeyO',
      'KeyZ',
      'KeyX',
      'Comma',
      'Period',
      'ShiftLeft',
      'ShiftRight',
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'Space',
      'Enter',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
    ].includes(e.code)
  ) {
    e.preventDefault()
    keys.add(e.code)
  }
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => keys.clear())
document.addEventListener('visibilitychange', () => {
  if (document.hidden && phase === 'race') pause()
})
setup()
if (!new URLSearchParams(location.search).has('headless')) startView()

let series: Tournament | undefined
let running = false
const input = (id: string) => $(id) as HTMLInputElement
const progress = $('progress') as HTMLProgressElement
const seriesStatus = $('seriesStatus')
function table(t: Tournament) {
  const body = $('ratings') as HTMLTableSectionElement
  body.replaceChildren()
  for (const e of [...t.entries].sort((a, b) => b.elo - a.elo)) {
    const row = body.insertRow()
    row.style.color = colors[e.id]
    for (const v of [e.name, +e.wins.toFixed(2), e.kills, e.damage, Math.round(e.elo)])
      row.insertCell().textContent = String(v)
  }
}
function seriesControls(busy: boolean) {
  suspendView(busy)
  running = busy
  button('seriesRun').textContent = busy ? 'Остановить' : 'Начать турнир'
  button('export').disabled = !series?.completed
  for (const id of ['rounds', 'seriesMode', 'seriesSeed']) input(id).disabled = busy
}
$('cup').onclick = () => {
  const roster = slots.slice(0, count)
  const manual = roster.some((p) => p.mode !== 'python')
  series = undefined
  progress.value = 0
  seriesStatus.textContent = manual
    ? 'Для турнира переключите все танки на Python.'
    : count + ' ботов · ' + (fog ? 'с туманом войны' : 'полный обзор')
  seriesControls(false)
  button('seriesRun').disabled = manual
  table(new Tournament(roster, fog))
  dialog('league').showModal()
}
dialog('league').onclose = () => {
  if (running) series?.stop()
}
$('export').onclick = () => {
  if (series)
    download(
      'tankbots.json',
      JSON.stringify(
        { completed: series.completed, players: series.entries, matches: series.history },
        null,
        2,
      ),
    )
}
$('seriesRun').onclick = async () => {
  if (running) {
    series?.stop()
    return
  }
  if (!input('rounds').reportValidity() || !input('seriesSeed').reportValidity()) return
  const total = input('rounds').valueAsNumber
  const t = (series = new Tournament(slots.slice(0, count), fog))
  seriesControls(true)
  progress.value = 0
  table(t)
  seriesStatus.textContent = 'Загрузка Python…'
  try {
    await t.run(
      total,
      input('seriesMode').value as Mode | 'mix',
      input('seriesSeed').valueAsNumber,
      (g) => {
        if (series !== t) return
        progress.value = (t.completed + (g.over ? 0 : g.tick / TICKS)) / total
        seriesStatus.textContent =
          t.completed + ' / ' + total + ' · ' + modes[g.mode] + ' · карта ' + g.seed
        if (g.over) {
          table(t)
          button('export').disabled = false
        }
      },
    )
    if (series === t)
      seriesStatus.textContent =
        (t.stopped ? 'Остановлено' : 'Завершено') + ' · ' + t.completed + ' / ' + total
  } catch (e) {
    if (series === t)
      seriesStatus.textContent = t.stopped ? 'Остановлено · ' + t.completed + ' / ' + total : String(e)
  } finally {
    if (series === t) seriesControls(false)
  }
}
