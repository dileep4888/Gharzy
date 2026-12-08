# Gharzy Manual Test Checklist

Use this checklist to verify every storefront, payment, inventory, and admin workflow end to end.

---

## 1. Browsing & Add to Cart
- [ ] Visit `/` and confirm all **6 products** render with crisp images, ₹ selling price, MRP, and discount badge (only where `MRP > price`).
- [ ] Visit `/product/magic-face-wash` and verify copy contains no medical/guaranteed-tan-removal claims, shows **"MRP inclusive of all taxes"**, Country of Origin, and Manufacturer.
- [ ] Click **Add to Cart** on any product; verify Cart Drawer slides open, bag counter updates, and refreshing the browser preserves cart items (`localStorage`).
- [ ] On Product Detail page, test the **Delivery Pincode Checker** with `560038` (Bengaluru) and `400001` (Mumbai) to confirm city, state, ETA, and COD eligibility display.

## 2. Coupon Code (`FIRST50`) & Shipping Math
- [ ] Add `Silicone Scalp Massager Shampoo Brush` (₹129) to cart → go to `/checkout` → try applying `FIRST50`: verify rejection message (`Minimum order value of ₹299 required`).
- [ ] Increase quantity to 3 (`₹387`) → apply `FIRST50` → verify **₹50 discount** applies (`₹337` discounted subtotal + `₹49` shipping).
- [ ] Increase total above `₹499` → verify **Shipping becomes Free (₹0)**.

## 3. Cash on Delivery (COD) Order
- [ ] Fill valid 10-digit Indian phone (`9876543210`), email, address, and pincode `560038` (verify City/State auto-fill).
- [ ] Select **Cash on Delivery (COD)** → confirm `+₹29 COD Handling Fee` appears in total.
- [ ] Submit order → verify redirect to `/order-success` with `GHZ-...` Order ID and cleared cart.
- [ ] Try placing a second order with the same phone `9876543210` using `FIRST50` → verify server rejects `FIRST50` (`valid only on your first Gharzy order`).

## 4. Razorpay Test Payment (Success & Failure)
- [ ] Add an item to cart → proceed to `/checkout` → select **UPI / Cards / Netbanking** (`₹0` COD fee).
- [ ] Submit order → in Test Mode (or Razorpay Test Modal), choose **Simulate Successful UPI / Card Payment**:
  - Verify server verifies HMAC signature (`/api/payments/razorpay/verify`).
  - Verify redirect to `/order-success` with `paymentStatus: paid`.
- [ ] Repeat with another order, but choose **Simulate Failed / Cancelled Payment**:
  - Verify user receives friendly error banner and can retry.
  - Verify product stock count in `/admin` → Products is **restored** automatically!

## 5. Stock Depletion (Stock Going to Zero)
- [ ] In `/admin` → Products, set a product's stock to `1` and save.
- [ ] Place an order for quantity `1` of that product.
- [ ] Reload `/shop` and the product detail page → confirm badge shows **Out of Stock** and **Add to Cart / Buy Now** buttons are disabled.
- [ ] Attempting to POST `/api/orders` directly for that product returns `400` out-of-stock error.

## 6. Admin Panel & Order Tracking
- [ ] Visit `/admin` → claim initial admin account (or sign in via `.env` credentials).
- [ ] Verify **Dashboard** reflects today's order count, revenue, and pending count.
- [ ] Open **Orders** tab → select an order → click **Copy Shipping Details** and verify clipboard has Name, Phone, Address, City/State/Pincode, and Items.
- [ ] Change order status from `confirmed` to `shipped` → visit `/track` as a customer with Order ID + Phone → verify timeline updates to **Dispatched**.
- [ ] Click **Export CSV** and open `gharzy-orders.csv` to confirm all columns export cleanly.
- [ ] Test **Coupons** (create a new code, toggle active/disabled) and **Settings** (update COD fee or Free Shipping threshold and confirm `/checkout` updates immediately).
