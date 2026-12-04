# Storefront redesign: notes

Scope: the customer-facing storefront (home page) and the shared header, plus the
look of the other student pages. Admin and kitchen screens are unchanged.

## What changed
- `frontend/index.html`: rewritten markup, same IDs and hooks. Copy is sentence case, with no
  eyebrow labels, numbering, arrows or emoji.
- `frontend/shared/components.js`: header with one search field, an SVG cart link and no emoji.
- `frontend/student/js/menu.js`: removed decorative template text; mood buttons expose
  `aria-pressed`; the home cart link opens the drawer without navigating.
- `frontend/student/js/home-figures.js` (new): mounts the Hairline figure in "Can't decide?".
- `frontend/css/redesign.css` (new): all rules scoped to `.student-page`. Tokens, type,
  header, hero, categories, cards, mood, roulette, footer, cart drawer, mobile dock,
  reduced motion.
- Shared label style (sentence case, untracked) is applied to student pages only,
  through `redesign.css`. `global.css`, `components.css` and `student.css` are unchanged.
- Every student page except `login.html` (dark full-screen design) and
  `order-placed-animation.html` links `redesign.css` and sets `data-astryx-theme="neutral"`.

## Vendored third-party code
- `vendor/hairline/hairline.js`: `@lucasmarkes/hairline` 0.5.1, minified ESM build. MIT, see `vendor/hairline/LICENSE`.
- `vendor/astryx/theme.css`: `@astryxdesign/theme-neutral` 0.7.17, compiled CSS. MIT, see `vendor/astryx/NOTICE.md`.
- `vendor/fonts/`: Figtree and DM Serif Display, latin subsets, SIL OFL 1.1 (licence files included).

## Verification
- Frontend jsdom suite: 154/154 pass.
- Backend pytest: 1143 pass, 9 skipped (same skips as before).
- Browser checks (Playwright, mocked API): cart drawer, mood filter, random pick, add to cart,
  cart navigation on product and cart pages, Hairline mount, no page errors.
- Admin and kitchen screens: pixel-identical to the original upload.

## Known gaps
- Legacy `student.css` still holds hard-coded colours; the cart, checkout, profile, tracking
  and games pages got the new tokens, header and type, not full redesigns.
- The games page keeps its own arcade header and palette.
- The "Featured" badge comes from an existing fallback that marks the first six items.
  Left unchanged.
