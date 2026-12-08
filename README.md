# Gharzy — Smart Finds for Your Ghar

Production-ready Indian D2C e-commerce store selling 6 curated everyday home and personal-care essentials (₹129–₹449), built with React, Vite, TypeScript, Tailwind CSS, Framer Motion, Zustand, Express, and MySQL (with zero-config SQLite fallback for local preview).

---

## Folder Structure

```text
├── index.html                  # SEO meta tags, Google Fonts (Poppins/Inter/JetBrains Mono), Razorpay script
├── server.ts                   # Express entry point (Helmet, CORS, rate limiting, Vite dev/prod, sitemap/robots)
├── server/
│   ├── config.ts               # .env configuration loader (contact details, Razorpay, SMTP, DB, JWT)
│   ├── db/
│   │   ├── client.ts           # Parameterized MySQL (mysql2) + SQLite (node:sqlite) dual adapter with transactions
│   │   ├── schema.mysql.sql    # Production MySQL 8.0+ DDL schema
│   │   ├── migrate.ts          # Idempotent migration runner (`npm run db:migrate`)
│   │   └── seed.ts             # Idempotent seed script for all 6 products, reviews, FIRST50, and settings
│   ├── middleware/
│   │   ├── auth.ts             # JWT signing and verification for /api/admin/*
│   │   └── validate.ts         # Zod schemas and text/phone sanitization
│   ├── routes/
│   │   ├── public.ts           # Storefront APIs (/products, /orders, /payments/razorpay/*, /pincode/check)
│   │   └── admin.ts            # Protected admin APIs (dashboard, orders, CSV export, products, upload, coupons, settings)
│   └── services/
│       ├── email.ts            # Nodemailer order confirmation & admin alert emails
│       ├── pincode.ts          # Indian 6-digit pincode city/state/ETA/COD lookup
│       ├── razorpay.ts         # Razorpay order creation, HMAC signature & webhook verification
│       └── store.ts            # Server-side pricing, coupon rules, product DTOs, and spec card SVG renderer
└── src/
    ├── App.tsx                 # React Router routes
    ├── index.css               # Tailwind CSS + typography & color system
    ├── lib/
    │   ├── analytics.ts        # GA4 & Meta Pixel hooks via VITE_* env vars
    │   └── seo.ts              # Dynamic document title, OG tags & Product JSON-LD
    ├── store/
    │   ├── cartStore.ts        # Persistent Zustand bag state (localStorage)
    │   └── storeConfigStore.ts # Store settings & contact details from /api/store-config
    ├── components/             # Layout, CartDrawer, ProductCard, ProductImageFrame, MotionPrimitives
    └── pages/                  # Home, Shop, ProductDetail, Cart, Checkout, OrderSuccess, Track, Static, Admin
```

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Fill in `SUPPORT_WHATSAPP` (e.g. `919876543210`), `SUPPORT_EMAIL`, `BUSINESS_ADDRESS`, and `GRIEVANCE_OFFICER_*`.
   - Leave `DATABASE_URL` blank to use the automatic local SQLite database (`./data/gharzy.db`), OR set `DATABASE_URL=mysql://user:password@host:3306/gharzy` for MySQL.
3. **Run migrations & seed (optional—also runs automatically on server start):**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. **Start the development server on port 3000:**
   ```bash
   npm run dev
   ```
5. **Claim your Admin account:**
   Visit `http://localhost:3000/admin`. If `ADMIN_EMAIL` / `ADMIN_PASSWORD` are not set in `.env`, the first-run setup screen lets you create your admin login (stored as a bcrypt hash in `admin_users`).

---

## Razorpay Test-Mode Setup

- **Without keys (Built-in Preview Simulator):** When `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are blank, selecting **UPI / Cards / Netbanking** at checkout opens Gharzy's built-in Razorpay Test Simulator so you can verify both **Successful HMAC Verification** and **Failed Payment Stock Restoration**.
- **With Razorpay Test Keys:**
  1. Sign in to [Razorpay Dashboard](https://dashboard.razorpay.com/) and switch the top toggle to **Test Mode**.
  2. Go to **Account & Settings → API Keys → Generate Test Key**.
  3. Set `RAZORPAY_KEY_ID=rzp_test_...` and `RAZORPAY_KEY_SECRET=...` in `.env`.
  4. In Razorpay Webhooks, point `https://your-domain.com/api/payments/razorpay/webhook` to event `payment.captured` and set `RAZORPAY_WEBHOOK_SECRET`.

---

## Going Live Checklist

1. Switch Razorpay Dashboard to **Live Mode**, complete KYC, and update `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.
2. Configure production SMTP credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) using Resend, Brevo, or SES so order emails send automatically.
3. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in production environment secrets (or claim via `/admin`).
4. Upload real product photos for all 6 items from `/admin` → **Products**.
5. Set `APP_URL`, `CORS_ORIGIN`, `VITE_GA_MEASUREMENT_ID`, and `VITE_META_PIXEL_ID`.
6. Run `npm run build && NODE_ENV=production npm start`.
