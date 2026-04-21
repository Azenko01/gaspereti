# GASPERETY Limited Drop

Premium full-stack website for exclusive number ownership (1-1000), combining digital identity collectible and physical fashion drop.

## Stack

- Frontend: HTML, CSS, Vanilla JS (dark luxury UI with glow interactions)
- Backend: Node.js + Express
- Database: MySQL
- Auth: JWT
- Payment: Stripe Checkout
- Deploy: Netlify Functions (`netlify.toml`)

## Features

- Home hero, scarcity counter, and live activity feed
- Number grid (1-1000) with `free`, `reserved`, `sold` states
- 10-minute temporary reservation timeout
- Race-condition-safe reservation using transaction + `FOR UPDATE`
- Registration / login
- User dashboard (owned numbers + NFT-style cards)
- Admin panel (user/number stats, manual status update, recent orders)
- Stripe checkout session creation + webhook sale finalization
- Special number highlights: `1, 7, 69, 100, 666, 777, 1000`

## Setup

1. Create database and tables:

```bash
mysql -u root -p < db/schema.sql
```

2. Copy env file and edit values:

```bash
copy .env.example .env
```

3. Install and run:

```bash
npm install
npm run dev
```

4. Open:

- Home: `http://localhost:4000/`
- Numbers: `http://localhost:4000/numbers.html`
- Dashboard: `http://localhost:4000/dashboard.html`
- Admin: `http://localhost:4000/admin.html`

## Netlify Connection

- API is connected through `netlify/functions/api.js`
- Routing is configured in `netlify.toml`
- Set the same env vars in Netlify dashboard:
  - `JWT_SECRET` (required)
  - `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
  - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
  - `FRONTEND_BASE_URL`

## Important Notes

- Admin seed user is created in `db/schema.sql` with:
  - email: `admin@drop.local`
  - password hash placeholder (replace with your own secure hash in production)
- For Stripe production use:
  - Secure JWT secret
  - HTTPS
  - Real webhook secret
  - Proper order reconciliation and idempotency checks
