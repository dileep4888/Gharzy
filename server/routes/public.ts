import crypto from 'node:crypto';
import { Router } from 'express';
import { config } from '../config.ts';
import { db, withTransaction } from '../db/client.ts';
import {
  couponValidateSchema,
  createOrderSchema,
  normalizeIndianPhone,
  pincodeCheckSchema,
  razorpayVerifySchema,
  reviewCreateSchema,
  sanitizeText,
} from '../middleware/validate.ts';
import { sendOrderConfirmationEmails } from '../services/email.ts';
import { lookupIndianPincode } from '../services/pincode.ts';
import {
  createRazorpayOrder,
  createSimulatedPaymentSignature,
  findCapturedPaymentForOrder,
  isRazorpayConfigured,
  isRazorpayTestMode,
  verifyCapturedRazorpayPayment,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from '../services/razorpay.ts';
import {
  evaluateCoupon,
  getAllProducts,
  getProductBySlug,
  getStoreSettings,
  renderProductCardSvg,
} from '../services/store.ts';

export const publicRouter = Router();

publicRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', store: 'Gharzy' });
});

publicRouter.get('/store-config', async (_req, res) => {
  try {
    const settings = await getStoreSettings();
    res.json({
      storeName: 'Gharzy',
      tagline: 'Smart finds for your ghar.',
      currency: 'INR',
      supportWhatsapp: config.supportWhatsapp,
      supportEmail: config.supportEmail,
      businessAddress: config.businessAddress,
      grievanceOfficerName: config.grievanceOfficerName,
      grievanceOfficerEmail: config.grievanceOfficerEmail,
      razorpayConfigured: isRazorpayConfigured(),
      razorpayTestMode: isRazorpayTestMode(),
      settings,
    });
  } catch (err) {
    console.error('store-config error:', err);
    res.status(500).json({ error: 'Unable to load store configuration.' });
  }
});

publicRouter.get('/assets/card/:slug/:variant', (req, res) => {
  const { slug, variant } = req.params;
  const svg = renderProductCardSvg(slug, variant);
  if (!svg) {
    res.status(404).send('Not found');
    return;
  }
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(svg);
});

publicRouter.get('/products', async (_req, res) => {
  try {
    const products = await getAllProducts(false);
    res.json({ products });
  } catch (err) {
    console.error('GET /products error:', err);
    res.status(500).json({ error: 'Failed to load products.' });
  }
});

publicRouter.get('/products/:slug', async (req, res) => {
  try {
    const product = await getProductBySlug(req.params.slug);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ product });
  } catch (err) {
    console.error('GET /products/:slug error:', err);
    res.status(500).json({ error: 'Failed to load product.' });
  }
});

publicRouter.post('/products/:slug/reviews', async (req, res) => {
  const parsed = reviewCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review input.' });
    return;
  }

  try {
    const product = await db.queryOne<{ id: number }>(
      'SELECT id FROM products WHERE slug = ? AND is_active = 1',
      [req.params.slug]
    );
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const authorName = sanitizeText(parsed.data.authorName, 80);
    const city = sanitizeText(parsed.data.city, 60);
    const comment = sanitizeText(parsed.data.comment, 600);

    await db.execute(
      'INSERT INTO reviews (product_id, author_name, city, rating, comment, verified_purchase) VALUES (?, ?, ?, ?, ?, ?)',
      [product.id, authorName, city, parsed.data.rating, comment, 0]
    );

    const avgRow = await db.queryOne<{ avg_rating: number }>(
      'SELECT AVG(rating) as avg_rating FROM reviews WHERE product_id = ?',
      [product.id]
    );
    if (avgRow && avgRow.avg_rating) {
      await db.execute('UPDATE products SET rating = ? WHERE id = ?', [
        Math.round(Number(avgRow.avg_rating) * 10) / 10,
        product.id,
      ]);
    }

    res.status(201).json({ message: 'Review published. Thank you!' });
  } catch (err) {
    console.error('POST review error:', err);
    res.status(500).json({ error: 'Unable to submit review.' });
  }
});

