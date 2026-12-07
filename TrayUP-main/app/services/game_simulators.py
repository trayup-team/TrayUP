"""Deterministic server-side replay verifiers for TrayUP arcade mini-games."""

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

