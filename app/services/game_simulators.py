"""Deterministic server-side replay verifiers for TrayUP arcade mini-games.

Every simulation step uses only IEEE-754 double arithmetic (+, -, *, /, floor, min, max)
shared identically with its matching module under frontend/student/js/games/, ensuring
bit-identical cross-language verification without trusting client-submitted scores.
"""

import math

from app.services.errors import GameError

MAX_SESSION_MS = 300000
MAX_TICKS_60HZ = 18000  # 5 minutes at 60 Hz


def _require_int(value, message="Invalid integer value in game payload."):
    if isinstance(value, bool) or not isinstance(value, int):
        raise GameError("INVALID_GAME_INPUT", message, 400)
    return value


def _validate_elapsed_and_ticks(payload, actual_elapsed_ms, max_ticks=MAX_TICKS_60HZ):
    elapsed_ms = _require_int(payload.get("elapsed_ms"), "The game duration is invalid.")
    total_ticks = _require_int(payload.get("total_ticks"), "The game tick count is invalid.")
    if elapsed_ms < 1 or elapsed_ms > MAX_SESSION_MS:
        raise GameError("INVALID_GAME_INPUT", "The game duration is out of bounds.", 400)
    if total_ticks < 1 or total_ticks > max_ticks:
        raise GameError("INVALID_GAME_INPUT", "The game tick count is out of bounds.", 400)
    if elapsed_ms > actual_elapsed_ms + 1500:
        raise GameError("INVALID_GAME_INPUT", "The submitted duration exceeds the server session time.", 400)
    return elapsed_ms, total_ticks


# ==============================================================================
# 1. Campus Snake (snake_classic) — Deterministic Grid Replay
# ==============================================================================

SNAKE_COLS = 24
SNAKE_ROWS = 16
SNAKE_DIRS = ((0, -1), (1, 0), (0, 1), (-1, 0))  # UP, RIGHT, DOWN, LEFT


def _spawn_snake_apple(rng, snake_body):
    occupied = set(snake_body)
    free = [
        (x, y)
        for y in range(SNAKE_ROWS)
        for x in range(SNAKE_COLS)
        if (x, y) not in occupied
    ]
    if not free:
        return None
    idx = int(math.floor(rng.random() * len(free)))
    return free[min(len(free) - 1, idx)]


