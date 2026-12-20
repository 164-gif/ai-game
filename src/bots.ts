const botFiles = import.meta.glob('../bots/bot*.py', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>
import type { Command, Game } from './game'

export const names = [
  'Merlin',
  'Viper',
  'Frost',
  'Shadow',
  'Spark',
  'Raptor',
  'Nova',
  'Storm',
  'Bolt',
  'Echo',
]
export const colors = [
  '#ffc338',
  '#ff5854',
  '#45aeff',
  '#c081ff',
  '#50df88',
  '#ff80ba',
  '#49e5eb',
  '#ff8d43',
  '#b7ed43',
  '#dce1ed',
]
export type Player = { name: string; code: string; file: string; mode: 'python' | 'wasd' | 'arrows' }

export function defaults(i: number): Player {
  const file = 'bot' + String(i + 1).padStart(2, '0') + '.py'
  const code = botFiles['../bots/' + file]
  if (code === undefined) throw new Error('Missing Python bot file: ' + file)
  return { name: names[i], file, code, mode: 'python' }
}
export class Brain {
  private worker = new Worker(new URL('./brain.worker.ts', import.meta.url), { type: 'module' })
  private cancel?: () => void
  private stopped = false
  private call<T>(data: object, ms = 500): Promise<T> {
    if (this.stopped) return Promise.reject(new Error('Остановлено'))
    if (this.cancel) return Promise.reject(new Error('Бот ещё занят'))
    return new Promise((resolve, reject) => {
      const done = (value?: T, err?: string) => {
        clearTimeout(timeout)
        this.cancel = undefined
        this.worker.onmessage = this.worker.onerror = null
        if (err) reject(new Error(err))
        else resolve(value!)
      }
      const timeout = setTimeout(() => {
        done(undefined, 'Превышен лимит ' + ms + ' мс')
        this.stop()
      }, ms)
      this.worker.onmessage = (e) => done(e.data.result, e.data.error)
      this.worker.onerror = (e) => done(undefined, e.message || 'Ошибка загрузки Python')
      this.cancel = () => done(undefined, 'Остановлено')
      this.worker.postMessage(data)
    })
  }
  init(source: string, id: number, seed = 44) {
    return this.call<void>({ op: 'init', source, id, seed }, 30000)
  }
  reset(id: number, seed: number) {
    return this.call<void>({ op: 'reset', id, seed }, 30000)
  }
  think(state: ReturnType<Game['state']>) {
    return this.call<Command>({ op: 'think', state })
  }
  end(result: object) {
    return this.call<object>({ op: 'end', result })
  }
  stop() {
    this.stopped = true
    this.cancel?.()
    this.worker.terminate()
  }
}
