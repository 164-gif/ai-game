"""Охотник. Загрузите файл через кнопку </> у любого танка."""
from arena import adjacent, distance, dodge, route, shot


def tick(s):
    me = s["me"]
    enemies = s["enemies"]
    if not enemies:
        return {}

    # Среди целей на линии огня предпочитаем танки с низкой бронёй.
    for enemy in sorted(enemies, key=lambda e: e["hp"]):
        aim = shot(s, enemy)
        if aim and not enemy["shield"]:
            return {"aim": aim, "shoot": True, "move": dodge(s)}

    # До следующего шага экономим время на поиске пути.
    if me["delay"]:
        return {}
    target = min(enemies, key=lambda e: distance(me, e))
    move = dodge(s) or route(s, target)
    if not move:
        return {}
    return {"move": move, "shoot": adjacent(s, move) == "b"}
