export const WIDTH = 27,
  HEIGHT = 19
export const spawns = [
  [2, 2],
  [24, 16],
  [24, 2],
  [2, 16],
  [6, 9],
  [20, 9],
  [13, 2],
  [13, 16],
  [1, 9],
  [25, 9],
]

// The second half of each arena is rotated 180 degrees for opposite spawn pairs.
function arena(top: string[], center: string) {
  const rows = [...top, center, ...top.map((row) => [...row].reverse().join('')).reverse()]
  if (
    rows.length !== HEIGHT ||
    rows.some((row) => row.length !== WIDTH) ||
    spawns.some(([x, y]) => rows[y][x] !== '.')
  )
    throw Error('Invalid map')
  return rows
}
export const maps = [
  {
    name: 'Полигон',
    grid: arena(
      [
        '.......ggg.......#.........',
        '....bb.gg..bbb...#..bbb....',
        '....bb.....b........b......',
        '.......bb.....ggg...b......',
        '.##....b..##..ggg.....gggg.',
        '..bbb.....##.....bbb.##.gg.',
        '..b..ggg.....bb..b......bb.',
        '.....ggg.~~~.........b..bb.',
        '###......~~~...##....b.....',
      ],
      '...bb.....b.....b.....bb...',
    ),
  },
  {
    name: 'Переправа',
    grid: arena(
      [
        '....g.....~~~.........gg...',
        '....g.##..~~~...bbb...gg...',
        '......bb..~~~......##......',
        '..bbb..........gg..##.bbb..',
        '....b..gggbb...gg.......b..',
        '~~.....gg....#....~~~~.....',
        '~~bbb.....#..#....~~~~..###',
        '~~....bb..#..#..b..........',
        '...gg.....#.....b...ggg.bb.',
      ],
      '.........bbb...bbb.........',
    ),
  },
  {
    name: 'Цитадель',
    grid: arena(
      [
        '........#.........#........',
        '....bbb.#.bb...bb.#.bbb....',
        '....b.....bb...bb.....b....',
        '.gg.b.gg......g....gg.b.gg.',
        '.gg...gg.###..g.##.gg...gg.',
        '....b....#.......#....b....',
        'bb..bbb..#.bb.bb.#..bbb..bb',
        '.........#.......#.........',
        '...##..g....g.g....g..##...',
      ],
      '...bb..g.b..g.g..b.g..bb...',
    ),
  },
]
