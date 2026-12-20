import Phaser from 'phaser'
import { WIDTH, HEIGHT } from './maps'
import { vector, type Game, type Effect } from './game'
import { colors } from './bots'
import { CELL, EDGE, rect, paintTank, floor, tiles, frame } from './pixels'

const W = WIDTH * CELL + EDGE * 2,
  H = HEIGHT * CELL + EDGE * 2
const center = (v: number) => Math.round(EDGE + CELL * (v + 0.5))
const terrain = tiles()
const background = floor(W, H)
const sprites = colors.map((color) => [paintTank(color), paintTank(color, 1)])
const rotation = { up: 0, left: -1, right: 1, down: 2 }
const labels = document.getElementById('labels')!
let game: Game,
  timescale = 1,
  active = false,
  paused = false,
  elapsed = 0,
  lastStep = 0
let effects: (Effect & { start: number })[] = []
let positions: { x: number; y: number; fromX: number; fromY: number; start: number }[] = []
export function showBoard(g: Game, names: string[], inBattle = false) {
  game = g
  active = inBattle
  effects = []
  paused = false
  positions = g.tanks.map((t) => ({ x: t.x, y: t.y, fromX: t.x, fromY: t.y, start: 0 }))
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
  lastStep = elapsed
  for (const t of game.tanks) {
    const p = positions[t.id]
    if (t.x === p.x && t.y === p.y) continue
    const jump = Math.abs(t.x - p.x) + Math.abs(t.y - p.y) > 1
    Object.assign(p, { fromX: jump ? t.x : p.x, fromY: jump ? t.y : p.y, x: t.x, y: t.y, start: elapsed })
  }
  effects.push(...game.effects.map((e) => ({ ...e, start: elapsed })))
}

class Board extends Phaser.Scene {
  texture!: Phaser.Textures.CanvasTexture
  create() {
    this.texture = this.textures.createCanvas('battlefield', W, H)!
    this.add.image(0, 0, 'battlefield').setOrigin(0)
  }
  update(_time: number, delta: number) {
    if (!game) return
    if (!paused) elapsed += Math.min(100, delta) * (active ? timescale : 1)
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
    for (const t of game.tanks) {
      const tag = labels.children[t.id] as HTMLElement
      tag.hidden = !t.hp
      if (!t.hp) continue
      const p = positions[t.id],
        k = Math.min(1, (elapsed - p.start) / 210)
      const x = center(p.fromX + (p.x - p.fromX) * k),
        y = center(p.fromY + (p.y - p.fromY) * k)
      const color = colors[t.id]
      tag.style.left = (100 * x) / W + '%'
      tag.style.top = (100 * (y - 14)) / H + '%'
      tag.classList.toggle('below', y < 42)
      tag.classList.toggle('live', active)
      c.save()
      c.translate(x, y)
      r('#06080acc', -12, -8, 24, 23)
      c.rotate((rotation[t.dir] * Math.PI) / 2)
      c.drawImage(sprites[t.id][k < 1 ? Math.floor(elapsed / 55) % 2 : 0], -13, -13)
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
      const [dx, dy] = vector[bullet.dir]
      const t = Math.min(1, (elapsed - lastStep) / 100)
      const x = center(bullet.x - dx * (1 - t)),
        y = center(bullet.y - dy * (1 - t))
      for (let j = 3; j >= 0; j--)
        r(['#ffec85', '#ffa52b', '#ec5625', '#8c381e'][j], x - 2 - dx * j * 3, y - 2 - dy * j * 3, 4, 4)
      r('#fff', x - 1, y - 1, 3, 3)
    }
    effects = effects.filter((e) => elapsed - e.start < (e.kind === 'boom' ? 470 : 165))
    for (const e of effects) {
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
