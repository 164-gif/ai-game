"""Merlin — размен на перезарядке, стрельба из-за угла, уклонение и контроль зоны."""
from arena import DIRECTIONS, danger, distance, route, tile

DIR = tuple(DIRECTIONS)
CENTER = (18, 12)
contacts = {}
trail = {}
last_step = None


def pos(t):
    return t["x"], t["y"]


def point(p):
    return {"x": p[0], "y": p[1]}


def add(p, d):
    dx, dy = DIRECTIONS[d]
    return p[0] + dx, p[1] + dy


def length(p, q):
    return abs(p[0]-q[0]) + abs(p[1]-q[1])


def zone_dist(p):
    return max(0, abs(p[0]-18)-2) + max(0, abs(p[1]-12)-2)


def aligned(grid, p, q):
    if p == q:
        return False
    if p[0] == q[0]:
        lo, hi = sorted((p[1], q[1]))
        return all(grid[y][p[0]] not in "#b" for y in range(lo+1, hi))
    if p[1] == q[1]:
        lo, hi = sorted((p[0], q[0]))
        return all(c not in "#b" for c in grid[p[1]][lo+1:hi])
    return False


def trace(s, start, d, turn):
    # Ровно одна отражающая поверхность. Учитываем время контакта со сталью.
    p, reflected = start, False
    for step in range(1, 21):
        q = add(p, d)
        if not (0 <= q[0] < 37 and 0 <= q[1] < 25):
            break
        c = s["grid"][q[1]][q[0]]
        if c == "b":
            break
        if c == "#":
            if reflected or step == 1:
                break
            reflected = True
            d = DIR[(DIR.index(d)+turn) % 4]
            continue
        p = q
        yield p, step, reflected


def firing(s, p, enemies, lead, release, energy):
    best, action = 0, {}
    by_pos = {pos(e): e for e in enemies}
    for d in DIR:
        for turn in (1, -1):
            for q, steps, reflected in trace(s, p, d, turn):
                e = by_pos.get(q)
                if not e:
                    # Противник на перезарядке часто продолжает движение по прямой.
                    e = lead.get(q)
                    if e and 0 <= release+steps*5-e["delay"] < 20 and energy >= 60 and best < 3:
                        best, action = 3, dict(aim=d, shoot=True, ammo="fast")
                    continue
                if steps > 14:
                    break
                for fast in (True, False):
                    if fast and (energy < 15 or steps == 1 and e["delay"] >= 12):
                        continue
                    eta = release + steps*(5 if fast else 10)
                    if e["shield"] >= eta:
                        continue
                    locked = e["delay"] >= eta
                    fatal = e["hp"] == 1
                    score = 12 + 19*fatal + 5*(3-e["hp"]) + 7*locked - 0.72*steps
                    if e["energy"] >= 45 and e["ability_cd"] < eta and eta > 7:
                        score -= 5
                    if fast:
                        score += (3 if not locked else -1) - (4 if energy < 55 and not fatal else 0)
                    if s["zone"] and not zone_dist(q):
                        score += 6
                    if score > best:
                        best = score
                        action = dict(aim=d, shoot=True, ammo="fast" if fast else "normal",
                                      bounce="right" if turn==1 else "left")
                break
    return best, action


