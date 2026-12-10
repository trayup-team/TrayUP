# Game source projects

- `godot/hopy`: Hopy, a Godot 4.7 project. Its web build is served at `/student/games/godot/hopy/`.
<<<<<<< HEAD
=======
- `godot/snake`: Snake, a Godot 4.7 project. Its web build is served at `/student/games/godot/snake/`. A Web export preset was added here (`export_presets.cfg`) because the upload had none.
>>>>>>> 2113144 (Upgraded code)

## Rebuilding the web builds

1. Install Godot 4.7.2 and its export templates.
2. From the project folder, run `godot --headless --export-release "Web" build/web/index.html`.
3. Copy `build/web/*` into `student/games/godot/<name>/`. Then move the inline `<script>` in `index.html` into `<name>-boot.js`, so the page passes the site's no-inline-script CSP. For Hopy, also replace its two `onclick` buttons with `data-action` attributes and add the delegated listeners (see `GAMES_CHANGES.md`).

This folder is excluded from deployment by `.vercelignore`.
