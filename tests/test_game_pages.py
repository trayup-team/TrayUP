import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "frontend"

# key -> hub href (absolute, so it works from /games and /student/games.html alike)
ARCADE = {
    "chrome_dino": "/games/chrome-dino",
    "flappy_bird": "/games/flappy-bird",
    "snake": "/games/snake",
    "hopy": "/student/games/godot/hopy/index.html",
    "godot_snake": "/student/games/godot/snake/index.html",
}
STANDALONE_SLUGS = ["chrome-dino", "flappy-bird", "snake"]
GODOT_DIRS = ["student/games/godot/hopy", "student/games/godot/snake"]
RETIRED_PAGES = [
    "stack-the-burger", "order-memory-rush", "campus-dino-sprint",
    "flappy-canteen", "campus-snake", "hopy-cyber-jumper",
]
RETIRED_JS = [
    "stack-burger", "order-memory", "dino-runner", "flappy-bird",
    "snake-game", "hopy-jumper", "seeded-rng", "sound", "trayup-bridge",
]

INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>", re.IGNORECASE)
EVENT_ATTRIBUTE = re.compile(r"<[^>]+\s on[a-z]+\s*=", re.IGNORECASE)


def _read(relative):
    return (FRONTEND / relative).read_text(encoding="utf-8")


def _read_repo(relative):
    return (ROOT / relative).read_text(encoding="utf-8")


def _rewrites():
    rules = json.loads(_read("vercel.json"))["rewrites"]
    return {rule["source"]: rule["destination"] for rule in rules}


def _hub_cards():
    return re.findall(r'data-game-card="([a-z_]+)"', _read("student/games.html"))


def test_hub_lists_exactly_the_five_arcade_games():
    assert sorted(_hub_cards()) == sorted(ARCADE)
    hub = _read("student/games.html")
    for href in ARCADE.values():
        assert f'href="{href}"' in hub, href


def test_retired_games_are_gone_from_the_hub_and_the_tree():
    hub = _read("student/games.html")
    for old_key in ["stack_burger", "order_memory", "dino_runner", "snake_classic", "hopy_jumper"]:
        assert f'data-game-card="{old_key}"' not in hub, old_key
    for slug in RETIRED_PAGES:
        assert not (FRONTEND / "student/games" / f"{slug}.html").exists(), slug
    for name in RETIRED_JS:
        assert not (FRONTEND / "student/js/games" / f"{name}.js").exists(), name


def test_hub_has_no_reward_start_buttons_or_game_stage():
    hub = _read("student/games.html")
    assert "data-start-game" not in hub
    assert 'id="game-stage"' not in hub
    assert "Earn verified" not in hub


def test_standalone_pages_have_no_inline_script_or_event_handlers():
    for slug in STANDALONE_SLUGS:
        html = _read(f"student/games/{slug}.html")
        assert not INLINE_SCRIPT.search(html), slug
        assert not EVENT_ATTRIBUTE.search(html), slug
        assert 'href="/games"' in html, slug  # back to the arcade


def test_standalone_scripts_are_external_files_that_exist():
    for slug in STANDALONE_SLUGS:
        html = _read(f"student/games/{slug}.html")
        srcs = re.findall(r'<script src="([^"]+)"', html)
        assert srcs, slug
        for src in srcs:
            assert (FRONTEND / src.lstrip("/")).is_file(), (slug, src)


def test_pretty_urls_point_at_real_pages():
    rewrites = _rewrites()
    for slug in STANDALONE_SLUGS:
        destination = rewrites.get(f"/games/{slug}")
        assert destination == f"/student/games/{slug}.html", slug
        assert (FRONTEND / destination.lstrip("/")).is_file(), destination
    for slug in RETIRED_PAGES:
        assert f"/games/{slug}" not in rewrites, slug


def test_every_hub_link_resolves_to_a_real_file_or_rewrite():
    rewrites = _rewrites()
    for key, href in ARCADE.items():
        if href.startswith("/games/"):
            destination = rewrites.get(href)
            assert destination, href
            assert (FRONTEND / destination.lstrip("/")).is_file(), (key, destination)
        else:
            assert (FRONTEND / href.lstrip("/")).is_file(), (key, href)


def test_godot_builds_are_complete_and_csp_safe():
    for folder in GODOT_DIRS:
        base = FRONTEND / folder
        for name in ["index.html", "index.js", "index.wasm", "index.pck", "index.manifest.json"]:
            assert (base / name).is_file(), (folder, name)
        html = (base / "index.html").read_text(encoding="utf-8")
        assert not INLINE_SCRIPT.search(html), folder
        assert not EVENT_ATTRIBUTE.search(html), folder
        assert '<script src="index.js"' in html, folder
        assert re.search(r'<script src="[a-z-]+-boot\.js"', html), folder


def test_hopy_popout_buttons_are_delegated_not_inline():
    html = _read("student/games/godot/hopy/index.html")
    assert 'data-action="launch-tab"' in html
    assert 'data-action="dismiss-popout"' in html
    boot = _read("student/games/godot/hopy/hopy-boot.js")
    assert "launch-tab" in boot and "dismiss-popout" in boot


def test_game_sources_are_kept_and_build_outputs_are_not():
    assert (ROOT / "games-src/godot/hopy/project.godot").is_file()
    assert (ROOT / "games-src/godot/snake/project.godot").is_file()
    assert (ROOT / "games-src/godot/snake/export_presets.cfg").is_file()
    for folder in ["games-src/godot/hopy", "games-src/godot/snake"]:
        assert not (ROOT / folder / ".godot").exists(), folder
    assert "games-src/" in _read_repo(".vercelignore")


def test_frontend_directories_are_not_duplicated_at_repo_root():
    for name in ("admin", "assets", "css", "js", "kitchen", "shared", "student", "vendor"):
        assert not (ROOT / name).exists(), name
        assert (FRONTEND / name).is_dir(), name


def test_frontend_entry_files_are_not_duplicated_at_repo_root():
    for name in ("index.html", "loginpage.html", "vercel.json", "API_INTEGRATION.md"):
        assert not (ROOT / name).exists(), name
        assert (FRONTEND / name).is_file(), name

    for name in ("api.js", "checkout.html", "checkout.js", "redesign.css", "famapp-payee-qr.png", "IMAGES.md"):
        assert not (ROOT / name).exists(), name