publicRouter.post('/pincode/check', (req, res) => {
  const parsed = pincodeCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pincode.' });
    return;
  }
  const result = lookupIndianPincode(parsed.data.pincode);
  res.json(result);
});

publicRouter.post('/coupons/validate', async (req, res) => {
  const parsed = couponValidateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid coupon request.' });
    return;
  }

  try {
    const result = await evaluateCoupon(parsed.data.code, parsed.data.subtotal, parsed.data.phone);
    if (!result.valid) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    console.error('coupon validate error:', err);
    res.status(500).json({ error: 'Could not verify coupon right now.' });
  }
});

publicRouter.post('/orders', async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Please check your shipping details.',
    });
    return;
  }

  const input = parsed.data;
  const pincodeInfo = lookupIndianPincode(input.pincode);
  if (!pincodeInfo.valid || !pincodeInfo.serviceable) {
    res.status(400).json({
      error: 'Sorry, we currently cannot deliver to this pincode via courier.',
    });
    return;
  }

  try {
    const settings = await getStoreSettings();

    // Consolidate duplicate product IDs
    const qtyByProduct = new Map<number, number>();
    for (const item of input.items) {
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
    }

    const orderResult = await withTransaction(async (tx) => {
      let subtotal = 0;
      const verifiedItems: {
        productId: number;
        productName: string;
        productSlug: string;
        unitPrice: number;
        quantity: number;
        lineTotal: number;
      }[] = [];

      for (const [productId, quantity] of qtyByProduct.entries()) {
        const product = await tx.queryOne<{
          id: number;
          slug: string;
          name: string;
          price: number;
          stock: number;
          is_active: number;
        }>('SELECT id, slug, name, price, stock, is_active FROM products WHERE id = ?', [productId]);

        if (!product || !product.is_active) {
          throw new Error('One of the items in your cart is no longer available.');
        }
        if (Number(product.stock) < quantity) {
          throw new Error(
            Number(product.stock) === 0
              ? `"${product.name}" is currently out of stock.`
              : `Only ${product.stock} unit(s) of "${product.name}" left in stock.`
          );
        }

        const unitPrice = Number(product.price);
        const lineTotal = unitPrice * quantity;
        subtotal += lineTotal;
        verifiedItems.push({
          productId: Number(product.id),
          productName: product.name,
          productSlug: product.slug,
          unitPrice,
          quantity,
          lineTotal,
        });

        // Atomic stock decrement guarded by stock >= quantity
        const dec = await tx.execute(
          'UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?',
          [quantity, product.id, quantity]
        );
        if (dec.affectedRows === 0) {
          throw new Error(`Insufficient stock for "${product.name}".`);
        }
      }

      // Coupon validation & recalculation on server
      let discountAmount = 0;
      let appliedCoupon: string | null = null;
      if (input.couponCode) {
        const couponCheck = await evaluateCoupon(input.couponCode, subtotal, input.phone);
        if (!couponCheck.valid) {
          throw new Error(couponCheck.message);
        }
        discountAmount = couponCheck.discountAmount;
        appliedCoupon = couponCheck.code;
        await tx.execute('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?', [
          appliedCoupon,
        ]);
      }

      const discountedSubtotal = Math.max(0, subtotal - discountAmount);
      const shippingFee =
        discountedSubtotal >= settings.free_shipping_threshold ? 0 : settings.shipping_fee;
      const codFee = input.paymentMethod === 'cod' ? settings.cod_fee : 0;
      const totalAmount = discountedSubtotal + shippingFee + codFee;

      // Upsert customer record
      const existingCustomer = await tx.queryOne<{ id: number }>(
        'SELECT id FROM customers WHERE phone = ?',
        [input.phone]
      );
      let customerId: number;
      const cleanName = sanitizeText(input.customerName, 120);
      const cleanEmail = sanitizeText(input.email, 180);
      const cleanAddress = sanitizeText(input.addressLine, 300);
      const cleanLandmark = sanitizeText(input.landmark || '', 150);
      const cleanCity = sanitizeText(input.city, 80);
      const cleanState = sanitizeText(input.state, 80);

      if (existingCustomer) {
        customerId = Number(existingCustomer.id);
        await tx.execute(
          `UPDATE customers SET name = ?, email = ?, last_address = ?, last_pincode = ?, last_city = ?, last_state = ? WHERE id = ?`,
          [cleanName, cleanEmail, cleanAddress, input.pincode, cleanCity, cleanState, customerId]
        );
      } else {
        const custInsert = await tx.execute(
          `INSERT INTO customers (name, phone, email, last_address, last_pincode, last_city, last_state)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [cleanName, input.phone, cleanEmail, cleanAddress, input.pincode, cleanCity, cleanState]
        );
        customerId = custInsert.insertId;
      }

      const orderCode = `GHZ-${Date.now().toString().slice(-6)}${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;

      const initialOrderStatus = input.paymentMethod === 'cod' ? 'confirmed' : 'pending';
      const initialPaymentStatus = 'pending';

      const orderInsert = await tx.execute(
        `INSERT INTO orders (
          order_code, customer_id, customer_name, phone, email, address_line, landmark,
          city, state, pincode, payment_method, payment_status, order_status,
          subtotal, discount_amount, coupon_code, shipping_fee, cod_fee, total_amount
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderCode,
          customerId,
          cleanName,
          input.phone,
          cleanEmail,
          cleanAddress,
          cleanLandmark,
          cleanCity,
          cleanState,
          input.pincode,
          input.paymentMethod,
          initialPaymentStatus,
          initialOrderStatus,
          subtotal,
          discountAmount,
          appliedCoupon,
          shippingFee,
          codFee,
          totalAmount,
        ]
      );

      const orderId = orderInsert.insertId;

      for (const item of verifiedItems) {
        await tx.execute(
          `INSERT INTO order_items (order_id, product_id, product_name, product_slug, unit_price, quantity, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            orderId,
            item.productId,
            item.productName,
            item.productSlug,
            item.unitPrice,
            item.quantity,
            item.lineTotal,
          ]
        );
      }

      return {
        orderId,
        orderCode,
        customerName: cleanName,
        phone: input.phone,
        email: cleanEmail,
        addressLine: cleanAddress,
        landmark: cleanLandmark,
        city: cleanCity,
        state: cleanState,
        pincode: input.pincode,
        paymentMethod: input.paymentMethod,
        paymentStatus: initialPaymentStatus,
        orderStatus: initialOrderStatus,
        subtotal,
        discountAmount,
        couponCode: appliedCoupon,
        shippingFee,
        codFee,
        totalAmount,
        items: verifiedItems,
      };
    });

    if (input.paymentMethod === 'cod') {
      void sendOrderConfirmationEmails(orderResult);
    }

    res.status(201).json({ order: orderResult });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to place order.';
    res.status(400).json({ error: message });
  }
});

