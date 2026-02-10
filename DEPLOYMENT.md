# Deployment Guide - Voice Recorder & Note Taker

This guide covers deploying the Voice Recorder backend (Node.js + PostgreSQL + Stripe) to production.

## Prerequisites

- PostgreSQL database (hosted or self-managed)
- Node.js 16+ runtime
- Stripe account (test or live keys)
- Email service (Gmail SMTP or similar) — optional but recommended for email verification
- Hosting platform (Heroku, Railway, Render, AWS, DigitalOcean, etc.)

## Architecture

- **Frontend**: `index.html`, `app.js`, `styles.css` (static files, run locally or serve via CDN)
- **Backend**: Node.js/Express server on port 4242
- **Database**: PostgreSQL with tables for `users` and `recordings`
- **Auth**: JWT-based with email verification
- **Payments**: Stripe subscriptions (test mode by default)

## Local Setup

### 1. Clone / Copy Files
```bash
cd webApp
npm install
```

### 2. Set Up PostgreSQL

#### Option A: Local PostgreSQL
```bash
# Install PostgreSQL locally and create database
createdb voicerecorder

# Test connection
psql -d voicerecorder -c "SELECT NOW();"
```

#### Option B: Hosted PostgreSQL (Recommended for Production)
- Use services like:
  - AWS RDS
  - Neon (serverless PostgreSQL)
  - Railway
  - Render
  - DigitalOcean
- Get connection string: `postgresql://user:password@host:5432/voicerecorder`

### 3. Configure Environment

Copy `.env.example` to `.env` and fill in:

```bash
cp .env.example .env
```

Edit `.env`:
```
PORT=4242
NODE_ENV=development
JWT_SECRET=your_random_secret_key_here

# PostgreSQL Connection
DATABASE_URL=postgresql://user:password@localhost:5432/voicerecorder

# Email (optional for development)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password
FROM_EMAIL=your_email@gmail.com
BASE_URL=http://localhost:4242

# Stripe Test Keys (from https://dashboard.stripe.com/test/apikeys)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_test_...
STRIPE_PRICE_MONTHLY_ID=price_...
STRIPE_PRICE_YEARLY_ID=price_...
SUCCESS_URL=http://localhost:4242/success.html
CANCEL_URL=http://localhost:4242/cancel.html
```

### 4. Run Locally

```bash
npm start
# Server runs on http://localhost:4242
```

Test endpoint:
```bash
curl -X POST http://localhost:4242/register \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"testpass123"}'
```

Expected response (if DATABASE_URL is set):
```json
{"ok": true, "message": "Registered. Check email to verify."}
```

## Production Deployment

### Step 1: Choose Hosting Platform

#### **Heroku** (Easiest for small projects)
```bash
# Install Heroku CLI
# heroku login
# heroku create your-app-name
# heroku addons:create heroku-postgresql:hobby-dev
# git push heroku main
```

#### **Railway.app** (Recommended - Modern, Simple)
1. Go to https://railway.app
2. New Project → GitHub repo
3. Add PostgreSQL plugin (auto-linked as DATABASE_URL)
4. Add environment variables in Settings
5. Deploy from GitHub (auto-deploy on push)

#### **Render.com**
1. Create account → New → Web Service
2. Connect GitHub repo
3. Add PostgreSQL (auto-linked)
4. Set environment variables
5. Deploy

#### **AWS / DigitalOcean / Azure**
- Use App Platform or App Services
- Set up RDS/Managed PostgreSQL separately
- Managed database connection string in environment

### Step 2: Set Environment Variables

In your hosting platform's settings, add:

