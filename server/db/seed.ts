import path from 'node:path';
import {
  isMarketplaceExternalImageUrl,
  mirrorImageToLocalUpload,
} from '../services/marketplaceImporter.ts';
import { db, dbDialect } from './client.ts';
import { runMigrations } from './migrate.ts';

interface SeedProduct {
  slug: string;
  name: string;
  category: string;
  short_description: string;
  long_description: string;
  features: string[];
  price: number;
  mrp: number;
  stock: number;
  rating: number;
  tags: string[];
  country_of_origin: string;
  manufacturer: string;
  images: { url: string; alt_text: string }[];
  reviews: { author_name: string; city: string; rating: number; comment: string }[];
}

const SEED_PRODUCTS: SeedProduct[] = [
  {
    slug: 'magic-face-wash',
    name: 'Magic Face Wash',
    category: 'Personal Care',
    short_description:
      'Gentle daily gel cleanser with botanical extracts that helps lift surface dirt, excess oil, and daily dullness.',
    long_description:
      'Formulated for humid Indian weather and daily city commutes, Gharzy Magic Face Wash cleanses without stripping your skin barrier. Its mild, soap-free gel lather helps remove sweat, dust, and excess sebum for fresher-looking, balanced skin after every wash. Suitable for daily morning and evening use across normal, combination, and oily skin types.',
    features: [
      'Mild, soap-free daily gel formula suitable for everyday morning and night use',
      'Helps wash away dust, sweat, and excess oil for fresher-looking skin',
      'Enriched with soothing aloe, niacinamide, and gentle citrus botanical extracts',
      'Rinses clean without tightness or soapy residue',
      'Travel-friendly 100ml flip-top tube sealed for hygiene',
    ],
    price: 199,
    mrp: 299,
    stock: 48,
    rating: 4.8,
    tags: ['daily cleanser', 'skincare', 'personal care', 'under 299'],
    country_of_origin: 'India',
    manufacturer: 'VedaBotanics Personal Care Pvt. Ltd., Pune, Maharashtra',
    images: [
      {
        url: '/src/assets/images/product_magic_face_wash_1796612509292.jpg',
        alt_text: 'Magic Face Wash 100ml frosted teal tube on travertine stone',
      },
      {
        url: '/api/assets/card/magic-face-wash/texture.svg',
        alt_text: 'Magic Face Wash gentle gel texture and key ingredients card',
      },
      {
        url: '/api/assets/card/magic-face-wash/specs.svg',
        alt_text: 'Magic Face Wash specifications, usage routine, and net volume details',
      },
    ],
    reviews: [
      {
        author_name: 'Ritika Sharma',
        city: 'Jaipur',
        rating: 5,
        comment:
          'Leaves my skin feeling clean and soft after coming back from college in the heat. Does not dry out my cheeks at all.',
      },
      {
        author_name: 'Arjun Menon',
        city: 'Kochi',
        rating: 5,
        comment:
          'Very mild scent and lathers nicely with just a pea-sized drop. Good value at ₹199.',
      },
    ],
  },
  {
    slug: 'electric-lint-remover',
    name: 'Electric Lint Remover',
    category: 'Home Care',
    short_description:
      'Cordless USB-C fabric shaver with stainless steel 6-leaf blades that restores sweaters, shawls, and upholstery.',
    long_description:
      'Keep winter woollens, cotton kurtas, sofa cushions, and bedsheets looking crisp in minutes. The Gharzy Electric Lint Remover features a protective honeycomb steel mesh that safely trims bobbles and fuzz without snagging delicate knits. Built with a rechargeable lithium battery and a snap-off transparent lint bin for effortless emptying.',
    features: [
      'Precision 6-blade stainless steel rotary head with safety mesh guard',
      'USB-C rechargeable battery gives up to 60 minutes of cordless trimming',
      'Safe on woollen sweaters, pashmina blends, cotton tees, and sofa fabric',
      'Large detachable translucent fuzz collector with cleaning brush included',
      'Auto-stop safety switch engages if the blade cover is loosened',
    ],
    price: 449,
    mrp: 599,
    stock: 34,
    rating: 4.9,
    tags: ['fabric care', 'home gadget', 'rechargeable', 'bestseller'],
    country_of_origin: 'China (Imported & QC Tested in India)',
    manufacturer: 'Gharzy Home Appliances, Okhla Phase II, New Delhi',
    images: [
      {
        url: '/src/assets/images/product_lint_remover_1796612507851.jpg',
        alt_text: 'Gharzy Electric Lint Remover in deep teal next to a woollen sweater',
      },
      {
        url: '/api/assets/card/electric-lint-remover/specs.svg',
        alt_text: 'Electric Lint Remover 6-leaf blade guard and battery specifications',
      },
      {
        url: '/api/assets/card/electric-lint-remover/inbox.svg',
        alt_text: 'Electric Lint Remover box contents including USB-C cable and brush',
      },
    ],
    reviews: [
      {
        author_name: 'Meera Nair',
        city: 'Bengaluru',
        rating: 5,
        comment:
          'Saved three of my favourite winter pullovers in ten minutes. Surprisingly quiet and easy to empty.',
      },
      {
        author_name: 'Saurabh Kulkarni',
        city: 'Pune',
        rating: 5,
        comment:
          'Used it on our living room fabric cushions and old hoodies. Looks neat and charges with my phone cable.',
      },
    ],
  },
  {
    slug: 'automatic-liquid-soap-dispenser',
    name: 'Automatic Liquid Soap Dispenser',
    category: 'Bathroom & Kitchen',
    short_description:
      'Wall-mounted touchless infrared soap dispenser with drill-free adhesive mount and adjustable foam-free liquid flow.',
    long_description:
      'Upgrade your bathroom washbasin or kitchen sink with zero-contact handwashing. Our Automatic Liquid Soap Dispenser senses your palm in 0.25 seconds and dispenses a measured drop of handwash or dish liquid—no messy pump bottles or wet counter rings. Mounts securely on tiles, glass, or granite with the included heavy-duty waterproof adhesive bracket.',
    features: [
      '0.25-second infrared motion sensor for hygienic, hands-free dispensing',
      'Drill-free waterproof wall bracket included—mounts cleanly on bathroom tiles',
      '300ml translucent refill tank with wide top opening for easy pouring',
      '3-level output selector to control soap quantity per use',
      'IPX4 splash-resistant body powered via rechargeable USB-C battery',
    ],
    price: 279,
    mrp: 449,
    stock: 41,
    rating: 4.7,
    tags: ['bathroom', 'touchless', 'kitchen sink', 'home organization'],
    country_of_origin: 'China (Imported & QC Tested in India)',
    manufacturer: 'Gharzy Home Appliances, Okhla Phase II, New Delhi',
    images: [
      {
        url: '/src/assets/images/product_soap_dispenser_1796612509611.jpg',
        alt_text: 'Wall-mounted Automatic Liquid Soap Dispenser on ceramic bathroom tile',
      },
      {
        url: '/api/assets/card/automatic-liquid-soap-dispenser/specs.svg',
        alt_text: 'Automatic Soap Dispenser dimensions and sensor distance diagram',
      },
      {
        url: '/api/assets/card/automatic-liquid-soap-dispenser/inbox.svg',
        alt_text: 'Automatic Soap Dispenser wall sticker mount and charging cable contents',
      },
    ],
    reviews: [
      {
        author_name: 'Neha Agarwal',
        city: 'Gurugram',
        rating: 5,
        comment:
          'Stick-on mount held firmly on our bathroom tiles without drilling. Kids actually wash hands properly now.',
      },
      {
        author_name: 'Karthik Rao',
        city: 'Hyderabad',
        rating: 4,
        comment:
          'Clean minimalist look and responsive sensor. Works well with regular Dettol and Savlon liquid refills.',
      },
    ],
  },
  {
    slug: 'rechargeable-nose-ear-trimmer',
    name: 'Rechargeable Nose and Ear Hair Trimmer',
    category: 'Personal Care',
    short_description:
      'Whisper-quiet stainless steel rotary trimmer with washable head and USB-C charging for effortless weekly grooming.',
    long_description:
      'Designed for clean, tug-free trimming without disposable AA batteries. The Gharzy Rechargeable Nose and Ear Hair Trimmer uses a 360-degree dual-edge rotary blade encased in a rounded hypoallergenic steel shield so it trims comfortably without nicking sensitive skin. Detach the cutter tip and rinse under tap water after use.',
    features: [
      '360-degree dual-edge rotary stainless steel blade prevents pulling or nicks',
      'USB-C rechargeable—up to 90 minutes of runtime from a single charge',
      'Detachable, tap-washable trimmer head with protective dust cap',
      'Low-vibration 6500 RPM motor keeps operation quiet and steady',
      'Slim pocket-sized brushed alloy body ideal for travel kits',
    ],
    price: 249,
    mrp: 399,
    stock: 52,
    rating: 4.8,
    tags: ['grooming', 'personal care', 'usb-c', 'travel'],
    country_of_origin: 'China (Imported & QC Tested in India)',
    manufacturer: 'Gharzy Grooming Labs, Bhiwandi, Maharashtra',
    images: [
      {
        url: '/src/assets/images/product_nose_trimmer_1796612509274.jpg',
        alt_text: 'Rechargeable stainless steel Nose and Ear Hair Trimmer on dark slate',
      },
      {
        url: '/api/assets/card/rechargeable-nose-ear-trimmer/specs.svg',
        alt_text: 'Nose and Ear Trimmer dual-edge rotary blade and USB-C spec overview',
      },
      {
        url: '/api/assets/card/rechargeable-nose-ear-trimmer/inbox.svg',
        alt_text: 'Nose and Ear Trimmer box contents with cap, brush, and cable',
      },
    ],
    reviews: [
      {
        author_name: 'Vikramjit Singh',
        city: 'Chandigarh',
        rating: 5,
        comment:
          'No more hunting for AA cells. Solid metal feel in hand and does not pull hair at all.',
      },
      {
        author_name: 'Pradeep Iyer',
        city: 'Chennai',
        rating: 5,
        comment:
          'Super easy to rinse under water and compact enough for my office travel pouch.',
      },
    ],
  },
  {
    slug: 'silicone-scalp-massager-brush',
    name: 'Silicone Scalp Massager Shampoo Brush',
    category: 'Personal Care',
    short_description:
      'Soft food-grade silicone shampoo brush that lathers evenly, gently exfoliates the scalp, and saves your nails.',
    long_description:
      'Turn every hair wash into a relaxing two-minute scalp massage. Crafted from flexible, seamless medical-grade silicone, the tapered conical bristles glide through wet or oiled hair without tangling strands. Its ergonomic loop handle fits comfortably between wet soapy fingers while helping distribute shampoo and hair oil evenly across the scalp.',
    features: [
      'Soft, flexible 100% food-grade silicone bristles gentle on sensitive scalps',
      'One-piece mould prevents water trapping and keeps the brush hygienic',
      'Ergonomic non-slip finger grip stays steady in wet, soapy hands',
      'Helps build richer shampoo lather while protecting manicures and nails',
      'Suitable for straight, wavy, curly, thick, or oiled hair routines',
    ],
    price: 129,
    mrp: 249,
    stock: 76,
    rating: 4.9,
    tags: ['hair care', 'bath', 'under 199', 'bestseller'],
    country_of_origin: 'India',
    manufacturer: 'Gharzy Wellness Crafts, Surat, Gujarat',
    images: [
      {
        url: '/src/assets/images/product_scalp_massager_1796612510264.jpg',
        alt_text: 'Soft coral and cream Silicone Scalp Massager Shampoo Brush on bathroom ledge',
      },
      {
        url: '/api/assets/card/silicone-scalp-massager-brush/specs.svg',
        alt_text: 'Silicone Scalp Massager bristle softness and ergonomic grip dimensions',
      },
      {
        url: '/api/assets/card/silicone-scalp-massager-brush/inbox.svg',
        alt_text: 'How to use Silicone Scalp Massager for wet shampoo and dry oil massage',
      },
    ],
    reviews: [
      {
        author_name: 'Pooja Deshpande',
        city: 'Nagpur',
        rating: 5,
        comment:
          'Bought one for myself and immediately ordered two more for my sister and mum. Super soothing during oiling.',
      },
      {
        author_name: 'Aditi Chatterjee',
        city: 'Kolkata',
        rating: 5,
        comment:
          'Bristles are soft enough not to scratch, yet firm enough to feel really refreshing in the shower.',
      },
    ],
  },
  {
    slug: 'motion-sensor-led-night-light',
    name: 'Motion-Sensor Rechargeable LED Night Light',
    category: 'Home Lighting',
    short_description:
      'Magnetic warm-amber 3000K puck light with 120° motion sensor for wardrobes, hallways, staircases, and bedside tables.',
    long_description:
      'Never fumble for switches in the dark or wake up the whole room with harsh overhead lights. This compact magnetic LED puck automatically glows with a gentle 3000K warm-amber light when it detects movement within 3 metres in low light, and switches off 20 seconds after you leave. Stick the steel pad anywhere—inside almirahs, kitchen cabinets, stair risers, or beside your bed—and snap the light off whenever it needs a quick USB-C top-up.',
    features: [
      'Smart PIR motion & twilight sensor—lights up only in darkness when movement is detected',
      'Eye-friendly 3000K warm amber glow (zero harsh blue glare at night)',
      'Built-in magnet + 3M metal pads for instant peel-and-stick mounting anywhere',
      '3 modes: Auto Motion, Always On, and Off—with up to 45 days standby per charge',
      'Detachable magnetic body doubles as an emergency handheld torch during power cuts',
    ],
    price: 299,
    mrp: 499,
    stock: 45,
    rating: 4.9,
    tags: ['lighting', 'wardrobe', 'magnetic', 'home gadget'],
    country_of_origin: 'China (Imported & QC Tested in India)',
    manufacturer: 'Gharzy Home Appliances, Okhla Phase II, New Delhi',
    images: [
      {
        url: '/src/assets/images/product_night_light_1796612512500.jpg',
        alt_text: 'Magnetic Motion-Sensor LED Night Light glowing warm amber on wood wall',
      },
      {
        url: '/api/assets/card/motion-sensor-led-night-light/specs.svg',
        alt_text: 'Motion-Sensor Night Light 120-degree detection range and battery runtime',
      },
      {
        url: '/api/assets/card/motion-sensor-led-night-light/inbox.svg',
        alt_text: 'Night Light magnetic metal pad, USB-C cable, and mounting guide',
      },
    ],
    reviews: [
      {
        author_name: 'Rohan Malhotra',
        city: 'Noida',
        rating: 5,
        comment:
          'Put one inside our dark wardrobe and one near the bathroom hallway. Warm glow is super pleasant at 2 AM.',
      },
      {
        author_name: 'Sneha Joshi',
        city: 'Ahmedabad',
        rating: 5,
        comment:
          'Magnetic snap makes charging effortless. My parents love it on the staircase landing.',
      },
    ],
  },
];

