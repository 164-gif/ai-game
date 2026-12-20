import { Motion } from './motion'
import Phaser from 'phaser'
import { WIDTH, HEIGHT } from './maps'
import { TICKS_PER_SECOND, safeArea, zone, vector, type Game, type Effect } from './game'
import { colors } from './bots'
import { CELL, EDGE, rect, paintTank, floor, tiles, frame } from './pixels'

const W = WIDTH * CELL + EDGE * 2,
  H = HEIGHT * CELL + EDGE * 2
const center = (v: number) => Math.round(EDGE + CELL * (v + 0.5))
const terrain = tiles()
const background = floor(W, H)
const sprites = colors.map((color) => [
  paintTank(color, 0, 'base'),
  paintTank(color, 1, 'base'),
  paintTank(color, 0, 'gun'),
])
let humans: number[] = []
const rotation = { up: 0, left: -1, right: 1, down: 2 }
const labels = document.getElementById('labels')!
let game: Game,
  timescale = 1,
  active = false,
  paused = false,
  elapsed = 0
let effects: (Effect & { start: number })[] = []
let positions: Motion[] = []
let stamp = 0,
  remainder = 0,
  renderTick = 0
const stepMs = 1000 / TICKS_PER_SECOND
export function syncView(now: number, pendingMs: number) {
  stamp = now
  remainder = pendingMs
}
export function showBoard(g: Game, names: string[], inBattle = false, players: number[] = []) {
  humans = players
  game = g
  active = inBattle
  effects = []
  paused = false
  positions = g.tanks.map((t) => new Motion(t))
  renderTick = stamp = remainder = 0
  labels.replaceChildren(
    ...names.map((name, id) => {
      const el = document.createElement('span')
      el.className = 'tag'
      el.style.color = colors[id]
      el.textContent = name
      return el
    }),
  )
}
export function freeze(value: boolean) {
  paused = value
}
export function speed(n: number) {
  timescale = n
}
export function stepView() {
  for (const t of game.tanks) positions[t.id].update(t, game.tick)
  for (const e of game.effects) effects.push({ ...e, start: game.tick * stepMs })
}

