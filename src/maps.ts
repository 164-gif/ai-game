export const WIDTH = 37,
  HEIGHT = 25
export const CX = Math.floor(WIDTH / 2),
  CY = Math.floor(HEIGHT / 2)
export const spawns = [
  [2, 2],
  [34, 22],
  [34, 2],
  [2, 22],
  [8, 12],
  [28, 12],
  [18, 2],
  [18, 22],
  [2, 12],
  [34, 12],
]
export function rng(seed: number) {
  let n = seed >>> 0
  return (range: number) => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return Math.floor((n * range) / 4294967296)
  }
}
export function generate(seed: number, theme = 3) {
  const rand = rng(seed)
  const grid = Array.from({ length: HEIGHT }, () => Array<string>(WIDTH).fill('.'))
  function put(x: number, y: number, t: string) {
    if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return
    grid[y][x] = grid[HEIGHT - 1 - y][WIDTH - 1 - x] = t
  }
  for (let i = 0; i < 42; i++) {
    const x = rand(WIDTH - 1),
      y = rand(CY + 1)
    const t = ['bbbbbb#ggg~', 'bbbb#ggg~~', 'bbbbb##gg', 'bbbbb##ggg~'][theme]
    const tile = t[rand(t.length)],
      w = 1 + rand(3),
      h = w === 1 ? 3 : 1 + rand(2)
    for (let j = 0; j < w; j++) for (let k = 0; k < h; k++) put(x + j, y + k, tile)
    if (tile === 'b' && rand(2)) put(x, y + h, tile)
  }
  if (theme === 1)
    for (let y = 0; y < HEIGHT; y++) if (y % 8 > 1) for (let x = 11; x < 13; x++) put(x, y, '~')
  if (theme === 2)
    for (let i = -6; i <= 6; i++)
      if (Math.abs(i) > 1) {
        put(CX + i, CY - 6, Math.abs(i) === 6 ? '#' : 'b')
        put(CX - 6, CY + i, Math.abs(i) === 6 ? '#' : 'b')
      }
  for (let y = CY - 2; y <= CY + 2; y++) for (let x = CX - 2; x <= CX + 2; x++) put(x, y, '.')
  for (const [x, y] of spawns)
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) put(x + j, y + k, '.')
  // Keep the approaches to the central objective reachable, including through bricks.
  for (const [x, y] of spawns) {
    for (let j = Math.min(y, CY); j <= Math.max(y, CY); j++) if ('~#'.includes(grid[j][x])) put(x, j, 'b')
    for (let i = Math.min(x, CX); i <= Math.max(x, CX); i++) if ('~#'.includes(grid[CY][i])) put(i, CY, 'b')
  }
  return grid.map((row) => row.join(''))
}
export const maps = ['Полигон', 'Переправа', 'Цитадель', 'Случайная'].map((name, i) => ({
  name,
  grid: generate(41 + i, i),
}))
