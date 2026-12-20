"""Shared helpers available to every controller as 'arena'."""
import heapq

DIRECTIONS = {"up": (0, -1), "left": (-1, 0), "down": (0, 1), "right": (1, 0)}

def distance(a, b):
    return abs(a["x"] - b["x"]) + abs(a["y"] - b["y"])

def adjacent(s, direction):
    dx, dy = DIRECTIONS[direction]
    x, y = s["me"]["x"] + dx, s["me"]["y"] + dy
    if 0 <= y < len(s["grid"]) and 0 <= x < len(s["grid"][y]):
        return s["grid"][y][x]
    return "#"

def shot(s, enemy):
    """Return a firing direction when there is a clear line."""
    x, y = s["me"]["x"], s["me"]["y"]
    for direction, (dx, dy) in DIRECTIONS.items():
        d = distance(s["me"], enemy)
        if (x + dx*d, y + dy*d) == (enemy["x"], enemy["y"]):
            if all(s["grid"][y+dy*i][x+dx*i] not in "b#" for i in range(1, d)):
                return direction
    return None

def route(s, enemy):
    """First step on a short path, with a penalty for breaking bricks."""
    start = s["me"]["x"], s["me"]["y"]
    goal = enemy["x"], enemy["y"]
    grid = s["grid"]
    queue = [(0, start, None)]
    best = {start: 0}
    while queue:
        cost, pos, first = heapq.heappop(queue)
        if pos == goal:
            return first
        if cost > best[pos]:
            continue
        for direction, (dx, dy) in DIRECTIONS.items():
            x, y = p = pos[0]+dx, pos[1]+dy
            if not (0 <= y < len(grid) and 0 <= x < len(grid[y])):
                continue
            tile = grid[y][x]
            value = cost + (3 if tile == "b" else 1)
            if tile not in "#~" and value < best.get(p, 9999):
                best[p] = value
                heapq.heappush(queue, (value, p, first or direction))
    return None

def dodge(s):
    me = s["me"]
    for bullet in s["bullets"]:
        if bullet["owner"] == me["id"]:
            continue
        dx, dy = DIRECTIONS[bullet["dir"]]
        d = distance(me, bullet)
        if d <= 4 and (bullet["x"] + dx*d, bullet["y"] + dy*d) == (me["x"], me["y"]):
            for direction in (("up", "down") if dx else ("left", "right")):
                if adjacent(s, direction) in ".g":
                    return direction
    return None
