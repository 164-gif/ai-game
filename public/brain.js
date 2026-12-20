// Each tank owns this worker and runs its Python decision loop independently.
importScripts('./python/pyodide.js')
let decide
let snapshot = null
let running = false
let failed = false

self.onmessage = async ({ data }) => {
  if (data.state) {
    snapshot = JSON.stringify(data.state)
    return
  }
  if (!data.init) return
  try {
    const py = await loadPyodide({ indexURL: new URL('./python/', self.location).href, stdout: () => {} })
    py.FS.writeFile('/home/pyodide/arena.py', data.helpers)
    py.globals.set('source', data.source)
    py.globals.set('player_id', data.id)
    py.runPython(`
import json, random
random.seed(317 + player_id)
player = {"__name__": "bot"}
exec(compile(source, "${'bot'}" + str(player_id + 1).zfill(2) + ".py", "exec"), player)
if not callable(player.get("tick")):
    raise ValueError("Нужна функция def tick(s)")

def decide(snapshot):
    action = player["tick"](json.loads(snapshot))
    if action is None:
        return "{}"
    if not isinstance(action, dict):
        raise ValueError("tick должна вернуть словарь или None")
    for key in ("move", "aim"):
        if action.get(key) not in (None, "up", "down", "left", "right"):
            raise ValueError("Неверное направление: " + key)
    return json.dumps({k: action.get(k) for k in ("move", "aim", "shoot")})
`)
    decide = py.globals.get('decide')
    self.postMessage({ ready: true })
    run()
  } catch (error) {
    report(error)
  }
}

function report(error) {
  if (failed) return
  failed = true
  running = false
  self.postMessage({
    error: String(error.message || error)
      .trim()
      .slice(-800),
  })
}

function run() {
  if (running || failed) return
  running = true
  const loop = () => {
    if (!running || failed) return
    if (snapshot !== null) {
      try {
        self.postMessage({ action: JSON.parse(decide(snapshot)) })
      } catch (error) {
        report(error)
        return
      }
    }
    setTimeout(loop, 80)
  }
  loop()
}
