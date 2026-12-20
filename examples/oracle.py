"""A* + короткие прогоны Монте-Карло + выбор стиля по награде за матч."""
import random
from arena import DIRECTIONS, adjacent, danger, distance, route, shot, simulate

last = {}
habits = {}
policy = None
mode = None


def tick(s):
    global policy, mode
    me = s["me"]
    if policy is None:
        mode = s["mode"]
        q = memory.setdefault(mode, [0.0, 0.0, 0.0])
        policy = random.randrange(3) if random.random() < 0.2 else max(range(3), key=q.__getitem__)
    enemies = sorted(s["enemies"], key=lambda e: (e["hp"] + distance(me, e)))
    # По наблюдаемым перемещениям оцениваем любимое направление противника.
    predictions = {}
    for e in enemies:
        i = e["id"]
        prev = last.get(i)
        hist = habits.setdefault(i, {d: 1 for d in DIRECTIONS})
        if prev and distance(prev, e) == 1:
            hist[e["hull"]] += 1
        last[i] = e
        predictions[i] = {"move": max(hist, key=hist.get), "shoot": True}

    center = {"x": len(s["grid"][0])//2, "y": len(s["grid"])//2}
    target = enemies[0] if enemies else center
    if mode == "zone" or (mode == "royale" and s["tick"] > 4000):
        target = center
    risk = danger(s, 48)
    critical = (me["x"], me["y"]) in risk
    a = {}
    if critical:
        a["ability"] = "shield"
    elif mode == "zone" and s["zone"]["owner"] == me["id"]:
        a["ability"] = "mine"
    elif distance(me, target) > 9:
        a["ability"] = "boost"

    for e in enemies:
        aim = shot(s, e)
        if aim and e["shield"] <= 5 * distance(me, e):
            a.update(aim=aim, shoot=True, ammo="fast")
            break
        # Упреждение на один шаг, если цель пересечёт линию огня.
        dx, dy = DIRECTIONS[e["hull"]]
        future = {"x": e["x"]+dx, "y": e["y"]+dy}
        aim = shot(s, future)
        if aim and abs(e["delay"] - 10*distance(me, future)) < 10:
            a.update(aim=aim, shoot=True)
    if me["delay"]:
        return a
    path = route(s, target, risk) or route(s, target)
    if path and adjacent(s, path) == "b" and not a.get("shoot"):
        a.update(aim=path, shoot=True)
    if not enemies and not critical:
        return dict(a, move=path)

    # Две одинаковые для всех кандидатов выборки ответов соперников.
    scenarios = [predictions, {i: dict(cmd, move=random.choice(list(DIRECTIONS)))
                               for i, cmd in predictions.items()}]
    candidates = [None] + [d for d in DIRECTIONS if adjacent(s, d) in ".g"]
    best, action = -float("inf"), a
    for d in candidates:
        candidate = dict(a, move=d)
        value = 2 if d and d == path else 0
        for others in scenarios:
            result = simulate(s, candidate, 28, others)
            t = result["me"]
            value += ((3, 5, 9)[policy] * t["hp"] + (7, 4, 2)[policy] * (t["damage"]-me["damage"])
                      + 10*(t["kills"]-me["kills"]) + 0.2*(t["control"]-me["control"])
                      - 0.4*distance(t, target) - 30*(not t["hp"]))
        if value > best:
            best, action = value, candidate
    return action


def on_end(result):
    # Контекстный бандит. Награда за место в текущем режиме от 0 до 1.
    if policy is not None:
        reward = 1 - (result["place"]-1)/(result["players"]-1)
        q = memory[mode]
        q[policy] += 0.25 * (reward - q[policy])