publicRouter.post('/payments/razorpay/create-order', async (req, res) => {
  const orderCode = typeof req.body?.orderCode === 'string' ? req.body.orderCode.trim() : '';
  if (!orderCode) {
    res.status(400).json({ error: 'Order code is required.' });
    return;
  }

  try {
    const order = await db.queryOne<{
      id: number;
      order_code: string;
      total_amount: number;
      payment_method: string;
      payment_status: string;
      customer_name: string;
      phone: string;
      email: string;
    }>('SELECT * FROM orders WHERE order_code = ?', [orderCode]);

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.payment_method !== 'online') {
      res.status(400).json({ error: 'This order is set to Cash on Delivery.' });
      return;
    }
    if (order.payment_status === 'paid') {
      res.status(400).json({ error: 'Order is already paid.' });
      return;
    }

    const rzpOrder = await createRazorpayOrder(Number(order.total_amount), order.order_code, {
      order_code: order.order_code,
      phone: order.phone,
    });

    await db.execute('UPDATE orders SET razorpay_order_id = ? WHERE id = ?', [
      rzpOrder.id,
      order.id,
    ]);

    res.json({
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId: rzpOrder.keyId,
      mode: rzpOrder.mode,
      prefill: {
        name: order.customer_name,
        email: order.email,
        contact: `+91${order.phone}`,
      },
    });
  } catch (err) {
    console.error('Razorpay create-order error:', err);
    const message =
      err instanceof Error && err.message.startsWith('Razorpay')
        ? err.message
        : 'Failed to initiate Razorpay payment.';
    res.status(502).json({ error: message });
  }
});

