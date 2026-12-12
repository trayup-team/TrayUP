# Application entry point for running the TrayUP Flask server.
import os
import sys
from pathlib import Path

PROJECT_ROOT = str(Path(__file__).resolve().parent)
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from app import create_app

# Production is the default. For local development, set FLASK_CONFIG=development in .env.
app = create_app(os.getenv("FLASK_CONFIG", "production"))

if __name__ == "__main__":
    app.run(port=8000)
