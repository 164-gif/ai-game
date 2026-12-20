export const CELL = 24,
  EDGE = 12
export type Ctx = CanvasRenderingContext2D
export function surface(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  c.imageSmoothingEnabled = false
  return c
}
export function rect(c: Ctx, color: string, x: number, y: number, w = 1, h = 1) {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), w, h)
}
function shade(color: string, amount: number) {
  return (
    '#' +
    color
      .slice(1)
      .match(/../g)!
      .map((v) => {
        const a = Number.parseInt(v, 16)
        return Math.round(amount < 0 ? a * (1 + amount) : a + (255 - a) * amount)
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}
export function random(seed: number) {
  return (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 4294967296) * n)
  }
}

export function paintTank(color: string, phase = 0, layer: 'full' | 'base' | 'gun' = 'full') {
  const c = surface(26, 26)
  const black = '#0a0c12',
    shadow = shade(color, -0.64),
    dark = shade(color, -0.31),
    light = shade(color, 0.47),
    shine = shade(color, 0.84)
  const r = rect.bind(null, c)
  // Two independent caterpillar tracks, looking north.
  r(black, 4, 7, 18, 16)
  for (const x of [1, 18]) {
    r(black, x + 1, 4, 5, 21)
    r(black, x, 5, 7, 19)
    r(shadow, x + 1, 5, 5, 18)
    r(dark, x + 2, 5, 3, 18)
    for (let i = 0; i < 6; i++) {
      const y = 5 + i * 3 + phase
      r(black, x + 1, y + 1, 5, 1)
      r(color, x + 1, y, 5, 1)
      r(light, x + 1, y, 2, 1)
    }
    r(light, x + 1, 5, 5, 1)
    r(shadow, x + 1, 23, 5, 1)
  }
  r(black, 5, 6, 16, 16)
  r(shadow, 6, 7, 14, 15)
  r(dark, 6, 7, 14, 13)
  r(color, 7, 7, 12, 12)
  r(light, 7, 7, 12, 2)
  r(shine, 6, 7, 3, 2)
  r(shine, 17, 7, 3, 2)
  for (const x of [8, 10, 12, 14, 16]) r(black, x, 19, 1, 2)
  if (layer === 'base') return c.canvas
  if (layer === 'gun') c.clearRect(0, 0, 26, 26)
  r(black, 7, 11, 12, 6)
  r(black, 9, 9, 8, 10)
  r(shadow, 8, 11, 10, 5)
  r(dark, 9, 10, 8, 7)
  r(color, 9, 10, 8, 6)
  r(light, 9, 10, 7, 1)
  r(light, 9, 11, 1, 4)
  r(dark, 12, 12, 4, 3)
  r(light, 12, 12, 3, 2)
  r(black, 10, 1, 6, 10)
  r(shadow, 11, 1, 4, 9)
  r(color, 11, 1, 3, 8)
  r(light, 11, 1, 1, 8)
  r(black, 10, 0, 6, 4)
  r(color, 11, 1, 4, 2)
  r(shine, 11, 1, 3, 1)
  return c.canvas
}

function brick(c: Ctx, seed: number) {
  const rand = random(seed)
  const r = rect.bind(null, c)
  r('#341f26', 0, 0, 24, 24)
  for (let row = 0; row < 4; row++) {
    for (let x = row % 2 ? -6 : 0; x < 24; x += 12) {
      const y = 6 * row
      r('#6f2e25', x, y, 11, 5)
      r(['#bf492d', '#ce5030', '#c64427', '#b44228'][rand(4)], x, y, 11, 4)
      r('#ee7446', x, y, 10, 1)
      r('#ff9658', x, y, rand(6) + 2, 1)
      r('#e45d35', x, y + 1, 1, 3)
      r('#8d3426', x + 10, y + 1, 1, 3)
      for (let j = 0; j < 4; j++)
        r(rand(2) ? '#a73b23' : '#df6134', x + 1 + rand(8), y + 1 + rand(3), rand(2) + 1)
    }
  }
  r('#482525', 0, 23, 24, 1)
}
function steel(c: Ctx) {
  const r = rect.bind(null, c)
  r('#222833', 0, 0, 24, 24)
  r('#697483', 0, 0, 23, 23)
  r('#bac7cf', 0, 0, 22, 22)
  r('#dae4e7', 0, 0, 21, 2)
  r('#e6eeef', 0, 0, 2, 21)
  r('#87929e', 2, 21, 20, 1)
  r('#828e9e', 21, 2, 1, 20)
  r('#74808e', 4, 4, 15, 15)
  r('#e0e6ea', 5, 5, 15, 15)
  r('#a3b0be', 5, 5, 14, 14)
  for (let i = 0; i < 13; i++) r('#b1bdc8', 5, 5 + i, 13 - i)
  for (const x of [2, 19])
    for (const y of [2, 19]) {
      r('#58626f', x, y, 2, 2)
      r('#eef3f8', x, y)
    }
}
function leaves(c: Ctx, seed: number) {
  const r = rect.bind(null, c),
    rand = random(seed)
  r('#133626', 0, 0, 24, 24)
  for (let y = -5; y < 27; y += 5)
    for (let x = -5; x < 27; x += 5) {
      const a = x + rand(4),
        b = y + rand(4)
      r('#0c291f', a - 1, b + 1, 8, 6)
      r('#20582c', a, b, 6, 6)
      r('#2e7b30', a - 1, b, 8, 4)
      r('#42952a', a, b - 1, 5, 4)
      r('#64b635', a - 1, b + 1, 3, 2)
      r('#76c432', a + 2, b - 2, 3, 2)
      r(rand(3) ? '#9ed93e' : '#d0ec58', a + 1, b - 1, 2, 1)
      r('#164524', a + 3, b + 3, 2, 2)
      r('#245b20', a + 4, b + 1)
    }
}
function waves(c: Ctx, frame: number) {
  const r = rect.bind(null, c)
  r('#15488c', 0, 0, 24, 24)
  for (let y = 0; y < 24; y += 6)
    for (let i = -1; i < 2; i++) {
      const x = i * 24 + ((y * 2 + frame * 2) % 24)
      r('#1a65b2', x, y, 14, 4)
      r('#1c72c7', x + 10, y + 2, 10, 4)
      r('#308ada', x + 3, y + 1, 8, 2)
      r('#79caff', x + 7, y, 5, 1)
      r('#3a9bea', x + 12, y + 1, 3)
      r('#2682d9', x + 18, y + 4, 4)
    }
}
export function tiles() {
  function make(draw: (c: Ctx, i: number) => void, n: number) {
    return Array.from({ length: n }, (_, i) => {
      const c = surface(CELL, CELL)
      draw(c, i)
      return c.canvas
    })
  }
  return { b: make(brick, 6), '#': make(steel, 1), g: make(leaves, 8), '~': make(waves, 12) }
}
export function floor(w: number, h: number) {
  const c = surface(w, h)
  const r = rect.bind(null, c)
  const rand = random(6772)
  r('#15171b', 0, 0, w, h)
  for (let i = 0; i < 5700; i++) {
    const x = rand(w),
      y = rand(h)
    r(['#1a1c20', '#101216', '#191b1f', '#121418'][rand(4)], x, y, rand(4) + 1, rand(3) + 1)
  }
  for (let i = 0; i < 510; i++) {
    const x = rand(w),
      y = rand(h)
    r('#0c0f13', x, y, 4, 2)
    r('#292b2e', x + 1, y, 2)
    r('#24272b', x + rand(9) - 4, y + rand(9) - 4, rand(3) + 1)
  }
  // Old track marks and chips in the concrete.
  for (let i = 0; i < 32; i++) {
    const x = rand(w),
      y = rand(h)
    for (let j = 0; j < 12; j++)
      for (const d of [0, 14]) {
        if (rand(4)) r('#202226', x + d, y + j * 4, 4, 2)
      }
  }
  for (let i = 0; i < 70; i++) {
    let x = rand(w),
      y = rand(h)
    for (let j = 0; j < 9; j++) {
      r('#0c0e12', x, y, 2, 2)
      x += rand(4) - 1
      y += rand(2)
    }
  }
  return c.canvas
}

export function frame(c: Ctx, w: number, h: number) {
  const r = rect.bind(null, c)
  for (let side = 0; side < 4; side++) {
    c.save()
    c.translate(side === 1 || side === 2 ? w : 0, side >= 2 ? h : 0)
    c.rotate((side * Math.PI) / 2)
    const length = side % 2 ? h : w
    r('#101216', 0, 0, length, 12)
    for (let x = EDGE; x < length - EDGE; x += CELL) {
      r('#343842', x, 0, 23, 11)
      r('#555a65', x, 0, 23, 8)
      r('#757b84', x, 0, 22, 1)
      r('#6c727d', x, 1, 1, 7)
      r('#424852', x + 22, 1, 1, 9)
      r('#242830', x + 1, 8, 21, 1)
      for (const bolt of [2, 19]) {
        r('#858a92', x + bolt, 4, 2, 2)
        r('#262b32', x + bolt, 3, 2, 2)
      }
    }
    c.restore()
  }
  for (const x of [0, w - 12])
    for (const y of [0, h - 12]) {
      r('#22252a', x, y, 12, 12)
      r('#898d95', x, y, 11, 11)
      r('#555a64', x + 1, y + 1, 10, 10)
      r('#222932', x + 3, y + 3, 6, 6)
      r('#838995', x + 4, y + 4, 4, 4)
      r('#454853', x + 4, y + 5, 4, 1)
    }
}
