import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { config } from '../config.ts';
import { db, dbDialect, withTransaction } from '../db/client.ts';
import { requireAdmin, signAdminToken } from '../middleware/auth.ts';
import {
  adminAuthSchema,
  adminCouponCreateSchema,
  adminImportFetchSchema,
  adminOrderStatusSchema,
  adminProductCreateSchema,
  adminProductReorderSchema,
  adminProductUpdateSchema,
  adminSettingsUpdateSchema,
  sanitizeFeatureText,
  sanitizeRichText,
  sanitizeText,
} from '../middleware/validate.ts';
import {
  detectPlatformFromHtml,
  fetchAndParseMarketplaceProduct,
  mirrorImageToLocalUpload,
  mirrorProductDraftImages,
  parseMarketplaceHtml,
  slugifyProductName,
  validateMarketplacePageUrl,
} from '../services/marketplaceImporter.ts';
import { deleteUnusedProductMedia, saveProductImageBuffer } from '../services/mediaStorage.ts';
import { getAllProducts, getStoreSettings } from '../services/store.ts';

export const adminRouter = Router();

function isEnvAdminConfigured(): boolean {
  return Boolean(config.adminEmail && config.adminPassword);
}

adminRouter.get('/auth/status', async (_req, res) => {
  try {
    if (isEnvAdminConfigured()) {
      res.json({ needsSetup: false, envManaged: true });
      return;
    }
    const row = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM admin_users');
    const count = Number(row?.cnt || 0);
    res.json({ needsSetup: count === 0, envManaged: false });
  } catch (err) {
    console.error('admin auth status error:', err);
    res.status(500).json({ error: 'Unable to check admin status.' });
  }
});

adminRouter.post('/auth/setup', async (req, res) => {
  if (isEnvAdminConfigured()) {
    res.status(403).json({ error: 'Admin account is configured via environment variables.' });
    return;
  }

  const parsed = adminAuthSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin credentials.' });
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);

    const created = await withTransaction(async (tx) => {
      const countRow = await tx.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM admin_users');
      if (Number(countRow?.cnt || 0) > 0) {
        return false;
      }
      await tx.execute('INSERT INTO admin_users (email, password_hash, role) VALUES (?, ?, ?)', [
        email,
        passwordHash,
        'admin',
      ]);
      return true;
    });

    if (!created) {
      res.status(409).json({ error: 'Admin account has already been claimed. Please sign in.' });
      return;
    }

    const token = signAdminToken({ sub: email, email, role: 'admin' });
    res.status(201).json({ token, email });
  } catch (err) {
    console.error('admin setup error:', err);
    res.status(500).json({ error: 'Failed to initialize admin account.' });
  }
});

adminRouter.post('/auth/login', async (req, res) => {
  const parsed = adminAuthSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const password = parsed.data.password;

  try {
    if (isEnvAdminConfigured()) {
      const emailMatches = email === config.adminEmail.toLowerCase();
      const passBuf = Buffer.from(password, 'utf8');
      const envBuf = Buffer.from(config.adminPassword, 'utf8');
      const passMatches =
        passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf);

      if (!emailMatches || !passMatches) {
        res.status(401).json({ error: 'Invalid admin email or password.' });
        return;
      }

      const token = signAdminToken({ sub: email, email, role: 'admin' });
      res.json({ token, email });
      return;
    }

    const user = await db.queryOne<{ id: number; email: string; password_hash: string; role: string }>(
      'SELECT id, email, password_hash, role FROM admin_users WHERE email = ?',
      [email]
    );
    if (!user) {
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }

    const token = signAdminToken({ sub: String(user.id), email: user.email, role: user.role });
    res.json({ token, email: user.email });
  } catch (err) {
    console.error('admin login error:', err);
    res.status(500).json({ error: 'Authentication failed.' });
  }
});

// Protected routes below
adminRouter.use(requireAdmin);

