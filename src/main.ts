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
} from 'lucide'
import { maps } from './maps'
import { colors, defaults, Brain, type Player } from './bots'
import { Game, TICKS, TICKS_PER_SECOND, compare, type Command, type Direction } from './game'
import { tiles, paintTank, surface } from './pixels'
import { startView, showBoard, stepView, speed, freeze } from './view'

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
const keys = new Set<string>()
const storage = 'tankbots.v1'
try {
  const saved = JSON.parse(localStorage.getItem(storage) || 'null')
  if (saved?.slots?.length === 10) ({ slots, count, mapId, sound } = saved)
} catch {}
function persist() {
  try {
    localStorage.setItem(storage, JSON.stringify({ slots, count, mapId, sound }))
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
maps.forEach((m, i) => map.add(new Option(m.name, String(i))))
map.onchange = () => {
  mapId = +map.value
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
  $('time').textContent = [Math.floor(s / 60), s % 60].map((v) => String(v).padStart(2, '0')).join(':')
}
function score() {
  clock()
  for (const t of game.tanks) {
    const row = roster.children[t.id] as HTMLElement
    if (t.disabled) continue
    row.querySelector('small')!.textContent = t.hp
      ? '♥ '.repeat(t.hp).trim()
      : 'Возврат · ' + Math.ceil(t.respawn / TICKS_PER_SECOND) + ' с'
    row.querySelector('.score')!.textContent = String(t.kills)
  }
}
function drawRoster() {
  const setupMode = phase === 'setup'
  $('caption').textContent = setupMode ? 'Игроки' : 'Счёт'
  $('stepper').hidden = !setupMode
  $('scoreTitle').hidden = setupMode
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
          icon.src = '/python.svg'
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
            editor.edit(id, slots.slice(0, count), mapId, (value) => {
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
  game = new Game(count, mapId)
  showBoard(
    game,
    slots.slice(0, count).map((p) => p.name),
  )
  map.disabled = false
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
  const match = (game = new Game(count, mapId))
  errors = []
  phase = 'loading'
  map.disabled = true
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
  )
  const active = slots.slice(0, count).filter((p) => p.mode === 'python').length
  let loaded = 0
  notice('Запуск Python…')
  await Promise.all(
    slots.slice(0, count).map(async (p, id) => {
      if (p.mode !== 'python') return
      try {
        const brain = (brains[id] = new Brain())
        brain.onerror = (error) => {
          if (match === game && phase !== 'finished') fault(id, error)
        }
        await brain.init(p.code, id)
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
}
function manual(p: Player): Command {
  const wasd = p.mode === 'wasd'
  const controls = wasd
    ? ['KeyW', 'KeyS', 'KeyA', 'KeyD']
    : ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
  const dir: Direction[] = ['up', 'down', 'left', 'right']
  return { move: dir[controls.findIndex((k) => keys.has(k))], shoot: keys.has(wasd ? 'Space' : 'Enter') }
}
function run() {
  if (phase !== 'race') return
  const actions = game.tanks.map((t): Command => {
    if (!t.hp) return {}
    const brain = brains[t.id]
    if (brain) {
      brain.update(game.state(t.id))
      return brain.action
    }
    return manual(slots[t.id])
  })
  game.step(actions)
  stepView()
  for (const e of game.effects) {
    if (e.kind === 'shoot') beep(220, 0.11, 0.015)
    if (e.kind === 'boom') beep(85, 0.45, 0.09)
    if (e.kind === 'hit') beep(115, 0.12, 0.028)
  }
  score()
  if (game.tick >= TICKS || game.ranking().length < 2) {
    finish()
    return
  }
  if (phase === 'race') timer = window.setTimeout(run, 1000 / TICKS_PER_SECOND / rate)
}
function finish() {
  stop()
  phase = 'finished'
  freeze(true)
  notice()
  play.replaceChildren(createElement(Trophy), 'Итоги боя')
  const sorted = game.ranking()
  const winners = sorted.filter((t) => compare(t, sorted[0]) === 0)
  $('winner').textContent =
    sorted.length < 2
      ? 'Недостаточно исправных танков'
      : winners.length > 1
        ? 'Ничья'
        : 'Победитель — ' + slots[sorted[0].id].name
  const body = document.querySelector('tbody')!
  body.replaceChildren()
  for (const t of [...sorted, ...game.tanks.filter((t) => t.disabled)]) {
    const row = body.insertRow()
    row.style.color = colors[t.id]
    row.insertCell().textContent = slots[t.id].name
    if (t.disabled) {
      const cell = row.insertCell()
      cell.colSpan = 3
      cell.textContent = 'Ошибка кода'
      cell.title = errors[t.id]
    } else for (const v of [t.kills, t.damage, t.deaths]) row.insertCell().textContent = String(v)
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
  if (e.code === 'Escape' && !e.repeat) {
    if (phase === 'race') pause()
    else if (phase === 'pause') resume()
  }
  if (
    phase === 'race' &&
    [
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
startView()
