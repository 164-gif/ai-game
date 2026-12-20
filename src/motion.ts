import type { Tank } from './game'

// Physics changes cells immediately. Render the traverse over the actual movement lock.
export class Motion {
  private fromX: number
  private fromY: number
  private x: number
  private y: number
  private start = 0
  private end = 0
  private alive: boolean
  private facing: Tank['hull']

  constructor(t: Tank) {
    this.fromX = this.x = t.x
    this.fromY = this.y = t.y
    this.alive = !!t.hp
    this.facing = t.hull
  }

  sample(time: number) {
    const k = time >= this.end ? 1 : Math.max(0, (time - this.start) / (this.end - this.start))
    return {
      x: this.fromX + (this.x - this.fromX) * k,
      y: this.fromY + (this.y - this.fromY) * k,
      moving: k < 1,
      facing: this.facing,
    }
  }

  update(t: Tank, tick: number) {
    const spawned = !this.alive && !!t.hp
    this.alive = !!t.hp
    if (!this.alive) return
    const distance = Math.abs(t.x - this.x) + Math.abs(t.y - this.y)
    // delay has already been decremented for this step.
    const arrival = tick + t.delay + 1
    if (spawned || distance > 1) {
      this.x = this.fromX = t.x
      this.y = this.fromY = t.y
      this.start = this.end = tick
      this.facing = t.hull
    } else if (distance || arrival < this.end) {
      // Boost can shorten a traverse mid-cell. Continue from the current point.
      const current = this.sample(tick)
      this.fromX = current.x
      this.fromY = current.y
      this.x = t.x
      this.y = t.y
      this.start = tick
      this.end = arrival
      if (distance) this.facing = t.hull
    }
  }
}