let suspended = false
export function suspendView(value: boolean) {
  suspended = value
}
class Board extends Phaser.Scene {
  texture!: Phaser.Textures.CanvasTexture
  create() {
    this.texture = this.textures.createCanvas('battlefield', W, H)!
    this.add.image(0, 0, 'battlefield').setOrigin(0)
  }
  update(_time: number, delta: number) {
    if (!game || suspended) return
    if (active && !paused) {
      const fraction = stamp ? (remainder + (performance.now() - stamp) * timescale) / stepMs : 0
      renderTick = Math.min(game.tick + 1, game.tick + fraction)
    }
    if (active) elapsed = renderTick * stepMs
    else elapsed += Math.min(100, delta)
    const c = this.texture.context
    c.imageSmoothingEnabled = false
    c.drawImage(background, 0, 0)
    const r = rect.bind(null, c)
    for (let y = 0; y < HEIGHT; y++)
      for (let x = 0; x < WIDTH; x++) {
        const v = game.grid[y][x]
        if (v === '.') continue
        const a = EDGE + x * CELL,
          b = EDGE + y * CELL
        const set = terrain[v as keyof typeof terrain]
        const index = v === '~' ? Math.floor(elapsed / 240) : x * 37 + y * 77 + x * y
        if (v !== '~') r('#05060999', a, b + 3, 24, 24)
        c.drawImage(set[index % set.length], a, b)
        if (v === '~' && game.grid[y - 1]?.[x] !== '~') r('#102442aa', a, b, 24, 3)
      }
    if (game.mode === 'royale') {
      const a = safeArea(game.tick)
      const l = EDGE + a.left * CELL,
        top = EDGE + a.top * CELL,
        right = EDGE + (a.right + 1) * CELL,
        bottom = EDGE + (a.bottom + 1) * CELL
      r('#cc294976', 0, 0, W, top)
      r('#cc294976', 0, bottom, W, H - bottom)
      r('#cc294976', 0, top, l, bottom - top)
      r('#cc294976', right, top, W - right, bottom - top)
      c.strokeStyle = '#ff5a66'
      c.lineWidth = 2
      c.strokeRect(l, top, right - l, bottom - top)
    }
    if (game.mode === 'zone') {
      const col = game.owner === null ? '#ffc14b' : colors[game.owner]
      const x = center(zone.x),
        y = center(zone.y),
        s = zone.radius * CELL + CELL / 2
      r(col + '25', x - s, y - s, 2 * s, 2 * s)
      for (let i = 0; i < 2 * s; i += 10) {
        r(col, x - s + i, y - s, 6, 2)
        r(col, x - s + i, y + s - 2, 6, 2)
        r(col, x - s, y - s + i, 2, 6)
        r(col, x + s - 2, y - s + i, 2, 6)
      }
      r(col, x - 7, y - 9, 2, 19)
      r(col, x - 5, y - 9, 13, 9)
      r(col, x - 10, y + 9, 8, 2)
    }
    const seen = (p: { x: number; y: number }) =>
      !game.fog ||
      !humans.length ||
      humans.some((id) => game.tanks[id].hp && game.visible(game.tanks[id], p))
    for (const p of game.pickups) {
      if (p.ready) continue
      const x = center(p.x),
        y = center(p.y)
      const color = p.kind === 'repair' ? '#6def9d' : '#ffe05c'
      r('#0c1016', x - 9, y - 9, 18, 18)
      r(color, x - 8, y - 8, 16, 16)
      r('#17202a', x - 7, y - 7, 14, 14)
      if (p.kind === 'repair') {
        r(color, x - 2, y - 5, 4, 10)
        r(color, x - 5, y - 2, 10, 4)
      } else {
        r(color, x - 2, y - 5, 4, 4)
        r(color, x - 4, y - 2, 7, 3)
        r(color, x, y + 1, 2, 4)
        r(color, x + 2, y, 2, 2)
      }
    }
    for (const m of game.mines) {
      if (!seen(m) && !humans.includes(m.owner)) continue
      const x = center(m.x),
        y = center(m.y)
      r('#070a10', x - 8, y - 4, 16, 10)
      r('#727a85', x - 6, y - 5, 12, 8)
      r(colors[m.owner], x - 5, y, 10, 2)
      r(m.arm ? '#888888' : elapsed % 400 < 200 ? '#ff3030' : '#ffffff', x - 2, y - 6, 4, 4)
    }
    if (game.fog && humans.length)
      for (let y = 0; y < HEIGHT; y++)
        for (let x = 0; x < WIDTH; x++) {
          if (!seen({ x, y })) r('#090d19b0', EDGE + x * CELL, EDGE + y * CELL, CELL, CELL)
        }
    for (const t of game.tanks) {
      const tag = labels.children[t.id] as HTMLElement
      tag.hidden = !t.hp || !seen(t)
      if (tag.hidden) continue
      const p = positions[t.id].sample(renderTick)
      const x = center(p.x),
        y = center(p.y)
      const heading = p.moving ? p.facing : t.hull
      const color = colors[t.id]
      tag.style.left = (100 * x) / W + '%'
      tag.style.top = (100 * (y - 14)) / H + '%'
      tag.classList.toggle('below', y < 42)
      tag.classList.toggle('live', active)
      c.save()
      c.translate(x, y)
      r('#06080acc', -12, -8, 24, 23)
      c.rotate((rotation[heading] * Math.PI) / 2)
      c.drawImage(sprites[t.id][p.moving ? Math.floor(elapsed / 55) % 2 : 0], -13, -13)
      c.rotate(((rotation[t.dir] - rotation[heading]) * Math.PI) / 2)
      c.drawImage(sprites[t.id][2], -13, -13)
      c.restore()
      if (t.shield && elapsed % 220 < 130) {
        for (const i of [-1, 1])
          for (const j of [-1, 1]) {
            r('#f2faff', x + i * 14 - 1, y + j * 14, 3, 1)
            r('#f2faff', x + i * 14, y + j * 14 - 1, 1, 3)
          }
      }
      if (active) {
        r('#06080a', x - 11, y + 13, 21, 4)
        for (let i = 0; i < 3; i++) r(i < t.hp ? color : '#404349', x - 10 + 7 * i, y + 14, 5, 2)
      }
    }
    for (const bullet of game.bullets) {
      if (!seen(bullet) && !humans.includes(bullet.owner)) continue
      const [dx, dy] = vector[bullet.dir]
      const t = Math.min(1, 1 - (bullet.wait - Math.max(0, renderTick - game.tick)) / bullet.period)
      const x = center(bullet.x + dx * t),
        y = center(bullet.y + dy * t)
      for (let j = 3; j >= 0; j--)
        r(
          (bullet.period === 5
            ? ['#bafbff', '#55d7ff', '#267fbd', '#25426b']
            : ['#ffec85', '#ffa52b', '#ec5625', '#8c381e'])[j],
          x - 2 - dx * j * 3,
          y - 2 - dy * j * 3,
          4,
          4,
        )
      r('#fff', x - 1, y - 1, 3, 3)
    }
    effects = effects.filter((e) => elapsed - e.start < (e.kind === 'boom' ? 470 : 165))
    for (const e of effects) {
      if (!seen(e)) continue
      const size = e.kind === 'boom' ? 22 : e.kind === 'shoot' ? 7 : 11
      const d = (elapsed - e.start) / (size === 22 ? 470 : 165)
      const [dx, dy] = e.dir ? vector[e.dir] : [0, 0]
      const x = center(e.x) + dx * 15,
        y = center(e.y) + dy * 15
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4,
          dist = (0.3 + 0.7 * d) * size * (1 - i / 15)
        const w = Math.ceil((1 - d) * size * 0.6) + 1
        const color =
          e.kind === 'spawn'
            ? '#9ae8ff'
            : d > 0.67
              ? '#57545a'
              : i < 5
                ? '#ff6029'
                : i < 10
                  ? '#ffbd30'
                  : '#fffad4'
        r(color, x + Math.cos(a) * dist - w / 2, y + Math.sin(a) * dist - w / 2, w, w)
      }
    }
    frame(c, W, H)
    this.texture.refresh()
  }
}
export function startView() {
  new Phaser.Game({
    type: Phaser.CANVAS,
    width: W,
    height: H,
    parent: 'screen',
    scene: Board,
    pixelArt: true,
    banner: false,
    audio: { noAudio: true },
    fps: { target: 60 },
    input: { mouse: false, touch: false, keyboard: false },
  })
}
