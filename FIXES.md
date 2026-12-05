# Fix notes

Before these fixes, `pytest` reported 34 failures. Now all 203 tests pass, `pyflakes` reports nothing,
and the migration chain builds a fresh database with no drift from the models.

## Bugs fixed in code

| File | Problem | Fix |
|---|---|---|
| `services/report_service.py` | `PAID_STATUSES` was used but never defined (`NameError` on every money report) | Constant restored |
| `routes/payments.py` | Payment routes exposed a hosted-checkout create/verify flow | Hosted-checkout routes removed; UPI and PhonePe flows remain |
| `services/refund_service.py` | Refund requests required an external payment-provider refund call | Refunds are recorded for manual transfer and admins record the transfer reference |
| `routes/reports.py` | Report lists were returned as bare lists | Wrapped under `days`, `items`, `categories`, `hours` (the shape the tests and API docs use); peak-hours includes `timezone_offset_minutes` |
| `routes/auth.py` | Login clears the session, which also drops the CSRF token, so the next POST failed | Login and logout return a fresh `csrf_token` |

Unused imports were removed from several files.

## Test updates (the code was right, the tests were out of date)

- `test_orders.py`: error codes renamed to `MENU_ITEM_NOT_FOUND`, `QUANTITY_TOO_LARGE`, `INVALID_ITEMS`.
  Repeated menu items are now combined into one line (the documented design), not rejected.
- UPI payment tests cover payment initiation, UTR submission, and staff confirmation.
- Refund tests cover pending manual records and admin confirmation with a transfer reference.
- `test_auth.py`: new test that login returns a CSRF token.

## Behavior decisions to confirm

1. **Callbacks for an unknown order** are acknowledged and logged instead of failing with 500.
   This avoids repeated retries that cannot resolve the missing order.
2. **Repeated menu items** are merged into one line, and the 20-unit limit applies to the combined quantity.
3. **Mismatch errors** return 409 (a conflict with the stored order), not 400.

## Setup after extracting

```powershell
pip install -r requirements.txt
flask --app run db upgrade
python -m pytest -v
```

Expected: `204 passed` (includes an end-to-end workflow test).
