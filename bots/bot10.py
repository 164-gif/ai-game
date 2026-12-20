"""Базовый бот для всех трёх режимов TankBots."""
from arena import adjacent, danger, distance, dodge, route, shot


def tick(s):
    me = s["me"]
    enemies = sorted(s["enemies"], key=lambda e: (bool(e["shield"]), distance(me, e)))
    center = {"x": len(s["grid"][0]) // 2, "y": len(s["grid"]) // 2}
    zone = s["zone"]
    target = enemies[0] if enemies else center
    if zone or (s["safe"] and s["tick"] > 4000):
        target = center

    a = {}
    risk = danger(s, 45)
    if (me["x"], me["y"]) in risk and not me["shield"]:
        a["ability"] = "shield"
    for e in enemies:
        aim = shot(s, e)
        if aim and e["shield"] < 5 * distance(me, e):
            a.update(aim=aim, shoot=True, ammo="fast")
            break
    # Планируем следующий шаг до окончания текущего.
    if me["delay"] > 10:
        return a

    move = dodge(s)
    holding = zone and zone["owner"] == me["id"]
    if not move and not holding and (not a.get("shoot") or target is center):
        move = route(s, target, risk) or route(s, target)
    if move:
        if adjacent(s, move) == "b":
            if not a.get("shoot"):
                a.update(aim=move, shoot=True)
        else:
            a["move"] = move
            if distance(me, target) > 8 and me["energy"] >= 75:
                a.setdefault("ability", "boost")
    if holding and not a.get("shoot"):
        a.setdefault("ability", "mine")
    return a
