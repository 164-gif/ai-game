import { CX, CY, WIDTH, HEIGHT, generate, maps, spawns, rng } from './maps'

export const TICKS_PER_SECOND = 100,
  TICKS = 120 * TICKS_PER_SECOND
export const MOVE_DELAY = 30,
  FIRE_COOLDOWN = 60,
  RESPAWN_DELAY = 200,
  SPAWN_SHIELD = 100
export const modes = { deathmatch: 'Бой насмерть', zone: 'Захват зоны', royale: 'Королевская битва' }
export type Mode = keyof typeof modes
export const vector = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] }
export type Direction = keyof typeof vector
export type Command = {
  move?: Direction
  aim?: Direction
  shoot?: boolean
  ammo?: 'normal' | 'fast'
  bounce?: 'left' | 'right'
  ability?: 'shield' | 'boost' | 'mine'
}
export type Position = { x: number; y: number }
export type Tank = Position & {
  id: number
  dir: Direction
  hull: Direction
  hp: number
  cooldown: number
  delay: number
  shield: number
  respawn: number
  kills: number
  deaths: number
  damage: number
  disabled: boolean
  energy: number
  boost: number
  ability_cd: number
  control: number
  eliminated: number
}
export type Bullet = Position & {
  dir: Direction
  owner: number
  period: number
  wait: number
  reflected: boolean
  bounce: 'left' | 'right' | null
}
type Mine = Position & { owner: number; arm: number; ttl: number }
type Bonus = Position & { kind: 'repair' | 'battery'; ready: number }
export type Effect = Position & {
  kind: 'shoot' | 'hit' | 'wall' | 'boom' | 'spawn' | 'pickup' | 'bounce'
  dir?: Direction
}
export const zone = { x: CX, y: CY, radius: 2 }
export function safeArea(tick: number) {
  const n = Math.max(0, Math.min(19, Math.floor((tick - 1500) / 500) + 1))
  const left = Math.floor((CX * n) / 19),
    top = Math.floor((CY * n) / 19)
  return {
    left,
    top,
    right: WIDTH - 1 - left,
    bottom: HEIGHT - 1 - top,
    next: n < 19 ? 1500 + n * 500 : null,
  }
}
export function inside(p: Position, a: ReturnType<typeof safeArea>) {
  return p.x >= a.left && p.x <= a.right && p.y >= a.top && p.y <= a.bottom
}
function ahead(p: Position, d: Direction) {
  const [x, y] = vector[d]
  return { x: p.x + x, y: p.y + y }
}
function same(a: Position, b: Position) {
  return a.x === b.x && a.y === b.y
}
function dist(a: Position, b: Position) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
}
function valid(d?: Direction): d is Direction {
  return typeof d === 'string' && Object.hasOwn(vector, d)
}
export function compare(a: Tank, b: Tank, mode: Mode = 'deathmatch') {
  const primary =
    mode === 'zone'
      ? b.control - a.control
      : mode === 'royale'
        ? Number(!!b.hp) - Number(!!a.hp) || b.eliminated - a.eliminated || b.hp - a.hp
        : 0
  return primary || b.kills - a.kills || b.damage - a.damage || a.deaths - b.deaths
}