// Helper used in simulated preview checkout when RAZORPAY_KEY_ID is not configured
publicRouter.post('/payments/razorpay/simulate', async (req, res) => {
  if (isRazorpayConfigured()) {
    res.status(403).json({ error: 'Simulated payment is disabled when live Razorpay keys are set.' });
    return;
  }
  const orderCode = typeof req.body?.orderCode === 'string' ? req.body.orderCode.trim() : '';
  const razorpayOrderId =
    typeof req.body?.razorpayOrderId === 'string' ? req.body.razorpayOrderId.trim() : '';
  const outcome = req.body?.outcome === 'fail' ? 'fail' : 'success';

  const order = await db.queryOne<{ id: number; razorpay_order_id: string }>(
    'SELECT id, razorpay_order_id FROM orders WHERE order_code = ?',
    [orderCode]
  );
  if (!order || order.razorpay_order_id !== razorpayOrderId) {
    res.status(404).json({ error: 'Order mismatch.' });
    return;
  }

  if (outcome === 'fail') {
    await restoreOrderStockOnFailure(orderCode);
    res.json({ status: 'failed', message: 'Simulated payment declined. Stock has been restored.' });
    return;
  }

  const paymentId = `pay_sim_${crypto.randomBytes(6).toString('hex')}`;
  const signature = createSimulatedPaymentSignature(razorpayOrderId, paymentId);
  res.json({
    razorpayOrderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: signature,
  });
});

async function restoreOrderStockOnFailure(orderCode: string): Promise<void> {
  await withTransaction(async (tx) => {
    const order = await tx.queryOne<{ id: number; payment_status: string; order_status: string }>(
      'SELECT id, payment_status, order_status FROM orders WHERE order_code = ?',
      [orderCode]
    );
    if (!order || order.payment_status === 'paid' || order.payment_status === 'failed') {
      return;
    }

    const items = await tx.query<{ product_id: number; quantity: number }>(
      'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
      [order.id]
    );
    for (const item of items) {
      if (!item.product_id) continue;
      await tx.execute('UPDATE products SET stock = stock + ? WHERE id = ?', [
        item.quantity,
        item.product_id,
      ]);
    }

    await tx.execute(
      `UPDATE orders SET payment_status = 'failed', order_status = 'cancelled' WHERE id = ?`,
      [order.id]
    );
  });
}

publicRouter.post('/payments/razorpay/fail', async (req, res) => {
  const orderCode = typeof req.body?.orderCode === 'string' ? req.body.orderCode.trim() : '';
  if (!orderCode) {
    res.status(400).json({ error: 'Order code required.' });
    return;
  }
  try {
    await restoreOrderStockOnFailure(orderCode);
    res.json({ ok: true });
  } catch (err) {
    console.error('Razorpay fail cleanup error:', err);
    res.status(500).json({ error: 'Failed to record payment cancellation.' });
  }
});

interface OrderPaidRow {
  id: number;
  order_code: string;
  customer_name: string;
  phone: string;
  email: string;
  address_line: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  payment_method: string;
  payment_status: string;
  subtotal: number;
  discount_amount: number;
  shipping_fee: number;
  cod_fee: number;
  total_amount: number;
  razorpay_order_id: string;
}

