# TrayUP deployment checklist

This checklist covers configuration outside the source code. Never commit real credentials or service-account JSON files.

## Render backend

- Root directory: the repository root containing `wsgi.py`, `requirements.txt`, `app/`, and `migrations/`.
- Runtime: Python.
- Build command: `pip install -r requirements.txt`.
- Start command: use the command in `render.yaml` so it enters the application root and applies
  migrations before Gunicorn starts.
- Confirm Render has created the PostgreSQL database and shared key-value store referenced by `render.yaml`.
- Confirm `FLASK_CONFIG=production`, a generated `SECRET_KEY`, `DATABASE_URL`, and `RATELIMIT_STORAGE_URI` are present.
- Keep `FIREBASE_ENABLED=false` unless Firebase sync is deliberately enabled and both `FIREBASE_DATABASE_URL` and a valid secret file at the configured `FIREBASE_SERVICE_ACCOUNT_PATH` are supplied.
- For online payments, set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in Render. Configure the Razorpay webhook to the backend payment-webhook endpoint from the API routes. Use live keys only for live payments and test keys for testing.
- For password-recovery email, set `MAIL_BACKEND=smtp`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM`, and `MAIL_USE_TLS`. Production must not use console email delivery.
- Set `GAME_FRONTEND_ORIGIN` to the exact Vercel production origin, such as `https://your-project.vercel.app` (scheme and hostname only; no path or trailing slash). Do not set it to the Render API URL. Rewarded game POST requests fail closed until this is configured.
- Review Render logs after deployment and confirm `/api/health` responds successfully.
- For the five-minute wallet expiry sweep, set the GitHub Actions repository variable `ENABLE_SCHEDULED_EXPIRY=true` and provide the existing workflow secrets `DATABASE_URL` and `SECRET_KEY`; the workflow runs `expire-game-wallets` after the unpaid-order sweep.

## Vercel frontend

- Root directory: `frontend`.
- Framework preset: `Other`.
- Build command: blank.
- Output directory: `.`.
- Install command: blank.
- In `frontend/vercel.json`, verify both rewrites target the public HTTPS URL shown for your Render Web Service: `/student/games.html` must rewrite to `/frontend/student/games.html`, and `/api/:path*` must rewrite to `/api/:path*`.
- The Vercel Content Security Policy permits WebAssembly compilation for Godot Web exports, but still sets `frame-ancestors 'none'` and `X-Frame-Options: DENY`.
- Deploy again after changing `vercel.json`, then set the same frontend origin in Render as `GAME_FRONTEND_ORIGIN`.

## Production smoke test

1. Open the Vercel site and confirm the menu loads from the API.
2. Open `/student/games.html` while logged out: it should start in Free Play Mode without wallet/session API calls. Sign in as a student during canteen hours and confirm Reward Mode is offered.
3. Confirm rewarded game POST requests succeed only when the `Origin` matches `GAME_FRONTEND_ORIGIN`; a foreign Origin must receive `403`.
4. Sign in as a student and create a small test order using Razorpay test mode first.
5. Confirm the order appears on the kitchen board only after payment is marked paid.
6. Verify collection with the QR/token collection flow; do not use a manual status override.
7. Confirm the order appears in admin history, reports, and refund records as appropriate.
8. Test admin category and canteen settings updates, then reload and confirm persistence.
9. Test an expired/cancelled unpaid order and check that held stock is released.
10. Check browser console, Render logs, and Razorpay webhook delivery logs. Do not claim live payment readiness until the end-to-end payment and webhook flow succeeds.