```
PORT=4242
NODE_ENV=production
JWT_SECRET=<generate-strong-random-secret>

DATABASE_URL=postgresql://user:password@host:5432/voicerecorder

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password
FROM_EMAIL=your_email@gmail.com
BASE_URL=https://your-app-domain.com

STRIPE_SECRET_KEY=sk_live_... (or sk_test_...)
STRIPE_WEBHOOK_SECRET=whsec_live_... (or whsec_test_...)
STRIPE_PRICE_MONTHLY_ID=price_...
STRIPE_PRICE_YEARLY_ID=price_...
SUCCESS_URL=https://your-app-domain.com/success.html
CANCEL_URL=https://your-app-domain.com/cancel.html
```

### Step 3: Deploy

**Railway/Render**: Push to GitHub → Auto-deploys  
**Heroku**: `git push heroku main`  
**Manual**: SSH into server, `git pull`, `npm install`, restart process manager

### Step 4: Configure Stripe Webhook

1. Go to Stripe Dashboard → Webhooks
2. Add endpoint: `https://your-app-domain.com/webhook`
3. Select events: `checkout.session.completed`, `invoice.payment_succeeded`, `customer.subscription.*`
4. Copy signing secret → set as `STRIPE_WEBHOOK_SECRET` in env

### Step 5: Test Deployment

```bash
# Register
curl -X POST https://your-app-domain.com/register \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"testpass"}'

# Login (after email verification via link)
curl -X POST https://your-app-domain.com/login \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"testpass"}'
```

## Frontend Deployment

### Option A: Serve from Backend
Copy `index.html`, `app.js`, `styles.css` into `public/` folder:
```bash
mkdir -p public
cp index.html app.js styles.css public/
```

In `server.js`, add:
```javascript
app.use(express.static('public'));
```

Then frontend is served at `https://your-app-domain.com/`

### Option B: Static Hosting (Netlify, Vercel, S3)
1. Update `BASE_URL` in frontend to point to API domain:
   ```javascript
   const API_BASE = 'https://your-api-domain.com';
   ```
2. Deploy static files to Netlify/Vercel/S3
3. Update CORS in server.js if needed

## Monitoring & Maintenance

### Check Logs
```bash
# Heroku
heroku logs --tail

# Railway
railway logs

# Custom VPS
tail -f /var/log/app.log
```

### Database Backups
```bash
# PostgreSQL backup
pg_dump -h host -U user voicerecorder > backup.sql

# Restore
psql -h host -U user voicerecorder < backup.sql
```

### SSL/HTTPS
- Most platforms auto-provision (Railway, Render, Heroku)
- For custom VPS, use Let's Encrypt / Certbot

## Troubleshooting

| Issue | Solution |
|-------|----------|
| `DATABASE_URL not set` | Ensure env var exists in hosting platform |
| `Stripe webhook not working` | Check signing secret in env, webhook endpoint URL |
| `Email not sending` | Verify SMTP credentials, enable "Less secure apps" for Gmail |
| `CORS errors` | Ensure frontend BASE_URL matches deployed backend domain |
| `503 Service Unavailable` | Check database connection, memory limits, process status |

## Security Checklist

- [ ] Change `JWT_SECRET` to random 32+ char string
- [ ] Use strong PostgreSQL password
- [ ] Enable HTTPS everywhere
- [ ] Set `NODE_ENV=production`
- [ ] Use Stripe **live keys** for production (sk_live_*)
- [ ] Enable database backups
- [ ] Set up log monitoring
- [ ] Keep dependencies updated (`npm audit fix`)
- [ ] Disable admin endpoints in production or add auth
- [ ] Use environment variables for all secrets (no hardcoding)

## Next Steps

1. **Test auth flow**: Register → verify email → login
2. **Test recordings upload**: Login → upload file → check PostgreSQL
3. **Test Stripe**: Click upgrade → test checkout (use 4242 4242 4242 4242 card in test mode)
4. **Monitor**: Check logs, database size, Stripe dashboard
5. **Update dependencies**: Run `npm audit fix` periodically

## Support

For issues, check:
- Application logs
- PostgreSQL error logs  
- Stripe webhook logs
- Email provider logs (Gmail SMTP)

---

**Last Updated**: February 9, 2026
