import { forecast } from './game'
import helpers from './arena.py?raw'

const scope = self as unknown as { postMessage: (data: unknown) => void; forecast: typeof forecast }
scope.forecast = forecast
let py: any,
  decide: (state: string) => string,
  reset: (id: number, seed: number) => void,
  finish: (state: string) => string

self.onmessage = async ({ data }) => {
  try {
    if (data.op === 'init') {
      const indexURL = new URL(`${import.meta.env.BASE_URL}python/`, self.location.origin).href
      const { loadPyodide } = await import(/* @vite-ignore */ indexURL + 'pyodide.mjs')
      py = await loadPyodide({ indexURL, stdout: () => {} })
      py.FS.writeFile('/home/pyodide/arena.py', helpers)
      py.globals.set('source', data.source)
      py.runPython(`
import json, random
program = compile(source, "bot.py", "exec")
memory = {}
def reset(player_id, seed):
    global player
    random.seed(seed + 317 + player_id)
    player = {"__name__": "bot", "memory": memory}
    exec(program, player)
    if not callable(player.get("tick")):
        raise ValueError("Нужна функция def tick(s)")

def decide(snapshot):
    a = player["tick"](json.loads(snapshot))
    if a is None:
        return "{}"
    if not isinstance(a, dict):
        raise ValueError("tick должна вернуть словарь или None")
    dirs = (None, "up", "down", "left", "right")
    for key, values in (("move",dirs),("aim",dirs),("ammo",(None,"normal","fast")),
                        ("ability",(None,"shield","boost","mine")),("bounce",(None,"left","right"))):
        if a.get(key) not in values:
            raise ValueError("Недопустимая команда " + key)
    if not isinstance(a.get("shoot", False), bool):
        raise ValueError("shoot должна быть True или False")
    return json.dumps({k: a[k] for k in ("move","aim","shoot","ammo","ability","bounce") if k in a})

def finish(result):
    if callable(player.get("on_end")):
        player["on_end"](json.loads(result))
    return json.dumps(memory, allow_nan=False)
`)
      decide = py.globals.get('decide')
      reset = py.globals.get('reset')
      finish = py.globals.get('finish')
    }
    let result: unknown = null
    if (data.op === 'init' || data.op === 'reset') reset(data.id, data.seed)
    if (data.op === 'think') result = JSON.parse(decide(JSON.stringify(data.state)))
    if (data.op === 'end') result = JSON.parse(finish(JSON.stringify(data.result)))
    scope.postMessage({ result })
  } catch (error) {
    scope.postMessage({ error: String(error).trim().slice(-900) })
  }
}