async function markOrderPaidAndSendEmails(
  order: OrderPaidRow,
  razorpayPaymentId: string,
  razorpaySignature: string | null
): Promise<void> {
  if (order.payment_status === 'paid') return;

  await db.execute(
    `UPDATE orders
     SET payment_status = 'paid',
         order_status = 'paid',
         razorpay_payment_id = COALESCE(?, razorpay_payment_id),
         razorpay_signature = COALESCE(?, razorpay_signature)
     WHERE id = ?`,
    [razorpayPaymentId, razorpaySignature, order.id]
  );

  const items = await db.query<{
    product_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>('SELECT product_name, quantity, unit_price, line_total FROM order_items WHERE order_id = ?', [
    order.id,
  ]);

  void sendOrderConfirmationEmails({
    orderCode: order.order_code,
    customerName: order.customer_name,
    phone: order.phone,
    email: order.email,
    addressLine: order.address_line,
    landmark: order.landmark || '',
    city: order.city,
    state: order.state,
    pincode: order.pincode,
    paymentMethod: order.payment_method,
    paymentStatus: 'paid',
    subtotal: Number(order.subtotal),
    discountAmount: Number(order.discount_amount),
    shippingFee: Number(order.shipping_fee),
    codFee: Number(order.cod_fee),
    totalAmount: Number(order.total_amount),
    items: items.map((i) => ({
      productName: i.product_name,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unit_price),
      lineTotal: Number(i.line_total),
    })),
  });
}

publicRouter.post('/payments/razorpay/verify', async (req, res) => {
  const parsed = razorpayVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment verification payload.' });
    return;
  }

  const { orderCode, razorpayOrderId, razorpayPaymentId, razorpaySignature } = parsed.data;

  try {
    const order = await db.queryOne<OrderPaidRow>(
      'SELECT * FROM orders WHERE order_code = ?',
      [orderCode]
    );

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (order.razorpay_order_id !== razorpayOrderId) {
      res.status(400).json({ error: 'Razorpay order ID mismatch.' });
      return;
    }

    const isValid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature);
    if (!isValid) {
      await restoreOrderStockOnFailure(orderCode);
      res.status(400).json({ error: 'Payment signature verification failed.' });
      return;
    }

    const captureCheck = await verifyCapturedRazorpayPayment({
      razorpayPaymentId,
      razorpayOrderId,
      expectedAmountInr: Number(order.total_amount),
    });
    if (!captureCheck.ok) {
      await restoreOrderStockOnFailure(orderCode);
      res.status(400).json({
        error: captureCheck.reason || 'Payment could not be verified as captured with Razorpay.',
      });
      return;
    }

    await markOrderPaidAndSendEmails(order, razorpayPaymentId, razorpaySignature);

    res.json({ verified: true, orderCode: order.order_code });
  } catch (err) {
    console.error('Razorpay verify error:', err);
    res.status(500).json({ error: 'Failed to verify payment.' });
  }
});

publicRouter.post('/payments/razorpay/check-status', async (req, res) => {
  const orderCode = typeof req.body?.orderCode === 'string' ? req.body.orderCode.trim() : '';
  if (!orderCode) {
    res.status(400).json({ error: 'Order code is required.' });
    return;
  }

  try {
    const order = await db.queryOne<OrderPaidRow>(
      'SELECT * FROM orders WHERE order_code = ?',
      [orderCode]
    );
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (order.payment_status === 'paid') {
      res.json({ paid: true, orderCode: order.order_code });
      return;
    }

    const lookup = await findCapturedPaymentForOrder(
      order.razorpay_order_id,
      Number(order.total_amount)
    );
    if (lookup.paid && lookup.paymentId) {
      await markOrderPaidAndSendEmails(order, lookup.paymentId, null);
      res.json({ paid: true, orderCode: order.order_code });
      return;
    }

    await restoreOrderStockOnFailure(orderCode);
    res.json({
      paid: false,
      status: 'cancelled',
      latestStatus: lookup.latestStatus || 'not_completed',
    });
  } catch (err) {
    console.error('Razorpay check-status error:', err);
    res.status(500).json({ error: 'Failed to check payment status.' });
  }
});

