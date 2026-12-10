<<<<<<< HEAD
# Arcade: four games, Free Play

The arcade now has four games. Each one is Free Play only: best scores stay on the device, and no tokens are awarded.

## What is in the arcade

- `student/games.html` is the hub. It has four cards: Chrome Dino, Flappy Bird, Snake and Hopy. It also shows the signed-in student's wallet, the 200-token expiry countdown and the token history.
- `/games/chrome-dino`, `/games/flappy-bird` and `/games/snake` are pretty URLs (rewrites in `vercel.json`) to standalone pages in `student/games/`. Each page has a fixed "All games" link back to `/games`.
- Hopy is a Godot 4.7.2 web build in `student/games/godot/hopy/`. Godot 4.7.2 is the version Hopy's own release workflow pins.

## Why tokens are not awarded for these games

The server re-simulates reward rounds deterministically, and these four games cannot be re-simulated, so they are Free Play only. The backend (`app/services/game_service.py`, `game_simulators.py`, the wallet and ledger tables) is unchanged. Existing balances still work at checkout.
=======
# Arcade: five games, Free Play

The arcade now has five games. Each one is Free Play only: best scores stay on the device, and no tokens are awarded.

## What is in the arcade

- `student/games.html` is the hub. It has five cards: Chrome Dino, Flappy Bird, Snake, Hopy and Godot Snake. It also shows the signed-in student's wallet, the 200-token expiry countdown and the token history.
- `/games/chrome-dino`, `/games/flappy-bird` and `/games/snake` are pretty URLs (rewrites in `vercel.json`) to standalone pages in `student/games/`. Each page has a fixed "All games" link back to `/games`.
- Hopy and Godot Snake are Godot 4.7.2 web builds in `student/games/godot/hopy/` and `student/games/godot/snake/`. Godot 4.7.2 is the version Hopy's own release workflow pins.

## Why tokens are not awarded for these games

The server re-simulates reward rounds deterministically, and these five games cannot be re-simulated, so they are Free Play only. The backend (`app/services/game_service.py`, `game_simulators.py`, the wallet and ledger tables) is unchanged. Existing balances still work at checkout.
>>>>>>> 2113144 (Upgraded code)

## CSP-safe changes to the uploaded games

The site's Content-Security-Policy forbids inline scripts and inline event handlers, and `X-Frame-Options: DENY` forbids iframes. So:

- The single inline `<script>` in each standalone game moved to `student/js/games/standalone/<slug>.js`. Its CSS stays inline.
<<<<<<< HEAD
- Hopy's inline bootstrap moved to `student/games/godot/hopy/hopy-boot.js`.
=======
- Each Godot shell's inline bootstrap moved to `student/games/godot/<name>/<name>-boot.js`.
>>>>>>> 2113144 (Upgraded code)
- Hopy's two shell buttons (Launch Tab and dismiss) use `data-action` attributes handled by delegated listeners in `hopy-boot.js`, instead of `onclick`.

## Removed

- The six retired game pages and their modules, the stage bridge (`trayup-bridge.js`), `sound.js`, `seeded-rng.js`, and the local-badges panel.

## Known limits

- Godot draws its custom mouse cursors and window icon from `blob:` images, and `img-src` does not allow `blob:`. Those are blocked, so the games use the default cursor and icon. Gameplay is unaffected. Loosening the site-wide CSP was not worth it for this.
- `frontend/` is an older copy of the site that the Flask backend serves at `/frontend/student/games.html`. It still contains the six retired games. It was not changed here.

## Source

- `games-src/godot/hopy` is the Hopy project, unchanged.
<<<<<<< HEAD
=======
- `games-src/godot/snake` is the Snake project. It has a Web export preset added (`export_presets.cfg`), because the upload had none.
>>>>>>> 2113144 (Upgraded code)
- `.vercelignore` keeps `games-src/` out of the deployed site.

## Tests

- `tests/test_game_pages.py` checks the hub cards, the pretty URLs, the absence of inline scripts and handlers, the Godot build files, and that the retired pages are gone.
- `tests/frontend/games-and-rewards.test.js` checks the Free Play hub, the zero-API guest path, the signed-in wallet, the full-wallet countdown, the token history, and that every card link resolves.
- Hopy's nine headless Godot test scenes pass from the shipped source.
