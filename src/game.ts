import { maps, spawns } from './maps'

export const TICKS = 12000
export const TICKS_PER_SECOND = 100
export const MOVE_DELAY = 30
export const FIRE_COOLDOWN = 60
export const RESPAWN_DELAY = 200
export const SPAWN_SHIELD = 100
export const vector = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
export type Direction = keyof typeof vector
export type Command = { move?: Direction; aim?: Direction; shoot?: boolean }
export type Position = { x: number; y: number }
export type Tank = Position & {
  id: number
  dir: Direction
  hp: number
  cooldown: number
  delay: number
  shield: number
  respawn: number
  kills: number
  deaths: number
  damage: number
  disabled: boolean
}
export type Bullet = Position & { dir: Direction; owner: number }
export type Effect = Position & { kind: 'shoot' | 'hit' | 'wall' | 'boom' | 'spawn'; dir?: Direction }

function ahead(p: Position, dir: Direction) {
  const [dx, dy] = vector[dir]
  return { x: p.x + dx, y: p.y + dy }
}
function same(a: Position, b: Position) {
  return a.x === b.x && a.y === b.y
}
function valid(d?: Direction): d is Direction {
  return typeof d === 'string' && Object.hasOwn(vector, d)
}

export class Game {
  grid: string[]
  tanks: Tank[]
  bullets: Bullet[] = []
  effects: Effect[] = []
  tick = 0
  constructor(count: number, map: number) {
    this.grid = maps[map].grid.slice()
    this.tanks = spawns.slice(0, count).map(([x, y], id) => ({
      id,
      x,
      y,
      dir: x < 13 ? 'right' : x > 13 ? 'left' : y < 9 ? 'down' : 'up',
      hp: 3,
      cooldown: 0,
      delay: 0,
      shield: 0,
      respawn: 0,
      kills: 0,
      deaths: 0,
      damage: 0,
      disabled: false,
    }))
  }
  state(id: number) {
    return {
      tick: this.tick,
      grid: this.grid,
      me: this.tanks[id],
      enemies: this.tanks.filter((t) => t.id !== id && t.hp > 0),
      bullets: this.bullets,
    }
  }
  disable(id: number) {
    Object.assign(this.tanks[id], { hp: 0, disabled: true })
  }
  ranking() {
    return this.tanks.filter((t) => !t.disabled).sort(compare)
  }
  private restore(t: Tank) {
    const enemies = this.tanks.filter((e) => e.hp)
    let best = -1
    for (const [x, y] of spawns) {
      const distance = Math.min(100, ...enemies.map((e) => Math.abs(x - e.x) + Math.abs(y - e.y)))
      if (distance > best) {
        best = distance
        t.x = x
        t.y = y
      }
    }
    Object.assign(t, {
      hp: 3,
      shield: SPAWN_SHIELD,
      cooldown: 0,
      delay: 0,
      dir: t.x < 13 ? 'right' : 'left',
    })
    this.effects.push({ kind: 'spawn', x: t.x, y: t.y })
  }
  private impact(b: Bullet) {
    const t = this.tanks.find((e) => e.hp && e.id !== b.owner && same(e, b))
    if (!t) return false
    this.effects.push({ x: b.x, y: b.y, kind: 'hit' })
    if (t.shield) return true
    t.hp--
    this.tanks[b.owner].damage++
    if (!t.hp) {
      t.deaths++
      this.tanks[b.owner].kills++
      t.respawn = RESPAWN_DELAY
      this.effects.push({ x: t.x, y: t.y, kind: 'boom' })
    }
    return true
  }
  step(commands: Command[]) {
    this.effects = []
    this.tick++
    const targets = new Map<Tank, Position>()
    const alive = this.tanks.filter((t) => t.hp)
    for (const t of this.tanks) {
      if (t.disabled) continue
      if (!t.hp) {
        if (--t.respawn === 0) this.restore(t)
        continue
      }
      const { move, aim } = commands[t.id] || {}
      if (valid(move)) {
        t.dir = move
        if (!t.delay) {
          const p = ahead(t, move)
          if (
            ['.', 'g'].includes(this.grid[p.y]?.[p.x]) &&
            !this.tanks.some((other) => other.hp && same(other, p))
          )
            targets.set(t, p)
        }
      }
      if (valid(aim)) t.dir = aim
    }
    // A contested square stays empty. No decision depends on worker completion order.
    for (const [t, p] of targets) {
      if (
        [...targets.values()].filter((q) => same(q, p)).length === 1 &&
        !this.tanks.some((e) => e.hp && same(e, p))
      ) {
        Object.assign(t, p)
        t.delay = MOVE_DELAY
      }
    }
    for (const t of alive) {
      if (commands[t.id]?.shoot && !t.cooldown) {
        this.bullets.push({ x: t.x, y: t.y, dir: t.dir, owner: t.id })
        t.cooldown = FIRE_COOLDOWN
        this.effects.push({ kind: 'shoot', x: t.x, y: t.y, dir: t.dir })
      }
      if (t.cooldown) t.cooldown--
      if (t.delay) t.delay--
      if (t.shield) t.shield--
    }
    const broken: Position[] = []
    this.bullets = this.bullets.filter((b) => {
      if (this.impact(b)) return false
      Object.assign(b, ahead(b, b.dir))
      const tile = this.grid[b.y]?.[b.x]
      if (!tile || tile === '#' || tile === 'b') {
        if (tile === 'b') broken.push(b)
        this.effects.push({ x: b.x, y: b.y, kind: 'wall' })
        return false
      }
      return !this.impact(b)
    })
    for (const { x, y } of broken) {
      const row = this.grid[y]
      this.grid[y] = row.slice(0, x) + '.' + row.slice(x + 1)
    }
  }
}

export function compare(a: Tank, b: Tank) {
  return b.kills - a.kills || b.damage - a.damage || a.deaths - b.deaths
}