adminRouter.get('/dashboard', async (_req, res) => {
  try {
    const todayFilter =
      dbDialect === 'mysql' ? 'DATE(created_at) = CURDATE()' : "date(created_at) = date('now')";

    const todayRow = await db.queryOne<{ cnt: number; rev: number }>(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(CASE WHEN order_status NOT IN ('cancelled','returned') THEN total_amount ELSE 0 END), 0) as rev
       FROM orders WHERE ${todayFilter}`
    );

    const pendingRow = await db.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM orders WHERE order_status IN ('pending', 'paid', 'confirmed')`
    );

    const totalRow = await db.queryOne<{ cnt: number; rev: number }>(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(CASE WHEN order_status NOT IN ('cancelled','returned') THEN total_amount ELSE 0 END), 0) as rev FROM orders`
    );

    const lowStockRow = await db.queryOne<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM products WHERE stock <= 10'
    );

    const recentOrders = await db.query<Record<string, unknown>>(
      'SELECT order_code, customer_name, phone, city, payment_method, payment_status, order_status, total_amount, created_at FROM orders ORDER BY id DESC LIMIT 8'
    );

    res.json({
      todayOrders: Number(todayRow?.cnt || 0),
      todayRevenue: Number(todayRow?.rev || 0),
      pendingOrders: Number(pendingRow?.cnt || 0),
      totalOrders: Number(totalRow?.cnt || 0),
      totalRevenue: Number(totalRow?.rev || 0),
      lowStockProducts: Number(lowStockRow?.cnt || 0),
      recentOrders,
    });
  } catch (err) {
    console.error('admin dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

adminRouter.get('/orders', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  try {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (status && status !== 'all') {
      clauses.push('order_status = ?');
      params.push(status);
    }

    if (search) {
      clauses.push('(order_code LIKE ? OR customer_name LIKE ? OR phone LIKE ?)');
      const term = `%${search}%`;
      params.push(term, term, term);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const orders = await db.query<Record<string, unknown>>(
      `SELECT * FROM orders ${where} ORDER BY id DESC LIMIT 200`,
      params
    );

    const orderIds = orders.map((o) => Number(o.id));
    const itemsByOrder = new Map<number, Record<string, unknown>[]>();
    if (orderIds.length > 0) {
      const placeholders = orderIds.map(() => '?').join(',');
      const items = await db.query<Record<string, unknown>>(
        `SELECT * FROM order_items WHERE order_id IN (${placeholders})`,
        orderIds
      );
      for (const item of items) {
        const oid = Number(item.order_id);
        const list = itemsByOrder.get(oid) ?? [];
        list.push(item);
        itemsByOrder.set(oid, list);
      }
    }

    res.json({
      orders: orders.map((o) => ({
        ...o,
        items: itemsByOrder.get(Number(o.id)) ?? [],
      })),
    });
  } catch (err) {
    console.error('admin list orders error:', err);
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

adminRouter.patch('/orders/:orderCode/status', async (req, res) => {
  const parsed = adminOrderStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }

  try {
    const result = await db.execute(
      `UPDATE orders SET order_status = ?, updated_at = CURRENT_TIMESTAMP WHERE order_code = ?`,
      [parsed.data.orderStatus, req.params.orderCode]
    );
    if (result.affectedRows === 0) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ ok: true, orderStatus: parsed.data.orderStatus });
  } catch (err) {
    console.error('update order status error:', err);
    res.status(500).json({ error: 'Failed to update order status.' });
  }
});

function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const escaped = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${escaped.replace(/"/g, '""')}"`;
}

adminRouter.get('/orders-export', async (_req, res) => {
  try {
    const orders = await db.query<Record<string, unknown>>(
      'SELECT * FROM orders ORDER BY id DESC'
    );
    const items = await db.query<{
      order_id: number;
      product_name: string;
      quantity: number;
    }>('SELECT order_id, product_name, quantity FROM order_items');

    const itemSummaryMap = new Map<number, string[]>();
    for (const item of items) {
      const list = itemSummaryMap.get(Number(item.order_id)) ?? [];
      list.push(`${item.product_name} x${item.quantity}`);
      itemSummaryMap.set(Number(item.order_id), list);
    }

    const headers = [
      'Order Code',
      'Date',
      'Customer Name',
      'Phone',
      'Email',
      'Address',
      'City',
      'State',
      'Pincode',
      'Items',
      'Payment Method',
      'Payment Status',
      'Order Status',
      'Subtotal',
      'Discount',
      'Shipping Fee',
      'COD Fee',
      'Total INR',
    ];

    const lines = [headers.map(sanitizeCsvCell).join(',')];
    for (const o of orders) {
      const row = [
        o.order_code,
        o.created_at,
        o.customer_name,
        o.phone,
        o.email,
        `${o.address_line}${o.landmark ? ' (' + o.landmark + ')' : ''}`,
        o.city,
        o.state,
        o.pincode,
        (itemSummaryMap.get(Number(o.id)) ?? []).join(' | '),
        o.payment_method,
        o.payment_status,
        o.order_status,
        o.subtotal,
        o.discount_amount,
        o.shipping_fee,
        o.cod_fee,
        o.total_amount,
      ];
      lines.push(row.map(sanitizeCsvCell).join(','));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="gharzy-orders.csv"');
    res.send(lines.join('\n'));
  } catch (err) {
    console.error('orders export error:', err);
    res.status(500).json({ error: 'Failed to export orders.' });
  }
});

adminRouter.get('/products', async (_req, res) => {
  try {
    const products = await getAllProducts(true);
    res.json({ products });
  } catch (err) {
    console.error('admin get products error:', err);
    res.status(500).json({ error: 'Failed to load products.' });
  }
});

adminRouter.get('/products/import/status', (_req, res) => {
  res.json({
    scrapingDogConfigured: Boolean(config.scrapingDogApiKey),
  });
});

adminRouter.post('/products/import/fetch', async (req, res) => {
  const parsed = adminImportFetchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid import request.' });
    return;
  }

  const rawUrl = parsed.data.url.trim();
  const rawHtml = parsed.data.html.trim();

  if (!rawUrl && !rawHtml) {
    res.status(400).json({ error: 'Provide an Amazon, Flipkart, or Meesho product link or paste page HTML.' });
    return;
  }

  try {
    if (rawHtml.length > 0) {
      let platform = parsed.data.platform || null;
      let cleanUrl = rawUrl;
      if (rawUrl) {
        try {
          const validated = validateMarketplacePageUrl(rawUrl);
          platform = validated.platform;
          cleanUrl = validated.url.toString();
        } catch {
          cleanUrl = '';
        }
      }
      if (!platform) {
        platform = detectPlatformFromHtml(rawHtml) || 'amazon';
      }
      const result = parseMarketplaceHtml(rawHtml, cleanUrl, platform, 200);
      if (result.product.images.length > 0) {
        const mirrored = await mirrorProductDraftImages(result.product.images);
        if (mirrored.length === 0 && !result.blocked) {
          result.message = `${result.message} (External photos could not be downloaded automatically; please upload product photos directly.)`;
        }
        result.product.images = mirrored;
      }
      res.json({ ok: true, ...result });
      return;
    }

    validateMarketplacePageUrl(rawUrl);
    const result = await fetchAndParseMarketplaceProduct(rawUrl);
    if (result.product.images.length > 0) {
      const mirrored = await mirrorProductDraftImages(result.product.images);
      if (mirrored.length === 0 && !result.blocked) {
        result.message = `${result.message} (External photos could not be downloaded automatically; please upload product photos directly.)`;
      }
      result.product.images = mirrored;
    }
    res.json({ ok: true, ...result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unable to process product URL.';
    res.status(400).json({ error: msg });
  }
});

adminRouter.post('/products', async (req, res) => {
  const parsed = adminProductCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product details.' });
    return;
  }

  const data = parsed.data;
  if (data.price > data.mrp) {
    res.status(400).json({ error: 'Selling price cannot exceed printed MRP.' });
    return;
  }

  for (const img of data.images) {
    const u = img.url.trim();
    if (!u.startsWith('/') && !u.startsWith('https://') && !u.startsWith('http://')) {
      res.status(400).json({ error: 'Image URLs must start with / or https://' });
      return;
    }
  }

  try {
    const resolvedImages: { url: string; alt_text: string }[] = [];
    for (let i = 0; i < data.images.length; i++) {
      const img = data.images[i];
      const finalUrl = await mirrorImageToLocalUpload(img.url);
      resolvedImages.push({
        url: finalUrl.slice(0, 500),
        alt_text: sanitizeText(img.alt_text, 240) || sanitizeText(data.name, 200),
      });
    }

    const baseSlug = data.slug ? data.slug.slice(0, 95) : slugifyProductName(data.name);

    const createdId = await withTransaction(async (tx) => {
      let candidateSlug = baseSlug;
      for (let attempt = 1; attempt <= 25; attempt++) {
        const existingSlug = await tx.queryOne<{ id: number }>(
          'SELECT id FROM products WHERE slug = ?',
          [candidateSlug]
        );
        if (!existingSlug) break;
        candidateSlug = `${baseSlug.slice(0, 88)}-${attempt + 1}`;
      }

      const cleanFeatures = data.features.map((f) => sanitizeFeatureText(f, 240)).filter(Boolean);
      const cleanTags = data.tags.map((t) => sanitizeText(t, 60)).filter(Boolean);
      const maxSortRow = await tx.queryOne<{ max_sort: number }>(
        'SELECT COALESCE(MAX(sort_order), 0) as max_sort FROM products'
      );
      const nextSortOrder =
        typeof data.sort_order === 'number' ? data.sort_order : Number(maxSortRow?.max_sort || 0) + 1;
      const layoutJson = data.display_options ? JSON.stringify(data.display_options) : null;

      const insertRes = await tx.execute(
        `INSERT INTO products (
          slug, name, category, short_description, long_description, features_json,
          price, mrp, stock, rating, tags_json, country_of_origin, manufacturer, is_active,
          sort_order, layout_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          candidateSlug,
          sanitizeText(data.name, 180),
          sanitizeText(data.category, 80),
          sanitizeText(data.short_description, 300),
          sanitizeRichText(data.long_description, 2500),
          JSON.stringify(cleanFeatures),
          data.price,
          data.mrp,
          data.stock,
          Math.round(data.rating * 10) / 10,
          JSON.stringify(cleanTags),
          sanitizeText(data.country_of_origin, 120),
          sanitizeText(data.manufacturer, 200),
          data.is_active ? 1 : 0,
          nextSortOrder,
          layoutJson,
        ]
      );

      const productId = insertRes.insertId;
      for (let i = 0; i < resolvedImages.length; i++) {
        await tx.execute(
          'INSERT INTO product_images (product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?)',
          [productId, resolvedImages[i].url, resolvedImages[i].alt_text, i]
        );
      }
      return productId;
    });

    const all = await getAllProducts(true);
    const createdProduct = all.find((p) => p.id === createdId) || null;
    res.status(201).json({ ok: true, product: createdProduct });
  } catch (err: unknown) {
    console.error('create product error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to create product.';
    res.status(400).json({ error: msg });
  }
});

adminRouter.patch('/products/reorder', async (req, res) => {
  const parsed = adminProductReorderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product order list.' });
    return;
  }

  try {
    await withTransaction(async (tx) => {
      for (let i = 0; i < parsed.data.orderedIds.length; i++) {
        await tx.execute(
          'UPDATE products SET sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          [i + 1, parsed.data.orderedIds[i]]
        );
      }
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('reorder products error:', err);
    res.status(500).json({ error: 'Failed to update product order.' });
  }
});

adminRouter.patch('/products/:id', async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }

  const parsed = adminProductUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product update.' });
    return;
  }

  const data = parsed.data;
  if (data.price > data.mrp) {
    res.status(400).json({ error: 'Selling price cannot exceed printed MRP.' });
    return;
  }

  try {
    let mirroredEditImages: { url: string; alt_text: string }[] | undefined;
    if (data.images !== undefined) {
      mirroredEditImages = [];
      for (const img of data.images) {
        const rawUrl = img.url.trim();
        if (
          !rawUrl.startsWith('/') &&
          !rawUrl.startsWith('https://') &&
          !rawUrl.startsWith('http://')
        ) {
          res.status(400).json({ error: 'Image URLs must start with / or https://' });
          return;
        }
        const finalUrl =
          rawUrl.startsWith('https://') || rawUrl.startsWith('http://')
            ? await mirrorImageToLocalUpload(rawUrl)
            : rawUrl;
        mirroredEditImages.push({
          url: finalUrl.slice(0, 500),
          alt_text: sanitizeText(img.alt_text, 240),
        });
      }
    }

    const removedUrls = await withTransaction(async (tx) => {
      const existing = await tx.queryOne<{ id: number }>(
        'SELECT id FROM products WHERE id = ?',
        [productId]
      );
      if (!existing) {
        throw new Error('Product not found.');
      }

      const prevImages =
        mirroredEditImages !== undefined
          ? await tx.query<{ url: string }>(
              'SELECT url FROM product_images WHERE product_id = ?',
              [productId]
            )
          : [];

      const featuresJson =
        data.features && data.features.length > 0
          ? JSON.stringify(data.features.map((f) => sanitizeFeatureText(f, 240)).filter(Boolean))
          : null;
      const tagsJson =
        data.tags !== undefined
          ? JSON.stringify(data.tags.map((t) => sanitizeText(t, 60)).filter(Boolean))
          : null;
      const layoutJson =
        data.display_options !== undefined ? JSON.stringify(data.display_options) : null;

      await tx.execute(
        `UPDATE products
         SET price = ?,
             mrp = ?,
             stock = ?,
             is_active = ?,
             country_of_origin = ?,
             manufacturer = ?,
             name = COALESCE(?, name),
             category = COALESCE(?, category),
             short_description = COALESCE(?, short_description),
             long_description = COALESCE(?, long_description),
             features_json = COALESCE(?, features_json),
             tags_json = COALESCE(?, tags_json),
             sort_order = COALESCE(?, sort_order),
             layout_json = COALESCE(?, layout_json),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          data.price,
          data.mrp,
          data.stock,
          data.is_active ? 1 : 0,
          sanitizeText(data.country_of_origin, 120),
          sanitizeText(data.manufacturer, 200),
          data.name ? sanitizeText(data.name, 180) : null,
          data.category ? sanitizeText(data.category, 80) : null,
          data.short_description ? sanitizeText(data.short_description, 300) : null,
          data.long_description ? sanitizeRichText(data.long_description, 2500) : null,
          featuresJson,
          tagsJson,
          typeof data.sort_order === 'number' ? data.sort_order : null,
          layoutJson,
          productId,
        ]
      );

      if (mirroredEditImages !== undefined) {
        await tx.execute('DELETE FROM product_images WHERE product_id = ?', [productId]);
        for (let i = 0; i < mirroredEditImages.length; i++) {
          await tx.execute(
            'INSERT INTO product_images (product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?)',
            [productId, mirroredEditImages[i].url, mirroredEditImages[i].alt_text, i]
          );
        }
        const nextSet = new Set(mirroredEditImages.map((img) => img.url));
        return prevImages.map((img) => img.url).filter((u) => !nextSet.has(u));
      }
      return [];
    });

    if (removedUrls.length > 0) {
      await deleteUnusedProductMedia(removedUrls);
    }

    res.json({ ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update product.';
    res.status(400).json({ error: msg });
  }
});

adminRouter.delete('/products/:id', async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }

  try {
    const deletedUrls = await withTransaction(async (tx) => {
      const existing = await tx.queryOne<{ id: number }>(
        'SELECT id FROM products WHERE id = ?',
        [productId]
      );
      if (!existing) {
        return null;
      }

      const imgs = await tx.query<{ url: string }>(
        'SELECT url FROM product_images WHERE product_id = ?',
        [productId]
      );

      // Preserve historical order_items snapshots (product_name, unit_price, quantity)
      // while detaching the foreign key so the catalog item can be deleted cleanly.
      await tx.execute('UPDATE order_items SET product_id = NULL WHERE product_id = ?', [
        productId,
      ]);
      await tx.execute('DELETE FROM products WHERE id = ?', [productId]);

      return imgs.map((i) => i.url);
    });

    if (deletedUrls === null) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    await deleteUnusedProductMedia(deletedUrls);
    res.json({ ok: true });
  } catch (err) {
    console.error('delete product error:', err);
    res.status(500).json({ error: 'Failed to delete product.' });
  }
});

adminRouter.post('/upload', async (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Only JPEG, PNG, or WebP images are supported.' });
    return;
  }

  const ext = (match[1] === 'jpg' ? 'jpeg' : match[1]) as 'jpeg' | 'png' | 'webp';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 2 * 1024 * 1024) {
    res.status(400).json({ error: 'Image must be smaller than 2 MB.' });
    return;
  }

  // Verify magic bytes
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if ((ext === 'jpeg' && !isJpeg) || (ext === 'png' && !isPng) || (ext === 'webp' && !isWebp)) {
    res.status(400).json({ error: 'Uploaded file header does not match image format.' });
    return;
  }

  try {
    const url = await saveProductImageBuffer(buffer, ext, 'upload');
    res.status(201).json({ url });
  } catch (err) {
    console.error('upload save error:', err);
    res.status(500).json({ error: 'Failed to save uploaded image.' });
  }
});