export async function seedDatabase(): Promise<void> {
  await runMigrations();

  // Seed default settings if missing
  const defaultSettings: [string, string][] = [
    ['free_shipping_threshold', '499'],
    ['shipping_fee', '49'],
    ['cod_fee', '29'],
  ];

  for (const [key, value] of defaultSettings) {
    const existing = await db.queryOne<{ setting_key: string }>(
      'SELECT setting_key FROM settings WHERE setting_key = ?',
      [key]
    );
    if (!existing) {
      await db.execute(
        'INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)',
        [key, value]
      );
    }
  }

  // Seed default FIRST50 coupon if missing
  const existingCoupon = await db.queryOne<{ id: number }>(
    'SELECT id FROM coupons WHERE code = ?',
    ['FIRST50']
  );
  if (!existingCoupon) {
    await db.execute(
      `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_amount, first_order_only, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['FIRST50', '₹50 off on your first Gharzy order above ₹299', 'flat', 50, 299, 1, 1]
    );
  }

  // Seed products only if products table is empty (preserves admin edits)
  const productCountRow = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM products');
  const productCount = Number(productCountRow?.cnt || 0);

  if (productCount === 0) {
    for (const item of SEED_PRODUCTS) {
      const result = await db.execute(
        `INSERT INTO products (
          slug, name, category, short_description, long_description, features_json,
          price, mrp, stock, rating, tags_json, country_of_origin, manufacturer, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.slug,
          item.name,
          item.category,
          item.short_description,
          item.long_description,
          JSON.stringify(item.features),
          item.price,
          item.mrp,
          item.stock,
          item.rating,
          JSON.stringify(item.tags),
          item.country_of_origin,
          item.manufacturer,
          1,
        ]
      );

      const productId = result.insertId;

      for (let i = 0; i < item.images.length; i++) {
        const img = item.images[i];
        await db.execute(
          'INSERT INTO product_images (product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?)',
          [productId, img.url, img.alt_text, i]
        );
      }

      for (const rev of item.reviews) {
        await db.execute(
          'INSERT INTO reviews (product_id, author_name, city, rating, comment, verified_purchase) VALUES (?, ?, ?, ?, ?, ?)',
          [productId, rev.author_name, rev.city, rev.rating, rev.comment, 1]
        );
      }
    }
  }

  // Migrate any legacy product_images rows still pointing to external Amazon/Flipkart/Meesho URLs
  try {
    const extRows = await db.query<{ id: number; url: string }>(
      "SELECT id, url FROM product_images WHERE url LIKE 'https://%' OR url LIKE 'http://%'"
    );
    for (const row of extRows) {
      if (!isMarketplaceExternalImageUrl(row.url)) continue;
      try {
        const localUrl = await mirrorImageToLocalUpload(row.url, { strict: true });
        if (localUrl.startsWith('/src/assets/images/')) {
          await db.execute('UPDATE product_images SET url = ? WHERE id = ?', [localUrl, row.id]);
        }
      } catch {
        // Skip unreachable legacy URL without crashing startup
      }
    }
  } catch {
    // Ignore on startup
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve('server/db/seed.ts');
if (isMain) {
  seedDatabase()
    .then(() => {
      console.log(`[Gharzy DB] Seed completed (${dbDialect}).`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Gharzy DB] Seed failed:', err);
      process.exit(1);
    });
}
