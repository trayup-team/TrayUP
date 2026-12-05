# Hopy

Hopy is a fast-paced, physics-driven 2D vertical endless jumper made with Godot 4.

## Objective

Keep climbing by landing on platforms, steer around hazards, and achieve the highest score possible. The player bounces automatically when landing on a platform. A run ends when the player hits a thorn hazard or falls into the abyss.

## Game rules

- Land on platforms while descending to bounce upward automatically.
- Steer left and right to reach the next platform.
- The screen wraps horizontally: leaving one side brings the player back on the other side.
- Build landing streaks to increase the combo.
- Avoid thorn platforms and floating spike mines. Touching a thorn platform is fatal.
- Do not fall below the reachable platforms or beyond the bottom of the play area.
- The game is endless; the objective is to beat the best score.

## Platforms and hazards

| Type | Appearance | Rule |
|---|---|---|
| Normal | White | Gives a standard bounce. |
| Moving | Green | Moves horizontally; land on it to bounce. |
| Crumble | Grey | Gives one bounce, then breaks and disappears. |
| Rainbow | Purple | Gives a stronger 1.5x bounce. |
| Thorn | Red | Hazard; touching it ends the run. |
| Meme | Gold | Gives a standard bounce and triggers a visual/audio effect. |
| Spike mine | Floating orb | Avoid contact while moving between platforms. |

Some normal platforms may move suddenly when approached. The game gradually increases challenge as the score rises.

## Score milestones and modifiers

- At **500 points**, a 3-second warning precedes the Drunk modifier. The effect distorts the screen and camera, adds a 10% vertical bounce boost, and lasts 8 seconds.
- At **700 points**, a 3-second warning precedes inverted horizontal controls. Left and right are swapped for 5 seconds.
- After that, a random Drunk or Inverted Controls modifier is triggered every 500 points, beginning at **1200 points**.
- The background biome changes every 250 points:
  - 0–249: Obsidian Void
  - 250–499: Midnight Slate
  - 500–749: Emerald Horizon
  - 750–999: Twilight Violet
  - 1000+: Celestial Supernova

## Controls

| Input | Action |
|---|---|
| `A` / `D` or `←` / `→` | Steer left / right |
| `Space` / `Enter` | Start or restart |
| `Esc` | Pause or resume |
| `F11` | Toggle fullscreen |
| Touch / drag | Steer on touch devices |
| Device tilt | Steer when motion sensors are available and enabled |

## Run the game

Open this folder in **Godot 4.3 or later** and run `scenes/TitleScreen.tscn` (the project was configured with Godot 4.7). The main scene is configured in `project.godot`.

## Web export

The `Web` export preset is configured for a single-threaded browser build. Install the matching Godot export templates, then run:

```bash
mkdir -p build/web
godot --headless --export-release "Web" build/web/index.html
```

Serve the complete `build/web` directory over HTTP/HTTPS. Do not upload only `index.html`; the JavaScript, WebAssembly, and PCK files generated alongside it are required.

## Tests

Run the included headless test scenes from the project root:

```bash
for test in tests/Test*.tscn; do
    godot --headless "$test" || exit 1
done
```
