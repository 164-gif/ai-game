import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, compare, MOVE_DELAY } from '../src/game'
import { HEIGHT, WIDTH, maps } from '../src/maps'

test('all maps have 10 valid spawn points and no isolated opponents', () => {
  for (const [i, map] of maps.entries()) {
    const g = new Game(10, i)
    assert.equal(map.grid.length, HEIGHT)
    assert.equal(new Set(g.tanks.map((t) => [t.x, t.y].join())).size, 10)
    const seen = new Set<string>()
    const pending = [[g.tanks[0].x, g.tanks[0].y]]
    for (const [x, y] of pending) {
      if (seen.has([x, y].join()) || !['.', 'b', 'g'].includes(g.grid[y]?.[x])) continue
      seen.add([x, y].join())
      pending.push([x + 1, y], [x, y + 1], [x - 1, y], [x, y - 1])
    }
    for (const tank of g.tanks) {
      assert.equal(g.grid[tank.y][tank.x], '.')
      assert.ok(seen.has([tank.x, tank.y].join()))
    }
  }
})

test('movement respects cooldowns and cannot claim contested tiles', () => {
  const g = new Game(2, 0)
  Object.assign(g.tanks[1], { x: 4, y: 2 })
  for (let i = 0; i < MOVE_DELAY; i++) g.step([{ move: 'right' }, { move: 'left' }])
  assert.deepEqual(
    g.tanks.map((t) => t.x),
    [2, 4],
  )
  for (let i = 0; i < MOVE_DELAY; i++) g.step([{ move: 'left' }])
  assert.equal(g.tanks[0].x, 1)
  for (let i = 0; i < MOVE_DELAY; i++) g.step([{ move: 'left' }])
  assert.equal(g.tanks[0].x, 0)
})

test('brick can be destroyed, steel and water block movement, bullets cross water', () => {
  const g = new Game(2, 0)
  g.step([{ shoot: true }])
  g.step([{ shoot: true }])
  assert.equal(g.grid[2][4], '.')
  assert.equal(maps[0].grid[2][4], 'b')
  assert.equal(g.bullets.length, 0)
  assert.ok(g.tanks[0].cooldown)
  Object.assign(g.tanks[0], { x: 8, y: 8, delay: 0, cooldown: 0 })
  g.step([{ move: 'right', shoot: true }])
  assert.equal(g.tanks[0].x, 8)
  for (let i = 0; i < 4; i++) g.step([])
  assert.equal(g.bullets[0].x, 13)
  Object.assign(g.tanks[0], { x: 9, y: 5, delay: 0, cooldown: 0 })
  g.step([{ move: 'right', shoot: true }])
  assert.equal(g.grid[5][10], '#')
  assert.equal(g.tanks[0].x, 9)
  assert.equal(g.bullets.length, 1)
})

test('simultaneous kills, respawn and invulnerability', () => {
  const g = new Game(2, 0)
  Object.assign(g.tanks[1], { x: 3, y: 2 })
  for (let i = 0; i <= 12; i++) g.step([{ shoot: true }, { shoot: true }])
  for (const t of g.tanks) assert.deepEqual([t.kills, t.damage, t.hp, t.respawn], [1, 3, 0, 200])
  for (let i = 0; i < 200; i++) g.step([])
  for (const t of g.tanks) assert.deepEqual([t.hp, t.shield], [3, 100])
  const t = g.tanks[0]
  g.bullets.push({ x: t.x, y: t.y, dir: 'right', owner: 1 })
  g.step([])
  assert.equal(t.hp, 3)
})

test('ranking by kills, damage, fewer deaths and disqualification', () => {
  const g = new Game(6, 0)
  assert.equal(compare(g.tanks[0], g.tanks[1]), 0)
  g.tanks[1].deaths = 1
  g.tanks[2].damage = 2
  g.tanks[3].damage = 5
  g.tanks[4].kills = 1
  g.tanks[5].kills = 3
  g.disable(5)
  assert.deepEqual(
    g.ranking().map((t) => t.id),
    [4, 3, 2, 0, 1],
  )
})

test('all player counts, uninterrupted simulated matches, no overlapping tanks', () => {
  for (let n = 2; n <= 10; n++) {
    const g = new Game(n, n % maps.length)
    for (let i = 0; i < 12000; i++) {
      g.step(
        g.tanks.map((t) => ({
          move: (['right', 'up', 'left', 'down'] as const)[(i + t.id) % 4],
          shoot: true,
        })),
      )
      const alive = g.tanks.filter((t) => t.hp)
      assert.equal(new Set(alive.map((t) => t.y * WIDTH + t.x)).size, alive.length)
      assert.ok(alive.every((t) => ['.', 'g'].includes(g.grid[t.y]?.[t.x])))
    }
  }
})