def tick(s):
    global last_step
    me, now, grid = s["me"], s["tick"], s["grid"]
    p = pos(me)
    zone, storm = s["zone"], s["safe"]
    enemies = s["enemies"]
    occupied = {pos(e) for e in enemies}
    lead = {}
    for e in enemies:
        old = contacts.get(e["id"])
        if old and old[1] != pos(e) and length(old[1], pos(e)) == 1:
            heading = e["hull"]
        else:
            heading = old[2] if old else None
        contacts[e["id"]] = now, pos(e), heading
        if heading and e["delay"] > 0:
            lead[add(pos(e),heading)] = e
    if p != last_step:
        trail[last_step] = now
        last_step = p

    # Окно ближайшей команды и время, до которого нельзя поменять клетку.
    delay = me["delay"]
    ready = delay <= 9
    gun = me["cooldown"] <= 9
    wait = me["cooldown"]
    can_guard = me["ability_cd"] <= 7 and me["energy"] >= 45 and not me["shield"]
    risk = danger(s, 55)
    urgent = risk.get(p, 999)
    guard = can_guard and urgent <= 11 and urgent <= delay+2
    if not ready and not gun:
        return {"ability":"shield"} if guard else {}

    # Точки интереса зависят от режима. В конце королевской битвы важнее быть в круге.
    pickups = {pos(v):v["kind"] for v in s["pickups"] if v["ready"] <= delay}
    threats = sorted(enemies, key=lambda e: distance(me,e)+1.8*e["hp"]+min(6,e["shield"]/15))
    nearby = distance(me,threats[0]) if threats else 99
    goal = pos(threats[0]) if threats else CENTER
    if not enemies:
        recent = [c for c in contacts.values() if now-c[0] < 180 and c[1] != p]
        if recent:
            goal = max(recent)[1]
    if zone:
        goal = CENTER if zone_dist(p) else p
    if storm:
        if s["alive"] > 2 and nearby > 5:
            goal = p
        if now >= 6500 or not enemies:
            goal = CENTER
    if me["hp"] < 3 and not zone:
        repairs = [q for q,kind in pickups.items() if kind=="repair"]
        if repairs:
            med = min(repairs, key=lambda q:length(p,q))
            if length(p,med) <= (9 if me["hp"]==1 else 4) and (not storm or now<7500):
                goal = med

    best_dir = None
    if ready and goal != p:
        excluded = {q for q,t in risk.items() if t<=32 and t>=me["shield"]}
        best_dir = route(s,point(goal),excluded) or route(s,point(goal))
    candidates = [(None,p)]
    if ready:
        for d in DIR:
            q = add(p,d)
            if tile(s,*q) in ".g" and q not in occupied:
                candidates.append((d,q))

    best, choice = -float("inf"), {}
    for d,q in candidates:
        # Не уезжаем с линии выстрела до того, как перезарядится пушка.
        release = max(delay if d else 0,wait)
        locked = (15 if me["boost"]>delay else 30)+delay if d else max(9,delay+2)
        hit = risk.get(q,999)
        must_guard = guard or (can_guard and hit<=10 and hit<=locked)
        energy = me["energy"] - (45 if must_guard else 0)
        cover = 65 if must_guard else me["shield"]
        value = 0
        if hit<=locked and hit>=cover:
            value -= 65 if hit<=12 or not can_guard else 19
        if d and urgent < delay and urgent>=cover:
            value -= 65
        if d:
            value += 5 if d==best_dir else -0.75
            value += 1.6*(length(p,goal)-length(q,goal))
            if now-trail.get(q,-999) < 70:
                value -= 3
            if pickups.get(q)=="repair" and me["hp"]<3:
                value += 22
            if pickups.get(q)=="battery" and energy<70:
                value += 9
        if zone:
            value -= 4*zone_dist(q)
            if not zone_dist(q):
                value += 13
                if not d and not zone_dist(p):
                    value += 1
        if storm:
            margin = min(q[0]-storm["left"],storm["right"]-q[0],
                         q[1]-storm["top"],storm["bottom"]-q[1])
            value += 40*min(0,margin)
            if storm["next"] and storm["next"]-now<140:
                value += 15*min(0,margin-1)
            if now>8500:
                value -= 2*length(q,CENTER)

        attack, a = 0, {}
        if gun and (not d or delay<=wait+1):
            attack,a = firing(s,q,enemies,lead,wait,energy)
            value += attack
        # При открытой линии и вражеском выстреле лучше переждать за углом.
        for e in enemies:
            r = length(q,pos(e))
            if r>12 or not aligned(grid,q,pos(e)):
                continue
            impact = max(e["cooldown"],delay if d else 0) + r*(5 if e["energy"]>=15 else 10)
            if impact <= locked+4 and impact>cover:
                value -= (13 if can_guard else 25) * (1.4 if me["hp"]==1 else 1)
            elif e["cooldown"]>locked and not e["shield"]:
                value += 1
        if must_guard:
            a["ability"]="shield"
        if d:
            a["move"]=d
        if value>best:
            best,choice=value,a

    if ready and best_dir and tile(s,*add(p,best_dir))=="b" and not choice.get("shoot"):
        choice.update(aim=best_dir,shoot=True)
        if urgent>32:
            choice.pop("move",None)
    if not me["ability_cd"] and "ability" not in choice:
        if nearby>8 and choice.get("move") and me["energy"]>=75 and not me["boost"]:
            choice["ability"]="boost"
        elif zone and not zone_dist(p) and nearby>4 and me["energy"]>=82:
            choice["ability"]="mine"
    return choice