export class Game {
  grid: string[]
  tanks: Tank[]
  bullets: Bullet[] = []
  mines: Mine[] = []
  pickups: Bonus[] = []
  effects: Effect[] = []
  tick = 0
  owner: number | null = null
  constructor(
    count: number,
    public map: number,
    public mode: Mode = 'deathmatch',
    public fog = false,
    public seed = 44,
    offset = 0,
  ) {
    this.grid = map === 3 ? generate(seed) : maps[map].grid.slice()
    this.tanks = Array.from({ length: count }, (_, id) => {
      const [x, y] = spawns[(id + offset) % count]
      const dir: Direction = x < CX ? 'right' : x > CX ? 'left' : y < CY ? 'down' : 'up'
      return {
        id,
        x,
        y,
        dir,
        hull: dir,
        hp: 3,
        cooldown: 0,
        delay: 0,
        shield: 0,
        respawn: 0,
        kills: 0,
        deaths: 0,
        damage: 0,
        energy: 100,
        boost: 0,
        ability_cd: 0,
        control: 0,
        eliminated: 0,
        disabled: false,
      }
    })
    const rand = rng(seed + 33)
    const open = [{ x: CX, y: CY }]
    const visited = new Set([CY * WIDTH + CX])
    for (const p of open)
      for (const d of Object.keys(vector) as Direction[]) {
        const q = ahead(p, d),
          key = q.y * WIDTH + q.x
        if (!visited.has(key) && ['.', 'b', 'g'].includes(this.grid[q.y]?.[q.x])) {
          visited.add(key)
          open.push(q)
        }
      }
    const cells = open.filter(
      (p) =>
        this.grid[p.y][p.x] === '.' && dist(p, zone) > 3 && spawns.every(([x, y]) => dist(p, { x, y }) > 2),
    )
    for (let i = 0; i < 4; i++) {
      const candidates = cells.filter(
        (p) => p.y < CY && p.x < CX === (i % 2 === 0) && this.pickups.every((v) => dist(v, p) > 4),
      )
      const p = candidates[rand(candidates.length)]
      if (!p) continue
      const kind = i < 2 ? 'repair' : 'battery'
      this.pickups.push(
        { ...p, kind, ready: 0 },
        { x: WIDTH - 1 - p.x, y: HEIGHT - 1 - p.y, kind, ready: 0 },
      )
    }
  }
  get over() {
    return (
      this.tick >= TICKS ||
      this.tanks.filter((t) => !t.disabled && (this.mode !== 'royale' || t.hp)).length < 2 ||
      (this.mode === 'zone' && this.tanks.some((t) => !t.disabled && t.control >= 3000))
    )
  }
  visible(me: Tank, p: Position) {
    return !this.fog || dist(me, p) <= (this.grid[p.y]?.[p.x] === 'g' ? 3 : 11)
  }
  state(id: number) {
    const me = this.tanks[id]
    return {
      tick: this.tick,
      mode: this.mode,
      fog: this.fog,
      seed: this.seed,
      map: this.map,
      grid: this.grid,
      me,
      alive: this.tanks.filter((t) => t.hp).length,
      enemies: this.tanks.filter((t) => t.id !== id && t.hp && this.visible(me, t)),
      bullets: this.bullets.filter((b) => b.owner === id || this.visible(me, b)),
      mines: this.mines.filter((m) => m.owner === id || this.visible(me, m)),
      pickups: this.pickups,
      zone: this.mode === 'zone' ? { ...zone, owner: this.owner } : null,
      safe: this.mode === 'royale' ? safeArea(this.tick) : null,
    }
  }
  disable(id: number) {
    Object.assign(this.tanks[id], { hp: 0, disabled: true })
    this.bullets = this.bullets.filter((b) => b.owner !== id)
    this.mines = this.mines.filter((m) => m.owner !== id)
  }
  ranking() {
    return this.tanks.filter((t) => !t.disabled).sort((a, b) => compare(a, b, this.mode))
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
    const dir = t.x < CX ? 'right' : 'left'
    Object.assign(t, {
      hp: 3,
      shield: SPAWN_SHIELD,
      cooldown: 0,
      delay: 0,
      dir,
      hull: dir,
      energy: 100,
      boost: 0,
      ability_cd: 0,
    })
    this.effects.push({ kind: 'spawn', x: t.x, y: t.y })
  }
  private hit(t: Tank, source: number, amount = 1) {
    if (!t.hp || (source >= 0 && t.shield)) return
    const shooter = source !== t.id ? this.tanks[source] : undefined
    const loss = Math.min(amount, t.hp)
    t.hp -= loss
    if (shooter) shooter.damage += loss
    if (!t.hp) {
      t.deaths++
      if (shooter) shooter.kills++
      if (this.mode === 'royale') t.eliminated = this.tick
      else t.respawn = RESPAWN_DELAY
    }
    this.effects.push({ kind: t.hp ? 'hit' : 'boom', x: t.x, y: t.y })
  }
  private impact(b: Bullet) {
    const t = this.tanks.find((e) => e.hp && (b.reflected || e.id !== b.owner) && same(e, b))
    if (!t) return false
    this.hit(t, b.owner)
    return true
  }
  private projectiles() {
    const broken: Position[] = []
    this.bullets = this.bullets.filter((b) => {
      if (this.impact(b)) return false
      if (--b.wait > 0) return true
      b.wait = b.period
      const next = ahead(b, b.dir),
        tile = this.grid[next.y]?.[next.x]
      if (tile === '#' && !b.reflected) {
        const directions = Object.keys(vector) as Direction[]
        const turn = b.bounce === 'left' ? 3 : b.bounce === 'right' ? 1 : 2
        b.dir = directions[(directions.indexOf(b.dir) + turn) % 4]
        b.reflected = true
        this.effects.push({ ...next, kind: 'bounce' })
        return !this.impact(b)
      }
      if (!tile || tile === '#' || tile === 'b') {
        if (tile === 'b') broken.push(next)
        this.effects.push({ ...next, kind: 'wall' })
        return false
      }
      Object.assign(b, next)
      return !this.impact(b)
    })
    for (const { x, y } of broken) {
      const row = this.grid[y]
      this.grid[y] = row.slice(0, x) + '.' + row.slice(x + 1)
    }
  }
  private ability(t: Tank, a: Command['ability']) {
    if (!a || t.ability_cd) return
    if (a === 'shield' && t.energy >= 45 && !t.shield) {
      t.shield = 65
      t.energy -= 45
    } else if (a === 'boost' && t.energy >= 25) {
      t.boost = 120
      t.energy -= 25
      t.delay = Math.min(t.delay, 15)
    } else if (a === 'mine' && t.energy >= 30 && !this.mines.some((m) => same(m, t))) {
      this.mines.push({ x: t.x, y: t.y, owner: t.id, arm: 50, ttl: 2000 })
      t.energy -= 30
    } else return
    t.ability_cd = 200
  }
  step(commands: Command[]) {
    this.effects = []
    this.tick++
    const targets = new Map<Tank, Position>()
    const alive = this.tanks.filter((t) => t.hp)
    for (const t of this.tanks) {
      if (t.disabled) continue
      if (!t.hp) {
        if (t.respawn > 0 && --t.respawn === 0) this.restore(t)
        continue
      }
      const { move, aim, ability } = commands[t.id] || {}
      this.ability(t, ability)
      if (valid(move)) {
        t.hull = move
        if (!t.delay) {
          const p = ahead(t, move)
          if (['.', 'g'].includes(this.grid[p.y]?.[p.x]) && !this.tanks.some((e) => e.hp && same(e, p)))
            targets.set(t, p)
        }
      }
      if (valid(aim)) t.dir = aim
    }
    for (const [t, p] of targets) {
      if (
        ![...targets].some(([other, q]) => other !== t && same(p, q)) &&
        !this.tanks.some((e) => e.hp && same(e, p))
      ) {
        Object.assign(t, p)
        t.delay = t.boost ? 15 : MOVE_DELAY
      }
    }
    for (const t of alive) {
      const a = commands[t.id] || {}
      if (a.shoot && !t.cooldown) {
        const fast = a.ammo === 'fast' && t.energy >= 15
        if (fast) t.energy -= 15
        const period = fast ? 5 : 10
        this.bullets.push({
          x: t.x,
          y: t.y,
          owner: t.id,
          dir: t.dir,
          period,
          wait: period,
          reflected: false,
          bounce: a.bounce ?? null,
        })
        t.cooldown = FIRE_COOLDOWN
        this.effects.push({ kind: 'shoot', x: t.x, y: t.y, dir: t.dir })
      }
      for (const p of this.pickups)
        if (!p.ready && same(p, t)) {
          if (p.kind === 'battery') t.energy = Math.min(100, t.energy + 50)
          else t.hp = Math.min(3, t.hp + 1)
          p.ready = 1500
          this.effects.push({ x: t.x, y: t.y, kind: 'pickup' })
        }
    }
    this.projectiles()
    this.mines = this.mines.filter((m) => {
      if (m.arm) m.arm--
      const victim = !m.arm && this.tanks.find((t) => t.hp && t.id !== m.owner && same(t, m))
      if (victim) {
        this.hit(victim, m.owner, 2)
        return false
      }
      return --m.ttl > 0
    })
    if (this.mode === 'royale' && this.tick % 100 === 0) {
      const safe = safeArea(this.tick)
      for (const t of this.tanks) if (t.hp && !inside(t, safe)) this.hit(t, -1)
    }
    if (this.mode === 'zone') {
      const occupants = this.tanks.filter((t) => t.hp && dist(t, zone) <= zone.radius)
      this.owner = occupants.length === 1 ? occupants[0].id : null
      if (this.owner !== null) this.tanks[this.owner].control++
    }
    for (const t of alive) {
      if (t.delay) t.delay--
      if (t.cooldown) t.cooldown--
      if (t.shield) t.shield--
      if (t.boost) t.boost--
      if (t.ability_cd) t.ability_cd--
      if (this.tick % 10 === 0) t.energy = Math.min(100, t.energy + 1)
    }
    for (const p of this.pickups) if (p.ready) p.ready--
  }
}

// Rollouts reconstruct only the caller's observations. Unknown actors occupy disabled slots.
export function forecast(json: string) {
  const { s, actions, ticks } = JSON.parse(json)
  const known: Tank[] = [s.me, ...s.enemies]
  const g = Object.create(Game.prototype) as Game
  Object.assign(g, {
    map: s.map,
    seed: s.seed,
    mode: s.mode,
    fog: s.fog,
    tick: s.tick,
    grid: s.grid,
    bullets: s.bullets,
    mines: s.mines,
    pickups: s.pickups,
    owner: s.zone?.owner ?? null,
  })
  g.tanks = Array.from(
    { length: 10 },
    (_, id) => known.find((t) => t.id === id) ?? ({ id, hp: 0, disabled: true } as Tank),
  )
  for (let i = 0; i < Math.min(300, ticks) && g.tick < TICKS; i++) {
    if (g.mode === 'zone' && known.some((t) => t.control >= 3000)) break
    if (g.mode === 'royale' && s.alive - known.filter((t) => !t.hp).length <= 1) break
    g.step(actions)
  }
  return JSON.stringify({ ...g.state(s.me.id), alive: s.alive - known.filter((t) => !t.hp).length })
}
