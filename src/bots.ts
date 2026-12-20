import helpers from './arena.py?raw'
const botFiles = import.meta.glob('../bots/bot*.py', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>
import type { Command, Game } from './game'

export const names = [
  'Blitz',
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
  if (!code) throw new Error('Missing Python bot file: ' + file)
  return { name: names[i], file, code, mode: 'python' }
}
export class Brain {
  worker = new Worker(new URL('brain.js', document.baseURI))
  action: Command = {}
  private initPromise?: Promise<void>
  private responseTimer?: number
  private rejectInit?: (error: Error) => void
  onerror?: (error: Error) => void

  constructor() {
    this.worker.onmessage = ({ data }) => {
      if (data.ready) {
        this.rejectInit = undefined
        this.initPromise = undefined
      } else if (data.error) {
        const error = new Error(data.error)
        if (this.rejectInit) {
          this.rejectInit(error)
          this.rejectInit = undefined
          this.initPromise = undefined
        } else this.onerror?.(error)
      } else if (data.action) {
        window.clearTimeout(this.responseTimer)
        this.action = data.action
      }
    }
    this.worker.onerror = (event) => {
      const error = new Error(event.message || 'Ошибка рабочего потока Python')
      if (this.rejectInit) this.rejectInit(error)
      else this.onerror?.(error)
      this.rejectInit = undefined
      this.initPromise = undefined
    }
  }

  init(source: string, id: number): Promise<void> {
    this.initPromise = new Promise((resolve, reject) => {
      this.rejectInit = reject
      const onMessage = this.worker.onmessage
      this.worker.onmessage = (event) => {
        if (event.data.ready) {
          this.worker.onmessage = onMessage
          this.rejectInit = undefined
          resolve()
        } else onMessage?.call(this.worker, event)
      }
      this.worker.postMessage({ init: true, source, id, helpers })
    })
    return this.initPromise
  }
  update(state: ReturnType<Game['state']>) {
    this.worker.postMessage({ state })
    window.clearTimeout(this.responseTimer)
    this.responseTimer = window.setTimeout(() => {
      const error = new Error('Превышено время решения 500 мс')
      this.stop()
      this.onerror?.(error)
    }, 500)
  }
  stop() {
    this.rejectInit?.(new Error('Worker stopped'))
    this.worker.terminate()
  }
}
