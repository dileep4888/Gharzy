import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  dbDialect,
  fallbackToSqlite,
  getRawSqliteInstance,
  switchMysqlDatabase,
} from './client.ts';

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Home & Personal Care',
  short_description TEXT NOT NULL,
  long_description TEXT NOT NULL,
  features_json TEXT NOT NULL,
  price INTEGER NOT NULL,
  mrp INTEGER NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  rating REAL NOT NULL DEFAULT 4.8,
  tags_json TEXT NOT NULL,
  country_of_origin TEXT NOT NULL DEFAULT 'India',
  manufacturer TEXT NOT NULL DEFAULT 'Gharzy Curated Essentials Pvt. Ltd.',
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  layout_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS product_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  url TEXT NOT NULL,
  alt_text TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  last_address TEXT,
  last_pincode TEXT,
  last_city TEXT,
  last_state TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code TEXT NOT NULL UNIQUE,
  customer_id INTEGER,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  address_line TEXT NOT NULL,
  landmark TEXT DEFAULT '',
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pincode TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  order_status TEXT NOT NULL DEFAULT 'pending',
  subtotal INTEGER NOT NULL,
  discount_amount INTEGER NOT NULL DEFAULT 0,
  coupon_code TEXT,
  shipping_fee INTEGER NOT NULL DEFAULT 0,
  cod_fee INTEGER NOT NULL DEFAULT 0,
  total_amount INTEGER NOT NULL,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  razorpay_signature TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER,
  product_name TEXT NOT NULL,
  product_slug TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  line_total INTEGER NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  author_name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Bengaluru',
  rating INTEGER NOT NULL,
  comment TEXT NOT NULL,
  verified_purchase INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  discount_type TEXT NOT NULL DEFAULT 'flat',
  discount_value INTEGER NOT NULL,
  min_order_amount INTEGER NOT NULL DEFAULT 0,
  first_order_only INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stored_media (
  filename TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

async function executeMysqlStatements(): Promise<void> {
  const schemaPath = path.resolve(process.cwd(), 'server/db/schema.mysql.sql');
  const rawSql = fs.readFileSync(schemaPath, 'utf-8');
  const cleanedSql = rawSql.replace(/^--.*$/gm, '');
  const statements = cleanedSql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const statement of statements) {
    await db.execute(statement);
  }
}

