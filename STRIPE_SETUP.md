Stripe + Backend Setup

1. Copy `.env.example` to `.env` and set real values:

- STRIPE_SECRET_KEY - your Stripe secret key (sk_live_...)
- STRIPE_WEBHOOK_SECRET - your webhook signing secret
- STRIPE_PRICE_ID - the Price ID for the product/plan (price_...)
- PORT - backend port (4242 default)
- SUCCESS_URL / CANCEL_URL - redirect URLs after checkout

2. Install dependencies and start the server:

```bash
npm install
node server.js
```

3. Expose webhook endpoint `/webhook` to Stripe (use localtunnel/ngrok in dev). Verify the webhook signature and set `STRIPE_WEBHOOK_SECRET`.

4. Frontend: clicking the `Upgrade` button sends a POST to `/create-checkout-session` with JSON `{ userId }` (the username). Backend creates a Checkout Session and redirects user to Stripe Checkout.

5. On `checkout.session.completed`, the server updates `users.db` (SQLite) and sets `isPaid=1` for that username.

Notes:
- This backend uses a server-side SQLite DB (`users.db`). The current frontend still uses localStorage for users; to fully migrate auth you'd need to switch to backend-based auth (sessions/JWT).
- For testing without Stripe, you can call `/admin/mark-paid` to mark a user paid.
