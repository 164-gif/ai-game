import { Brain, type Player } from './bots'
import { Game, compare, modes, type Mode, type Command } from './game'
import { rng } from './maps'

export type Entry = {
  id: number
  name: string
  elo: number
  wins: number
  kills: number
  damage: number
  memory: object
}
export class Tournament {
  entries: Entry[]
  completed = 0
  history: { mode: Mode; seed: number; places: number[]; ticks: number }[] = []
  private workers: Brain[] = []
  stopped = false
  constructor(
    private players: Player[],
    private fog: boolean,
  ) {
    this.entries = players.map((p, id) => ({
      id,
      name: p.name,
      elo: 1000,
      wins: 0,
      kills: 0,
      damage: 0,
      memory: {},
    }))
  }
  stop() {
    this.stopped = true
    this.workers.forEach((b) => b.stop())
  }
  private async all<T>(fn: (b: Brain, id: number) => Promise<T>) {
    return Promise.all(
      this.workers.map(async (b, i) => {
        try {
          return await fn(b, i)
        } catch (err) {
          throw new Error(this.players[i].name + ' · ' + String(err))
        }
      }),
    )
  }
  async run(rounds: number, mode: Mode | 'mix', seed: number, update: (game: Game) => void) {
    const random = rng(seed)
    const n = this.players.length
    try {
      this.workers = this.players.map(() => new Brain())
      for (let r = 0; r < rounds && !this.stopped; r++) {
        const rules = mode === 'mix' ? (Object.keys(modes) as Mode[])[r % 3] : mode
        const g = new Game(n, 3, rules, this.fog, random(2 ** 31), r % n)
        await this.all((b, id) => (r ? b.reset(id, g.seed) : b.init(this.players[id].code, id, g.seed)))
        while (!g.over && !this.stopped) {
          const commands = await this.all(
            async (b, id): Promise<Command> => (g.tanks[id].hp ? b.think(g.state(id)) : {}),
          )
          for (let k = 0; k < 8 && !g.over; k++) g.step(commands)
          if (g.tick % 400 === 0) update(g)
        }
        if (this.stopped) return
        const rank = g.ranking()
        const places = g.tanks.map((t) => 1 + rank.filter((o) => compare(o, t, rules) < 0).length)
        const outcomes = await this.all((b, id) =>
          b.end({ place: places[id], players: n, mode: rules, me: g.tanks[id], tick: g.tick }),
        )
        const previous = this.entries.map((e) => e.elo)
        for (const entry of this.entries) {
          const i = entry.id
          let delta = 0
          for (let j = 0; j < n; j++)
            if (j !== i) {
              const result = places[i] === places[j] ? 0.5 : places[i] < places[j] ? 1 : 0
              delta += result - 1 / (1 + 10 ** ((previous[j] - previous[i]) / 400))
            }
          entry.elo += (32 * delta) / (n - 1)
          if (places[i] === 1) entry.wins += 1 / places.filter((p) => p === 1).length
          entry.kills += g.tanks[i].kills
          entry.damage += g.tanks[i].damage
          entry.memory = outcomes[i]
        }
        this.history.push({ mode: rules, seed: g.seed, places, ticks: g.tick })
        this.completed++
        update(g)
      }
    } finally {
      this.workers.forEach((b) => b.stop())
    }
  }
}