async function ensureMysqlSchemaUpgrades(): Promise<void> {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS stored_media (
      filename VARCHAR(255) PRIMARY KEY,
      mime_type VARCHAR(64) NOT NULL,
      data LONGBLOB NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Allow deleting products even when historical order_items exist (product_id -> NULL)
  try {
    const colInfo = await db.queryOne<{ IS_NULLABLE?: string }>(
      `SELECT IS_NULLABLE
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'order_items'
         AND COLUMN_NAME = 'product_id'`
    );
    if (colInfo?.IS_NULLABLE === 'NO') {
      const fks = await db.query<{ CONSTRAINT_NAME?: string }>(
        `SELECT CONSTRAINT_NAME
         FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'order_items'
           AND COLUMN_NAME = 'product_id'
           AND REFERENCED_TABLE_NAME = 'products'`
      );
      for (const fk of fks) {
        if (fk.CONSTRAINT_NAME && /^[a-zA-Z0-9_]+$/.test(fk.CONSTRAINT_NAME)) {
          await db.execute(`ALTER TABLE order_items DROP FOREIGN KEY \`${fk.CONSTRAINT_NAME}\``);
        }
      }
      await db.execute('ALTER TABLE order_items MODIFY COLUMN product_id INT NULL');
      await db.execute(
        'ALTER TABLE order_items ADD CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL'
      );
    }
  } catch (upgradeErr) {
    console.warn('[Gharzy DB] Could not relax order_items.product_id FK:', upgradeErr);
  }

  // Add sort_order and layout_json on products for custom ordering & indentation/formatting
  try {
    const prodCols = await db.query<{ COLUMN_NAME: string }>(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'products'
         AND COLUMN_NAME IN ('sort_order', 'layout_json')`
    );
    const existingNames = new Set(prodCols.map((c) => c.COLUMN_NAME));
    if (!existingNames.has('sort_order')) {
      await db.execute('ALTER TABLE products ADD COLUMN sort_order INT NOT NULL DEFAULT 0');
    }
    if (!existingNames.has('layout_json')) {
      await db.execute('ALTER TABLE products ADD COLUMN layout_json TEXT NULL');
    }
  } catch (upgradeErr) {
    console.warn('[Gharzy DB] Could not add product layout/sort columns:', upgradeErr);
  }
}

function ensureSqliteSchemaUpgrades(): void {
  const sqlite = getRawSqliteInstance();
  if (!sqlite) return;
  const cols = sqlite.prepare('PRAGMA table_info(order_items)').all() as {
    name: string;
    notnull: number;
  }[];
  const productIdCol = cols.find((c) => c.name === 'product_id');
  if (productIdCol && productIdCol.notnull === 1) {
    sqlite.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN IMMEDIATE;
      CREATE TABLE order_items_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        product_id INTEGER,
        product_name TEXT NOT NULL,
        product_slug TEXT NOT NULL,
        unit_price INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        line_total INTEGER NOT NULL,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
      );
      INSERT INTO order_items_new (id, order_id, product_id, product_name, product_slug, unit_price, quantity, line_total)
      SELECT id, order_id, product_id, product_name, product_slug, unit_price, quantity, line_total FROM order_items;
      DROP TABLE order_items;
      ALTER TABLE order_items_new RENAME TO order_items;
      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }

  const prodCols = sqlite.prepare('PRAGMA table_info(products)').all() as { name: string }[];
  const prodColNames = new Set(prodCols.map((c) => c.name));
  if (!prodColNames.has('sort_order')) {
    sqlite.exec('ALTER TABLE products ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0');
  }
  if (!prodColNames.has('layout_json')) {
    sqlite.exec('ALTER TABLE products ADD COLUMN layout_json TEXT');
  }
}

export async function runMigrations(): Promise<void> {
  if (dbDialect === 'sqlite') {
    const sqlite = getRawSqliteInstance();
    if (sqlite) {
      sqlite.exec(SQLITE_SCHEMA);
      ensureSqliteSchemaUpgrades();
    }
    return;
  }

  try {
    // Check if schema is already provisioned
    const existing = await db.query<Record<string, unknown>>("SHOW TABLES LIKE 'products'");
    if (existing.length > 0) {
      await ensureMysqlSchemaUpgrades();
      return;
    }

    await executeMysqlStatements();
    await ensureMysqlSchemaUpgrades();
  } catch (err) {
    // Try discovering a writable database (e.g. 'test' or user-created schema in TiDB Cloud)
    try {
      const databases = await db.query<{ Database: string }>('SHOW DATABASES');
      const systemDbs = new Set([
        'information_schema',
        'mysql',
        'performance_schema',
        'sys',
        'METRICS_SCHEMA',
        'INSPECTION_SCHEMA',
      ]);
      const candidates = databases
        .map((r) => r.Database)
        .filter((name) => name && !systemDbs.has(name));

      for (const candidate of candidates) {
        try {
          await switchMysqlDatabase(candidate);
          const existing = await db.query<Record<string, unknown>>("SHOW TABLES LIKE 'products'");
          if (existing.length > 0) {
            await ensureMysqlSchemaUpgrades();
            return;
          }
          await executeMysqlStatements();
          await ensureMysqlSchemaUpgrades();
          return;
        } catch {
          // Try next candidate
        }
      }
    } catch {
      // Ignore SHOW DATABASES error
    }

    const msg = err instanceof Error ? err.message : String(err);
    fallbackToSqlite(`MySQL error: ${msg}`);
    const sqlite = getRawSqliteInstance();
    if (sqlite) {
      sqlite.exec(SQLITE_SCHEMA);
      ensureSqliteSchemaUpgrades();
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve('server/db/migrate.ts');
if (isMain) {
  runMigrations()
    .then(() => {
      console.log(`[Gharzy DB] Migrations applied successfully (${dbDialect}).`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Gharzy DB] Migration failed:', err);
      process.exit(1);
    });
}