publicRouter.post('/payments/razorpay/webhook', async (req, res) => {
  const signature = String(req.headers['x-razorpay-signature'] || '');
  const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody;

  if (!rawBody || !verifyRazorpayWebhookSignature(rawBody, signature)) {
    res.status(400).json({ error: 'Invalid webhook signature.' });
    return;
  }

  try {
    const event = JSON.parse(rawBody.toString('utf8')) as {
      event?: string;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string } };
        order?: { entity?: { id?: string; amount_paid?: number } };
      };
    };
    const paymentEntity = event.payload?.payment?.entity;

    if (
      (event.event === 'payment.captured' || event.event === 'order.paid') &&
      paymentEntity?.order_id &&
      paymentEntity?.id
    ) {
      const order = await db.queryOne<OrderPaidRow>(
        'SELECT * FROM orders WHERE razorpay_order_id = ?',
        [paymentEntity.order_id]
      );
      if (order) {
        const expectedPaise = Math.round(Number(order.total_amount) * 100);
        if (!paymentEntity.amount || Number(paymentEntity.amount) === expectedPaise) {
          await markOrderPaidAndSendEmails(order, paymentEntity.id, null);
        }
      }
    } else if (event.event === 'payment.failed' && paymentEntity?.order_id) {
      const order = await db.queryOne<{ order_code: string }>(
        'SELECT order_code FROM orders WHERE razorpay_order_id = ?',
        [paymentEntity.order_id]
      );
      if (order) {
        await restoreOrderStockOnFailure(order.order_code);
      }
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Webhook processing error:', err);
    res.status(500).json({ error: 'Webhook processing error.' });
  }
});

publicRouter.get('/orders/track', async (req, res) => {
  const orderId = typeof req.query.orderId === 'string' ? req.query.orderId.trim().toUpperCase() : '';
  const phone = typeof req.query.phone === 'string' ? normalizeIndianPhone(req.query.phone) : '';

  if (!orderId || !/^[6-9]\d{9}$/.test(phone)) {
    res.status(400).json({ error: 'Please provide both a valid Order ID and 10-digit mobile number.' });
    return;
  }

  try {
    const order = await db.queryOne<Record<string, unknown>>(
      `SELECT order_code, customer_name, city, state, pincode, payment_method, payment_status,
              order_status, subtotal, discount_amount, coupon_code, shipping_fee, cod_fee,
              total_amount, created_at, updated_at, id
       FROM orders WHERE order_code = ? AND phone = ?`,
      [orderId, phone]
    );

    if (!order) {
      res.status(404).json({ error: 'No order found matching that Order ID and phone number.' });
      return;
    }

    const items = await db.query<{
      product_name: string;
      product_slug: string;
      unit_price: number;
      quantity: number;
      line_total: number;
    }>(
      'SELECT product_name, product_slug, unit_price, quantity, line_total FROM order_items WHERE order_id = ?',
      [order.id]
    );

    res.json({
      order: {
        orderCode: order.order_code,
        customerName: order.customer_name,
        city: order.city,
        state: order.state,
        pincode: order.pincode,
        paymentMethod: order.payment_method,
        paymentStatus: order.payment_status,
        orderStatus: order.order_status,
        subtotal: Number(order.subtotal),
        discountAmount: Number(order.discount_amount),
        couponCode: order.coupon_code,
        shippingFee: Number(order.shipping_fee),
        codFee: Number(order.cod_fee),
        totalAmount: Number(order.total_amount),
        createdAt: order.created_at,
        updatedAt: order.updated_at,
        items,
      },
    });
  } catch (err) {
    console.error('GET /orders/track error:', err);
    res.status(500).json({ error: 'Failed to look up order.' });
  }
});
