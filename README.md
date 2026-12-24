# Miga y Leña: a bakery whose front table is the shop

A bilingual one-page site for a bakery, with an owner panel. Visitors see which breads come out of the oven each day and at what time, reserve them by WhatsApp, and order a cake with their own message on it. The owner runs everything from a phone.

**Demo project by Linda Liu.** "Miga y Leña" is a fictional bakery in Cuenca, Ecuador. In the demo, the panel saves only in the visitor's browser, so anyone can try it.

**Live:** [site](https://miga-y-lena-demo.netlify.app) · [owner panel](https://miga-y-lena-demo.netlify.app/panel/)

| Site | Owner panel |
|---|---|
| ![Table of breads on desktop](docs/screenshots/desktop-hero.jpg) | ![Panel with live preview](docs/screenshots/panel-desktop.jpg) |
| ![Cake order](docs/screenshots/desktop-cake.jpg) | ![Phone view](docs/screenshots/mobile-hero.jpg) |

## What it does

- **The table:** every bread in the hero is a button that adds it to the order. When one sells out, it leaves the table.
- **Daily counter:** breads grouped by baking time for the chosen pickup day. Closed days and holidays can't be picked. Prices use the promos of the pickup day.
- **Cake orders:** size, flavour and message, drawn on a cake seen from above. The date respects the notice the bakery needs.
- **Panel:** autosaved draft, live preview, undo, list of changes before publishing, history. "Sold out today" resets by itself the next day, and the panel warns when a bread would come out after closing time.
- Spanish at `/`, English at `/en/`.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev       # http://localhost:4321, panel at /panel/
npm test          # rules, order, rendering and database permissions
npm run build     # static site in dist/
```

Without environment variables it runs in demo mode. For a real client, follow `docs/INSTALAR-CLIENTE.md` (Spanish).

## How it is built

```
src/
  data/contenido.json   starting content: everything the owner can edit
  lib/rules.ts          baking days, cakes, promos, hours, checks, list of changes (pure functions)
  lib/render.ts         content -> HTML, used at build time and in the browser
  lib/store.ts          where content lives: the browser (demo) or Supabase
  lib/cart.ts           bread and cake orders for WhatsApp
  scripts/site.ts       browser code of the site
  panel/                owner panel (Preact)
supabase/panel.sql      tables, permissions and the publish function
```

- **Astro 7, plain CSS, TypeScript.** The site is static HTML with a small script of its own. Only the panel loads Preact.
- **One set of render functions** draws the page at build time and again when newer content arrives, so the site, the preview and the published page can't disagree.
- **Publishing is one database transaction** with a version check: if two people edit at once, the second one gets a warning instead of overwriting the first.
- **Permissions live in the database** (row level security). `tests/panel-sql.test.ts` runs the real SQL in Postgres and checks that strangers can't publish, read drafts or upload photos.
- **All owner text is escaped**, links must be `https`, and a Content Security Policy blocks foreign scripts.

## Not included

Online payments, stock counts, staff roles and sales reports. Supabase mode has automated tests for its SQL, but has not yet run against a live Supabase project.

Photos are free-licence stand-ins from Pexels, listed at `/creditos/`.
