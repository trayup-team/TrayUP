# Pytest automated test suite for test root vercel config.
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _render_web_host():
    yaml_text = (ROOT / "render.yaml").read_text(encoding="utf-8")
    match = re.search(r"- type: web\s*\n\s*name:\s*(\S+)", yaml_text)
    assert match, "render.yaml has no web service"
    return match.group(1) + ".onrender.com"


def _api_destination(vercel_path):
    rewrites = json.loads((ROOT / vercel_path).read_text(encoding="utf-8"))["rewrites"]
    return next(rule["destination"] for rule in rewrites if rule["source"] == "/api/:path*")


def test_root_vercel_json_proxies_api_to_the_render_web_service():
    # The root vercel.json is the one Vercel uses when the project root is the repository root.
    # A stale host here turns every API call into a proxy error page, which the storefront
    # reports as "Request failed".
    host = _render_web_host()
    assert _api_destination("vercel.json").startswith(f"https://{host}/")


def test_frontend_vercel_json_matches_root():
    assert _api_destination("vercel.json") == _api_destination("frontend/vercel.json")


def test_root_vercel_serves_the_frontend_directory():
    config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
    assert config["outputDirectory"] == "frontend"