def verify_snake_score(rng, payload, actual_elapsed_ms):
    elapsed_ms, total_ticks = _validate_elapsed_and_ticks(payload, actual_elapsed_ms, max_ticks=3600)
    turns_raw = payload.get("turns")
    if not isinstance(turns_raw, list) or len(turns_raw) > total_ticks:
        raise GameError("INVALID_GAME_INPUT", "Snake turn inputs are invalid.", 400)

    turn_map = {}
    last_tick = 0
    for entry in turns_raw:
        if not isinstance(entry, (list, tuple)) or len(entry) != 2:
            raise GameError("INVALID_GAME_INPUT", "Each snake turn must be a [tick, dir] pair.", 400)
        tick = _require_int(entry[0])
        direction = _require_int(entry[1])
        if tick < 1 or tick > total_ticks or tick <= last_tick or direction not in (0, 1, 2, 3):
            raise GameError("INVALID_GAME_INPUT", "Snake turn sequence is out of order or invalid.", 400)
        last_tick = tick
        turn_map[tick] = direction

    snake = [(8, 8), (7, 8), (6, 8), (5, 8)]
    cur_dir = 1
    apple = _spawn_snake_apple(rng, snake)
    score = 0
    min_possible_ms = 0
    died_at = None

    for tick in range(1, total_ticks + 1):
        step_ms = max(65, 135 - score * 3)
        min_possible_ms += step_ms
        if tick in turn_map:
            candidate = turn_map[tick]
            if (candidate + 2) % 4 != cur_dir:
                cur_dir = candidate

        dx, dy = SNAKE_DIRS[cur_dir]
        nx = snake[0][0] + dx
        ny = snake[0][1] + dy
        if nx < 0 or nx >= SNAKE_COLS or ny < 0 or ny >= SNAKE_ROWS:
            died_at = tick
            break

        ate = apple is not None and nx == apple[0] and ny == apple[1]
        body_to_check = snake if ate else snake[:-1]
        if (nx, ny) in body_to_check:
            died_at = tick
            break

        snake.insert(0, (nx, ny))
        if ate:
            score += 1
            apple = _spawn_snake_apple(rng, snake)
            if apple is None:
                died_at = tick
                break
        else:
            snake.pop()

    if died_at is not None and died_at < total_ticks:
        raise GameError("INVALID_GAME_INPUT", "Snake ticks continue after collision.", 400)
    if score >= 3 and elapsed_ms < int(min_possible_ms * 0.80):
        raise GameError("INVALID_GAME_INPUT", "Snake completion speed is faster than physically possible.", 400)
    if score >= 3 and actual_elapsed_ms + 1000 < int(min_possible_ms * 0.80):
        raise GameError("INVALID_GAME_INPUT", "Server session time is too short for this snake score.", 400)

    return score, min(10, score // 3)


# ==============================================================================
# 2. Flappy Canteen (flappy_bird) — Fixed 60 Hz Physics Replay
# ==============================================================================

FLAPPY_W = 864.0
FLAPPY_GROUND = 768.0
FLAPPY_GAP_CENTER = 384.0
FLAPPY_PIPE_X = 940.0
FLAPPY_DT = 1.0 / 60.0
FLAPPY_GRAVITY = 1500.0
FLAPPY_MAX_VEL = 720.0
FLAPPY_FLAP = -480.0
FLAPPY_TIERS = (
    (250.0, 3.0, 110, 150),  # EASY   (0-24)
    (200.0, 4.0, 90, 200),   # NORMAL (25-49)
    (170.0, 5.0, 70, 230),   # HARD   (50+)
)


def _flappy_overlap(rx0, rx1, ry0, ry1, x0, x1, y0, y1):
    return rx0 < x1 and rx1 > x0 and ry0 < y1 and ry1 > y0


def _flappy_pipe_rects(gh):
    return (
        (-39.0, 39.0, gh, gh + 36.0),
        (-36.0, 36.0, gh + 36.0, gh + 560.0),
        (-39.0, 39.0, -gh - 36.0, -gh),
        (-36.0, 36.0, -gh - 560.0, -gh - 36.0),
    )


def verify_flappy_score(rng, payload, actual_elapsed_ms):
    elapsed_ms, total_ticks = _validate_elapsed_and_ticks(payload, actual_elapsed_ms)
    flaps_raw = payload.get("flaps")
    if not isinstance(flaps_raw, list) or len(flaps_raw) > 2000:
        raise GameError("INVALID_GAME_INPUT", "Flappy flap inputs are invalid.", 400)

    flap_set = set()
    prev_flap = -10
    for tick in flaps_raw:
        t = _require_int(tick)
        if t < 1 or t > total_ticks or t <= prev_flap:
            raise GameError("INVALID_GAME_INPUT", "Flap ticks must be strictly increasing within session bounds.", 400)
        if t - prev_flap < 3:
            raise GameError("INVALID_GAME_INPUT", "Flap inputs exceed human cadence limits.", 400)
        prev_flap = t
        flap_set.add(t)

    expected_ms = total_ticks * (1000.0 / 60.0)
    if elapsed_ms + 2500 < expected_ms or actual_elapsed_ms + 2500 < expected_ms:
        raise GameError("INVALID_GAME_INPUT", "Flappy tick count exceeds real elapsed time.", 400)

    tier_idx = 0
    pipes = []

    def spawn_pipe():
        gap, _scroll, _interval, rng_range = FLAPPY_TIERS[tier_idx]
        offset = math.floor(rng.random() * (2 * rng_range + 1)) - rng_range
        pipes.append({"x": FLAPPY_PIPE_X, "y": FLAPPY_GAP_CENTER + offset, "gh": gap / 2.0, "scored": False})

    spawn_pipe()
    bx = 160.0
    by = 384.0
    vy = FLAPPY_FLAP
    spawn_tick = 0
    score = 0
    died_at = None

    for tick in range(1, total_ticks + 1):
        if tick in flap_set:
            vy = FLAPPY_FLAP
            if by < 0.0:
                died_at = tick
                break

        _gap, scroll_spd, interval, _rng_range = FLAPPY_TIERS[tier_idx]
        for p in pipes:
            p["x"] -= scroll_spd
        spawn_tick += 1
        if spawn_tick >= interval:
            spawn_tick = 0
            spawn_pipe()

        vy = min(vy + FLAPPY_GRAVITY * FLAPPY_DT, FLAPPY_MAX_VEL)
        by += vy * FLAPPY_DT

        rx0 = bx - 26.0
        rx1 = bx + 26.0
        ry0 = by - 18.0
        ry1 = by + 18.0
        if ry1 > FLAPPY_GROUND:
            died_at = tick
            break

        hit = False
        for p in pipes:
            if not p["scored"] and _flappy_overlap(
                rx0, rx1, ry0, ry1,
                p["x"] + 49.0, p["x"] + 69.0, p["y"] - (p["gh"] - 2.0), p["y"] + p["gh"],
            ):
                p["scored"] = True
                score += 1
            for x0, x1, y0, y1 in _flappy_pipe_rects(p["gh"]):
                if _flappy_overlap(rx0, rx1, ry0, ry1, p["x"] + x0, p["x"] + x1, p["y"] + y0, p["y"] + y1):
                    hit = True
                    break
            if hit:
                break

        if hit:
            died_at = tick
            break

        pipes = [p for p in pipes if p["x"] > -100.0]
        tier_idx = 0 if score < 25 else (1 if score < 50 else 2)

    if died_at is not None and died_at < total_ticks:
        raise GameError("INVALID_GAME_INPUT", "Flappy ticks continue after collision.", 400)

    return score, min(10, score // 3)


# ==============================================================================
# 3. Chrome Dino Runner (dino_runner) — Fixed 60 Hz Physics Replay
# ==============================================================================

DINO_W = 600.0
DINO_GROUND_Y = 130.0
DINO_BASE_SPEED = 6.0
DINO_MAX_SPEED = 13.5
DINO_ACCEL = 0.001
DINO_JUMP_VY = -11.8
DINO_GRAVITY = 0.66
DINO_FAST_DROP_MULT = 2.8


def _dino_boxes(dy, ducking, on_ground):
    if ducking and on_ground:
        return ((48.0, DINO_GROUND_Y - 22.0, 44.0, 18.0),)
    return (
        (64.0, dy + 2.0, 16.0, 14.0),
        (50.0, dy + 14.0, 22.0, 16.0),
        (54.0, dy + 30.0, 14.0, 8.0),
    )


def _dino_obs_box(obs):
    if obs["type"] == "ptero":
        return (obs["x"] + 10.0, obs["y"] + 8.0, 26.0, 14.0)
    return (obs["x"] + 4.0, obs["y"] + 4.0, obs["w"] - 8.0, obs["h"] - 6.0)


def _boxes_overlap(ax, ay, aw, ah, bx, by, bw, bh):
    return ax < bx + bw and ax + aw > bx and ay < by + bh and ay + ah > by


def verify_dino_score(rng, payload, actual_elapsed_ms):
    elapsed_ms, total_ticks = _validate_elapsed_and_ticks(payload, actual_elapsed_ms)
    events_raw = payload.get("events")
    if not isinstance(events_raw, list) or len(events_raw) > 4000:
        raise GameError("INVALID_GAME_INPUT", "Dino action events are invalid.", 400)

    events_by_tick = {}
    last_tick = 0
    for entry in events_raw:
        if not isinstance(entry, (list, tuple)) or len(entry) != 2:
            raise GameError("INVALID_GAME_INPUT", "Each dino event must be [tick, code].", 400)
        tick = _require_int(entry[0])
        code = _require_int(entry[1])
        if tick < 1 or tick > total_ticks or tick < last_tick or code not in (1, 2, 3, 4):
            raise GameError("INVALID_GAME_INPUT", "Dino event sequence is invalid.", 400)
        last_tick = tick
        events_by_tick.setdefault(tick, []).append(code)
        if len(events_by_tick[tick]) > 4:
            raise GameError("INVALID_GAME_INPUT", "Too many simultaneous dino events on one tick.", 400)

    expected_ms = total_ticks * (1000.0 / 60.0)
    if elapsed_ms + 2500 < expected_ms or actual_elapsed_ms + 2500 < expected_ms:
        raise GameError("INVALID_GAME_INPUT", "Dino tick count exceeds real elapsed time.", 400)

    speed = DINO_BASE_SPEED
    distance = 0.0
    score = 0
    dy = DINO_GROUND_Y - 40.0
    vy = 0.0
    on_ground = True
    ducking = False
    fast_drop = False
    obstacles = []
    next_gap = 260.0
    died_at = None

    def spawn_obstacle():
        nonlocal next_gap
        can_ptero = score >= 300
        roll = rng.random()
        if can_ptero and roll < 0.24:
            heights = (100.0, 78.0, 54.0)
            hy = heights[min(2, int(math.floor(rng.random() * 3.0)))]
            spd_off = 0.8 if rng.random() < 0.5 else -0.6
            obstacles.append({
                "type": "ptero",
                "x": DINO_W + 20.0,
                "y": hy,
                "w": 44.0,
                "h": 32.0,
                "spd": spd_off,
            })
        else:
            is_large = rng.random() < 0.52
            max_cnt = 3 if speed > 8.5 else 2
            cnt = 1 + min(max_cnt - 1, int(math.floor(rng.random() * max_cnt)))
            uw = 24.0 if is_large else 16.0
            uh = 48.0 if is_large else 34.0
            obstacles.append({
                "type": "cactus",
                "x": DINO_W + 20.0,
                "y": DINO_GROUND_Y - uh,
                "w": uw * cnt - (cnt - 1) * 2.0,
                "h": uh,
                "spd": 0.0,
            })
        min_gap = max(175.0, speed * 26.0)
        frac = math.floor(rng.random() * 1000.0) / 1000.0
        next_gap = min_gap + frac * (min_gap * 0.75)

    for tick in range(1, total_ticks + 1):
        for code in events_by_tick.get(tick, ()):
            if code == 1:  # Jump press
                if on_ground:
                    vy = DINO_JUMP_VY
                    on_ground = False
                    ducking = False
                    fast_drop = False
            elif code == 2:  # Jump release
                if vy < -5.2:
                    vy = -5.2
            elif code == 3:  # Duck press
                if on_ground:
                    ducking = True
                else:
                    fast_drop = True
                    if vy < 4.0:
                        vy = 4.0
            elif code == 4:  # Duck release
                ducking = False
                fast_drop = False

        if speed < DINO_MAX_SPEED:
            speed = min(DINO_MAX_SPEED, speed + DINO_ACCEL)
        distance += speed
        score = int(math.floor(distance * 0.025))

        if not on_ground:
            g = DINO_GRAVITY * DINO_FAST_DROP_MULT if fast_drop else DINO_GRAVITY
            vy += g
            dy += vy
            if dy >= DINO_GROUND_Y - 40.0:
                dy = DINO_GROUND_Y - 40.0
                vy = 0.0
                on_ground = True
                fast_drop = False

        if not obstacles or (DINO_W - obstacles[-1]["x"]) >= next_gap:
            spawn_obstacle()

        for obs in obstacles:
            obs["x"] -= (speed + obs["spd"])
        obstacles = [obs for obs in obstacles if obs["x"] + obs["w"] > -40.0]

        d_boxes = _dino_boxes(dy, ducking, on_ground)
        hit = False
        for obs in obstacles:
            ox, oy, ow, oh = _dino_obs_box(obs)
            for dx_b, dy_b, dw_b, dh_b in d_boxes:
                if _boxes_overlap(dx_b, dy_b, dw_b, dh_b, ox, oy, ow, oh):
                    hit = True
                    break
            if hit:
                break
        if hit:
            died_at = tick
            break

    if died_at is not None and died_at < total_ticks:
        raise GameError("INVALID_GAME_INPUT", "Dino ticks continue after obstacle collision.", 400)

    return score, min(10, score // 50)


# ==============================================================================
# 4. Hopy Cyber Jumper (hopy_jumper) — Fixed 60 Hz Endless Vertical Jumper Replay
# ==============================================================================

HOPY_W = 540.0
HOPY_H = 720.0
HOPY_DT = 1.0 / 60.0
HOPY_START_Y = 440.0
HOPY_HALF_W = 24.0
HOPY_LEFT_LIMIT = 85.0
HOPY_RIGHT_LIMIT = 455.0

PLAT_NORMAL = 0
PLAT_MOVING = 1
PLAT_CRUMBLE = 2
PLAT_RAINBOW = 3
PLAT_THORN = 4
PLAT_MEME = 5


def _tri_wave(phase):
    """Deterministic cross-language triangle wave in [-1, 1] with period 4.0 (replaces sin)."""
    p = phase % 4.0
    if p < 1.0:
        return p
    if p < 3.0:
        return 2.0 - p
    return p - 4.0


def _rand_int_range(rng, lo, hi):
    return lo + math.floor(rng.random() * (hi - lo + 1))


def verify_hopy_score(rng, payload, actual_elapsed_ms):
    elapsed_ms, total_ticks = _validate_elapsed_and_ticks(payload, actual_elapsed_ms)
    steers_raw = payload.get("steers")
    if not isinstance(steers_raw, list) or len(steers_raw) > 5000:
        raise GameError("INVALID_GAME_INPUT", "Hopy steering inputs are invalid.", 400)

    steer_map = {}
    last_tick = -1
    for entry in steers_raw:
        if not isinstance(entry, (list, tuple)) or len(entry) != 2:
            raise GameError("INVALID_GAME_INPUT", "Each Hopy steer event must be [tick, dir].", 400)
        tick = _require_int(entry[0])
        direction = _require_int(entry[1])
        if tick < 0 or tick > total_ticks or tick <= last_tick or direction not in (-1, 0, 1):
            raise GameError("INVALID_GAME_INPUT", "Hopy steering sequence is invalid.", 400)
        last_tick = tick
        steer_map[tick] = direction

    expected_ms = total_ticks * (1000.0 / 60.0)
    if elapsed_ms + 2500 < expected_ms or actual_elapsed_ms + 2500 < expected_ms:
        raise GameError("INVALID_GAME_INPUT", "Hopy tick count exceeds real elapsed time.", 400)

    rx = 270.0
    ry = HOPY_START_Y
    vy = -960.0
    cam_y = 360.0
    score = 0
    highest_y = 540.0
    last_x = 270.0
    plat_count = 0
    platforms = [{
        "x": 270.0,
        "y": 540.0,
        "hw": 80.0,
        "type": PLAT_NORMAL,
        "spd": 0.0,
        "dir": 1.0,
        "broken": False,
    }]

    def pick_plat_type(cur_score):
        if plat_count <= 3:
            return PLAT_NORMAL
        if plat_count == 4:
            return PLAT_MOVING
        diff = min(1.0, max(0.0, cur_score / 1000.0))
        r = rng.random()
        moving_c = 0.18 + diff * 0.04
        crumble_c = 0.10 + diff * 0.03
        rainbow_c = 0.16
        thorn_c = (0.18 + diff * 0.07) if cur_score >= 500 else (0.07 if cur_score >= 300 else 0.02)
        meme_c = 0.05
        if r < moving_c:
            return PLAT_MOVING
        if r < moving_c + crumble_c:
            return PLAT_CRUMBLE
        if r < moving_c + crumble_c + rainbow_c:
            return PLAT_RAINBOW
        if r < moving_c + crumble_c + rainbow_c + thorn_c:
            return PLAT_THORN
        if r < moving_c + crumble_c + rainbow_c + thorn_c + meme_c:
            return PLAT_MEME
        return PLAT_NORMAL

    def spawn_next(cur_score):
        nonlocal plat_count, highest_y, last_x
        plat_count += 1
        ptype = pick_plat_type(cur_score)
        if ptype == PLAT_CRUMBLE:
            gap = float(_rand_int_range(rng, 90, 120))
        elif ptype == PLAT_RAINBOW:
            gap = float(_rand_int_range(rng, 115, 140))
        else:
            gap = float(_rand_int_range(rng, 100, 142))
        highest_y -= gap

        proll = rng.random()
        if proll < 0.48:
            sx = float(_rand_int_range(rng, 310, 450)) if last_x < 270.0 else float(_rand_int_range(rng, 90, 230))
        elif proll < 0.70:
            sx = float(_rand_int_range(rng, 410, 455)) if last_x < 270.0 else float(_rand_int_range(rng, 85, 130))
        else:
            sx = float(_rand_int_range(rng, 195, 345))

        spd = float(_rand_int_range(rng, 95, 145))
        mdir = 1.0 if rng.random() < 0.5 else -1.0

        if ptype == PLAT_THORN:
            safe_type = PLAT_MOVING if rng.random() < 0.35 else PLAT_NORMAL
            platforms.append({
                "x": sx,
                "y": highest_y,
                "hw": 52.0,
                "type": safe_type,
                "spd": spd if safe_type == PLAT_MOVING else 0.0,
                "dir": mdir,
                "broken": False,
            })
            tx = float(_rand_int_range(rng, 340, 450)) if sx < 270.0 else float(_rand_int_range(rng, 90, 200))
            if abs(tx - sx) < 140.0:
                tx = 390.0 if sx < 270.0 else 150.0
            thorn_moving = cur_score >= 500 and rng.random() < 0.45
            platforms.append({
                "x": tx,
                "y": highest_y,
                "hw": 44.0,
                "type": PLAT_THORN,
                "spd": 100.0 if thorn_moving else 0.0,
                "dir": -mdir,
                "broken": False,
            })
        else:
            platforms.append({
                "x": sx,
                "y": highest_y,
                "hw": 52.0,
                "type": ptype,
                "spd": spd if ptype == PLAT_MOVING else 0.0,
                "dir": mdir,
                "broken": False,
            })
        last_x = sx

    for _ in range(12):
        spawn_next(0)

    active_steer = steer_map.get(0, 0)
    last_bounce_tick = -100
    drunk_until = -1
    drunk_warn_until = -1
    reached_drunk = False
    invert_until = -1
    invert_warn_until = -1
    reached_invert = False
    drunk_phase = 0.0
    died_at = None

    for tick in range(1, total_ticks + 1):
        if tick in steer_map:
            active_steer = steer_map[tick]

        if drunk_warn_until == tick:
            drunk_until = tick + 480  # 8s at 60Hz
        if invert_warn_until == tick:
            invert_until = tick + 300  # 5s at 60Hz

        is_drunk = tick < drunk_until
        is_inverted = tick < invert_until

        diff = min(1.0, max(0.0, score / 1000.0))
        eff_g = 1550.0 + diff * 280.0
        eff_steer = 460.0 + diff * 110.0

        vy += eff_g * HOPY_DT
        invert_mult = -1.0 if is_inverted else 1.0
        vx = float(active_steer) * invert_mult * eff_steer
        if is_drunk:
            drunk_phase += HOPY_DT * 2.0
            vx += _tri_wave(drunk_phase) * 90.0

        was_falling = vy >= -20.0
        rx += vx * HOPY_DT
        ry += vy * HOPY_DT

        if rx <= -HOPY_HALF_W:
            rx = HOPY_W + HOPY_HALF_W
        elif rx >= HOPY_W + HOPY_HALF_W:
            rx = -HOPY_HALF_W

        for p in platforms:
            if not p["broken"] and p["spd"] > 0.0:
                p["x"] += p["dir"] * p["spd"] * HOPY_DT
                if p["x"] <= HOPY_LEFT_LIMIT:
                    p["x"] = HOPY_LEFT_LIMIT
                    p["dir"] = 1.0
                elif p["x"] >= HOPY_RIGHT_LIMIT:
                    p["x"] = HOPY_RIGHT_LIMIT
                    p["dir"] = -1.0

        if was_falling:
            for p in platforms:
                if p["broken"]:
                    continue
                if abs(rx - p["x"]) <= p["hw"] + 16.0 and (p["y"] - 30.0) <= ry <= (p["y"] + 14.0):
                    if p["type"] == PLAT_THORN:
                        died_at = tick
                        break
                    if tick - last_bounce_tick >= 6:
                        last_bounce_tick = tick
                        ry = p["y"] - 28.0
                        base_v = -960.0 - diff * 85.0
                        if is_drunk:
                            base_v *= 1.10
                        mult = 1.5 if p["type"] == PLAT_RAINBOW else 1.0
                        vy = base_v * mult
                        if p["type"] == PLAT_CRUMBLE:
                            p["broken"] = True
                    break
            if died_at is not None:
                break

        if ry < cam_y:
            cam_y = ry

        cur_height = int(math.floor(max(0.0, (HOPY_START_Y - ry) / 10.0)))
        if cur_height > score:
            score = cur_height
            if score >= 500 and not reached_drunk:
                reached_drunk = True
                drunk_warn_until = tick + 180  # 3s warning
            if score >= 700 and not reached_invert:
                reached_invert = True
                invert_warn_until = tick + 180  # 3s warning

        while highest_y > (cam_y - 360.0) - 750.0:
            spawn_next(score)

        cutoff_y = cam_y + 360.0 + 160.0
        platforms = [p for p in platforms if p["y"] <= cutoff_y]

        if ry > cam_y + 375.0:
            died_at = tick
            break

    if died_at is not None and died_at < total_ticks:
        raise GameError("INVALID_GAME_INPUT", "Hopy ticks continue after game over.", 400)

    return score, min(10, score // 80)
