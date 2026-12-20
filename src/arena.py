"""Helpers for independent TankBots controllers."""
import heapq
import json

DIRECTIONS = {"up": (0, -1), "right": (1, 0), "down": (0, 1), "left": (-1, 0)}


def distance(a, b):
    return abs(a["x"] - b["x"]) + abs(a["y"] - b["y"])


def tile(s, x, y):
    if 0 <= y < len(s["grid"]) and 0 <= x < len(s["grid"][y]):
        return s["grid"][y][x]
    return "#"


def adjacent(s, direction):
    dx, dy = DIRECTIONS[direction]
    return tile(s, s["me"]["x"] + dx, s["me"]["y"] + dy)


def shot(s, enemy):
    x, y = s["me"]["x"], s["me"]["y"]
    d = distance(s["me"], enemy)
    if not d:
        return None
    for direction, (dx, dy) in DIRECTIONS.items():
        if (x + dx*d, y + dy*d) == (enemy["x"], enemy["y"]):
            if all(tile(s, x+dx*i, y+dy*i) not in "b#" for i in range(1, d)):
                return direction
    return None


def route(s, enemy, avoid=()):
    """A* on a grid with destructible bricks and optional forbidden cells."""
    start = s["me"]["x"], s["me"]["y"]
    goal = enemy["x"], enemy["y"]
    queue = [(0, 0, start, None)]
    best = {start: 0}
    while queue:
        _, cost, pos, first = heapq.heappop(queue)
        if pos == goal:
            return first
        if cost > best[pos]:
            continue
        for direction, (dx, dy) in DIRECTIONS.items():
            x, y = p = pos[0]+dx, pos[1]+dy
            cell = tile(s, x, y)
            value = cost + (3 if cell == "b" else 1)
            if cell not in "#~" and p not in avoid and value < best.get(p, 9999):
                best[p] = value
                priority = value + abs(x-goal[0]) + abs(y-goal[1])
                heapq.heappush(queue, (priority, value, p, first or direction))
    return None


def danger(s, horizon=100):
    """Earliest threat per tile, assuming static terrain and no interception."""
    risk = {}
    me = s["me"]
    for m in s["mines"]:
        if m["owner"] != me["id"] and m["arm"] <= horizon:
            risk[m["x"], m["y"]] = m["arm"]
    dirs = list(DIRECTIONS)
    for b in s["bullets"]:
        x, y, d, reflected = b["x"], b["y"], b["dir"], b["reflected"]
        if reflected or b["owner"] != me["id"]:
            risk[x, y] = 0
        for t in range(b["wait"], horizon+1, b["period"]):
            dx, dy = DIRECTIONS[d]
            nx, ny = x+dx, y+dy
            if not (0 <= nx < len(s["grid"][0]) and 0 <= ny < len(s["grid"])):
                break
            c = tile(s, nx, ny)
            if c == "b" or (c == "#" and reflected):
                break
            if c == "#":
                turn = {"left": -1, "right": 1}.get(b["bounce"], 2)
                d = dirs[(dirs.index(d) + turn) % 4]
                reflected = True
            else:
                x, y = nx, ny
            if reflected or b["owner"] != me["id"]:
                risk[x, y] = min(risk.get((x,y), horizon+1), t)
    return risk


def dodge(s):
    me = s["me"]
    x, y = me["x"], me["y"]
    risk = danger(s, 45)
    if (x, y) in risk:
        taken = {(e["x"], e["y"]) for e in s["enemies"]}
        for d, (dx, dy) in DIRECTIONS.items():
            p = (x+dx, y+dy)
            if p not in risk and p not in taken and adjacent(s, d) in ".g":
                return d
    return None


def simulate(s, action, ticks=30, opponents=None):
    """Advance a private copy with held commands using the live physics engine."""
    from js import forecast
    actions = dict(opponents or {})
    actions[s["me"]["id"]] = action or {}
    return json.loads(forecast(json.dumps({"s": s, "actions": actions,
                                            "ticks": max(0, min(300, int(ticks)))})))
