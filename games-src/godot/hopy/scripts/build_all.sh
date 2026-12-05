#!/usr/bin/env bash
set -euo pipefail

# Hopy - Web export and packaging
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BUILD_DIR="$ROOT_DIR/build"
WEB_BUILD_DIR="$BUILD_DIR/web"
WEB_ZIP="$BUILD_DIR/Hopy-Web.zip"

command -v godot >/dev/null 2>&1 || {
    echo "Error: Godot is not installed or is not on PATH."
    exit 1
}

mkdir -p "$WEB_BUILD_DIR"

# Run every headless test scene before exporting.
echo "Running headless tests..."
for test in tests/Test*.tscn; do
    echo "  $test"
    godot --headless "$test" >/dev/null
done

echo "Exporting Web build..."
godot --headless --export-release "Web" "$WEB_BUILD_DIR/index.html"

# Package every generated file, not just index.html.
rm -f "$WEB_ZIP"
(
    cd "$WEB_BUILD_DIR"
    zip -q -r "$WEB_ZIP" .
)

echo "Web build created: $WEB_ZIP"
