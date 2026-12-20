import { basicSetup, EditorView } from 'codemirror'
import { python } from '@codemirror/lang-python'
import { oneDark } from '@codemirror/theme-one-dark'
import { EditorState } from '@codemirror/state'
import { Brain, defaults, type Player } from './bots'
import { Game, type Mode } from './game'

const $ = (id: string) => document.getElementById(id)!
const panel = $('editor') as HTMLDialogElement
const mode = $('mode') as HTMLSelectElement
const name = $('name') as HTMLInputElement
const file = $('file') as HTMLInputElement
const check = $('check') as HTMLButtonElement
const status = $('error')
const code = new EditorView({ parent: $('code') })
let current = 0
let trial: Brain | undefined

function resetStatus() {
  trial?.stop()
  trial = undefined
  check.disabled = false
  status.textContent = ''
  status.className = ''
}
function load(source: string, filename: string) {
  resetStatus()
  $('filename').textContent = filename
  code.setState(
    EditorState.create({
      doc: source,
      extensions: [
        basicSetup,
        python(),
        oneDark,
        EditorState.tabSize.of(4),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) resetStatus()
        }),
      ],
    }),
  )
}
function toggle() {
  $('manual').hidden = mode.value === 'python'
  $('bot').hidden = check.hidden = !$('manual').hidden
  resetStatus()
  code.requestMeasure()
}
mode.onchange = toggle
panel.onclose = resetStatus
$('open').onclick = () => file.click()
file.onchange = async () => {
  const selected = file.files?.[0]
  if (!selected) return
  file.value = ''
  if (selected.size > 256 * 1024) {
    resetStatus()
    status.textContent = 'Выберите файл меньше 256 КБ.'
    return
  }
  load(await selected.text(), selected.name)
}
$('restore').onclick = () => {
  const example = defaults(current)
  load(example.code, example.file)
}
$('download').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([code.state.doc.toString()], { type: 'text/x-python' }))
  a.download = $('filename').textContent || 'bot.py'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function edit(
  id: number,
  players: Player[],
  map: number,
  rules: Mode,
  fog: boolean,
  seed: number,
  save: (value: Player) => void,
) {
  current = id
  const p = players[id]
  mode.value = p.mode
  name.value = p.name
  toggle()
  load(p.code, p.file)
  ;($('api') as HTMLDetailsElement).open = false
  panel.showModal()
  panel.scrollTop = 0
  code.requestMeasure()
  check.onclick = async () => {
    resetStatus()
    const worker = (trial = new Brain())
    check.disabled = true
    status.className = 'good'
    status.textContent = 'Загрузка Python…'
    try {
      await worker.init(code.state.doc.toString(), id, seed)
      const sample = new Game(players.length, map, rules, fog, seed)
      const decisions = []
      for (let i = 0; i < 10 && trial === worker; i++) {
        decisions[id] = await worker.think(sample.state(id))
        for (let k = 0; k < 8; k++) sample.step(decisions)
      }
      if (trial === worker) status.textContent = 'Первые 10 решений прошли без ошибок.'
    } catch (e) {
      if (trial === worker) {
        status.className = ''
        status.textContent = String(e)
      }
    } finally {
      if (trial === worker) {
        worker.stop()
        trial = undefined
        check.disabled = false
      }
    }
  }
  $('save').onclick = () => {
    resetStatus()
    if (!name.value.trim()) {
      status.textContent = 'Введите имя танка.'
      return
    }
    const other = players.find((q, i) => i !== id && mode.value !== 'python' && q.mode === mode.value)
    if (other) {
      status.textContent = 'Это управление уже использует ' + other.name
      return
    }
    save({
      name: name.value.trim(),
      mode: mode.value as Player['mode'],
      file: $('filename').textContent!,
      code: code.state.doc.toString(),
    })
    panel.close()
  }
}
