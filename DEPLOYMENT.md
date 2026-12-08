# Gharzy Deployment Guide

This guide covers deploying Gharzy in production with managed MySQL, Node.js backend, frontend hosting, custom domain, and SSL.

---

## 1. Provision MySQL Database (PlanetScale / Railway / Aiven)

1. Create a MySQL 8.0+ database named `gharzy` on **Railway**, **Aiven**, or **PlanetScale**.
2. Copy the connection string:
   ```text
   mysql://USERNAME:PASSWORD@HOST:PORT/gharzy
   ```
3. Run schema migration and seed from your local machine or CI:
   ```bash
   DATABASE_URL="mysql://..." npm run db:migrate
   DATABASE_URL="mysql://..." npm run db:seed
   ```
   *(Alternatively, import `server/db/schema.mysql.sql` via your provider's SQL console.)*

---

## 2. Option A — Single-Service Full-Stack Deployment (Render / Railway)

Because `server.ts` serves both `/api/*` and the built Vite SPA (`dist/`), deploying as one Node service is the simplest zero-CORS setup:

1. Push your repository to GitHub.
2. Create a new **Web Service** on **Render** or **Railway**:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `NODE_ENV=production node server.ts`
3. Add Environment Variables from `.env.example`:
   - `NODE_ENV=production`
   - `PORT=3000` (or provider's `$PORT`)
   - `APP_URL=https://www.gharzy.in`
   - `CORS_ORIGIN=https://www.gharzy.in`
   - `DATABASE_URL=mysql://...`
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
   - `SUPPORT_WHATSAPP`, `SUPPORT_EMAIL`, `BUSINESS_ADDRESS`, `GRIEVANCE_OFFICER_NAME`, `GRIEVANCE_OFFICER_EMAIL`
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`

---

## 3. Option B — Split Frontend (Vercel / Netlify) + Backend (Render / Railway)

If you prefer hosting the React frontend separately on **Vercel** or **Netlify**:

1. **Backend (Render / Railway):**
   - Start Command: `NODE_ENV=production node server.ts`
   - Set `CORS_ORIGIN=https://www.gharzy.in,https://gharzy.vercel.app`
   - Set `APP_URL=https://www.gharzy.in`
2. **Frontend (Vercel / Netlify):**
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Add rewrite rules so `/api/*` and `/uploads/*` proxy to your backend URL (e.g., in `vercel.json`):
     ```json
     {
       "rewrites": [
         { "source": "/api/(.*)", "destination": "https://api.gharzy.in/api/$1" },
         { "source": "/uploads/(.*)", "destination": "https://api.gharzy.in/uploads/$1" },
         { "source": "/sitemap.xml", "destination": "https://api.gharzy.in/sitemap.xml" },
         { "source": "/robots.txt", "destination": "https://api.gharzy.in/robots.txt" },
         { "source": "/(.*)", "destination": "/index.html" }
       ]
     }
     ```

---

## 4. Custom Domain & SSL Setup

1. Add `www.gharzy.in` and apex `gharzy.in` in your hosting dashboard.
2. Point DNS records at your registrar (Cloudflare, Namecheap, or GoDaddy):
   - `CNAME` `www` → your Render/Vercel hostname
   - `A` / `ALIAS` `@` → provider IP / target
3. Enable automatic **Let's Encrypt TLS/SSL** (force HTTPS redirect).
4. Update Razorpay Webhook URL to `https://www.gharzy.in/api/payments/razorpay/webhook`.