adminRouter.get('/coupons', async (_req, res) => {
  try {
    const coupons = await db.query<Record<string, unknown>>(
      'SELECT * FROM coupons ORDER BY id DESC'
    );
    res.json({ coupons });
  } catch (err) {
    console.error('admin coupons list error:', err);
    res.status(500).json({ error: 'Failed to load coupons.' });
  }
});

adminRouter.post('/coupons', async (req, res) => {
  const parsed = adminCouponCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid coupon data.' });
    return;
  }

  const c = parsed.data;
  try {
    await db.execute(
      `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, first_order_only, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [
        c.code,
        sanitizeText(c.description, 240),
        c.discount_type,
        c.discount_value,
        c.min_order_amount,
        c.first_order_only ? 1 : 0,
      ]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('create coupon error:', err);
    res.status(400).json({ error: 'Coupon code already exists or could not be created.' });
  }
});

adminRouter.patch('/coupons/:id', async (req, res) => {
  const id = Number(req.params.id);
  const isActive = Boolean(req.body?.is_active);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid coupon ID.' });
    return;
  }

  try {
    await db.execute('UPDATE coupons SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('toggle coupon error:', err);
    res.status(500).json({ error: 'Failed to update coupon.' });
  }
});

adminRouter.get('/settings', async (_req, res) => {
  try {
    const settings = await getStoreSettings();
    res.json({ settings });
  } catch (err) {
    console.error('admin get settings error:', err);
    res.status(500).json({ error: 'Failed to load settings.' });
  }
});

adminRouter.put('/settings', async (req, res) => {
  const parsed = adminSettingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid shipping or COD fee values.' });
    return;
  }

  const entries: [string, string][] = [
    ['free_shipping_threshold', String(parsed.data.free_shipping_threshold)],
    ['shipping_fee', String(parsed.data.shipping_fee)],
    ['cod_fee', String(parsed.data.cod_fee)],
  ];

  try {
    for (const [key, val] of entries) {
      const existing = await db.queryOne<{ setting_key: string }>(
        'SELECT setting_key FROM settings WHERE setting_key = ?',
        [key]
      );
      if (existing) {
        await db.execute(
          'UPDATE settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP WHERE setting_key = ?',
          [val, key]
        );
      } else {
        await db.execute('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)', [
          key,
          val,
        ]);
      }
    }
    res.json({ ok: true, settings: parsed.data });
  } catch (err) {
    console.error('admin update settings error:', err);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
});
