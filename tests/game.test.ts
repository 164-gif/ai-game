import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, compare, MOVE_DELAY, FIRE_COOLDOWN } from '../src/game'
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
  g.grid[2] = '.'.repeat(WIDTH)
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

test('bullets take ten steps per tile, break bricks and reflect once over water', () => {
  const g = new Game(2, 0)
  g.grid[2] = '....b~#' + '.'.repeat(WIDTH - 7)
  const original = maps[0].grid[2]
  for (let i = 0; i < 19; i++) g.step([{ shoot: true }])
  assert.equal(g.grid[2][4], 'b')
  g.step([])
  assert.equal(g.grid[2][4], '.')
  assert.equal(maps[0].grid[2], original)
  Object.assign(g.tanks[0], { x: 4, cooldown: 0 })
  g.step([{ move: 'right', shoot: true, bounce: 'left' }])
  assert.equal(g.tanks[0].x, 4)
  for (let i = 1; i < 20; i++) g.step([])
  assert.equal(g.bullets[0].x, 5)
  assert.equal(g.bullets[0].dir, 'up')
  assert.equal(g.grid[2][6], '#')
})

test('simultaneous kills, respawn and invulnerability', () => {
  const g = new Game(2, 0)
  Object.assign(g.tanks[1], { x: 3, y: 2 })
  for (let i = 0; i < 2 * FIRE_COOLDOWN + 10; i++) g.step([{ shoot: true }, { shoot: true }])
  for (const t of g.tanks) assert.deepEqual([t.kills, t.damage, t.hp, t.respawn], [1, 3, 0, 200])
  for (let i = 0; i < 200; i++) g.step([])
  for (const t of g.tanks) assert.deepEqual([t.hp, t.shield], [3, 100])
  const t = g.tanks[0]
  g.bullets.push({
    x: t.x,
    y: t.y,
    dir: 'right',
    owner: 1,
    period: 10,
    wait: 10,
    reflected: false,
    bounce: null,
  })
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

test('zone awards only uncontested time and ends at 30 seconds', () => {
  const g = new Game(2, 0, 'zone')
  Object.assign(g.tanks[0], { x: 18, y: 12 })
  Object.assign(g.tanks[1], { x: 19, y: 12 })
  g.step([])
  assert.equal(g.owner, null)
  g.tanks[1].x = 22
  for (let i = 0; i < 3000; i++) g.step([])
  assert.equal(g.over, true)
  assert.equal(g.ranking()[0].control, 3000)
})
test('storm bypasses shield, royale never respawns', () => {
  const g = new Game(2, 0, 'royale')
  Object.assign(g.tanks[1], { x: 18, y: 12 })
  g.tick = 10599
  for (let i = 0; i <= 200; i++) g.step([{ ability: 'shield' }])
  assert.equal(g.over, true)
  assert.equal(g.ranking()[0].id, 1)
  assert.equal(g.tanks[0].respawn, 0)
})
test('fog filters enemies, mine activates, turret moves independently', () => {
  const g = new Game(2, 0, 'zone', true)
  assert.equal(g.state(0).enemies.length, 0)
  Object.assign(g.tanks[0], { x: 18, y: 12 })
  Object.assign(g.tanks[1], { x: 19, y: 12 })
  g.step([{ move: 'left', aim: 'down', ability: 'mine' }])
  assert.deepEqual([g.tanks[0].dir, g.tanks[0].hull, g.tanks[0].energy], ['down', 'left', 70])
  for (let i = 0; i < 50; i++) g.step([{}, { move: 'left' }])
  assert.equal(g.tanks[1].hp, 1)
})

import { Motion } from '../src/motion'

test('continuous held motion covers the full 30 ticks without a stop', () => {
  const g = new Game(2, 0)
  g.grid[2] = '.'.repeat(WIDTH)
  const t = g.tanks[0]
  const track = new Motion(t)
  for (let i = 0; i < 120; i++) {
    g.step([{ move: 'right' }])
    track.update(t, g.tick)
    for (const f of [0, 0.5, 0.95]) {
      const x = track.sample(g.tick + f).x
      assert.ok(Math.abs(x - (2 + (i + f) / 30)) < 1e-8)
    }
  }
})

test('boost changes the remaining travel time without snapping or going backwards', () => {
  const g = new Game(2, 0)
  g.grid[2] = '.'.repeat(WIDTH)
  const t = g.tanks[0]
  const track = new Motion(t)
  let previous = 2
  for (let i = 0; i < 166; i++) {
    g.step([{ move: 'right', ability: i === 5 ? 'boost' : undefined }])
    const before = track.sample(g.tick)
    track.update(t, g.tick)
    const after = track.sample(g.tick)
    assert.ok(Math.abs(after.x - before.x) < 1e-8)
    if (i > 0) assert.ok(after.x > previous && after.x - previous <= 1 / 15 + 1e-8)
    previous = after.x
  }
})
