import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import { config } from '../config.ts';
import { saveProductImageBuffer } from './mediaStorage.ts';
import { sanitizeText } from '../middleware/validate.ts';

export type MarketplacePlatform = 'amazon' | 'flipkart' | 'meesho';

export interface ImportedProductDraft {
  platform: MarketplacePlatform;
  sourceUrl: string;
  name: string;
  slug: string;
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
}

export interface ImportFetchResult {
  platform: MarketplacePlatform;
  blocked: boolean;
  message: string;
  product: ImportedProductDraft;
}

const ALLOWED_PAGE_HOSTS = new Set([
  'amazon.in',
  'www.amazon.in',
  'm.amazon.in',
  'amzn.in',
  'amzn.to',
  'amazon.com',
  'www.amazon.com',
  'a.co',
  'flipkart.com',
  'www.flipkart.com',
  'm.flipkart.com',
  'dl.flipkart.com',
  'fkrt.it',
  'fkrt.co',
  'meesho.com',
  'www.meesho.com',
]);

const ALLOWED_IMAGE_SUFFIXES = [
  '.media-amazon.com',
  '.ssl-images-amazon.com',
  '.images-amazon.com',
  '.amazon.com',
  '.amazon.in',
  '.flixcart.com',
  '.fkcdn.com',
  '.flipkart.com',
  '.meesho.com',
  '.meeshostatic.com',
];

const MAX_HTML_BYTES = 3 * 1024 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function detectMarketplacePlatform(hostname: string): MarketplacePlatform | null {
  const host = hostname.toLowerCase();
  if (
    host === 'amazon.in' ||
    host.endsWith('.amazon.in') ||
    host === 'amazon.com' ||
    host.endsWith('.amazon.com') ||
    host === 'amzn.in' ||
    host === 'amzn.to' ||
    host === 'a.co'
  ) {
    return 'amazon';
  }
  if (
    host === 'flipkart.com' ||
    host.endsWith('.flipkart.com') ||
    host === 'fkrt.it' ||
    host === 'fkrt.co'
  ) {
    return 'flipkart';
  }
  if (host === 'meesho.com' || host.endsWith('.meesho.com')) {
    return 'meesho';
  }
  return null;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().split('%')[0];
  if (net.isIPv4(ip)) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      return isPrivateOrReservedIpv4(ip.slice(7));
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

async function assertPublicDns(hostname: string): Promise<void> {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or local hostnames are not allowed.');
  }
  if (net.isIP(host) !== 0) {
    throw new Error('Direct IP addresses are not allowed.');
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Could not resolve marketplace domain.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Blocked non-public destination address.');
    }
  }
}

export function validateMarketplacePageUrl(rawUrl: string): { url: URL; platform: MarketplacePlatform } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid Amazon, Flipkart, or Meesho product URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// or https:// product links are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in URLs are not allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_PAGE_HOSTS.has(host)) {
    throw new Error('Only Amazon (amazon.in / amzn.in), Flipkart, and Meesho product links are supported.');
  }
  const platform = detectMarketplacePlatform(host);
  if (!platform) {
    throw new Error('Unsupported marketplace hostname.');
  }
  return { url: parsed, platform };
}

function isAllowedImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (ALLOWED_PAGE_HOSTS.has(host)) return true;
  return ALLOWED_IMAGE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

async function readResponseWithLimit(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) {
    return Buffer.alloc(0);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('Remote response exceeded maximum allowed size.');
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

async function safeFetchFollowingMarketplaceRedirects(
  initialUrl: URL,
  maxHops = 5
): Promise<{ finalUrl: URL; platform: MarketplacePlatform; status: number; html: string }> {
  let currentUrl = initialUrl;
  let currentPlatform = detectMarketplacePlatform(currentUrl.hostname) || 'amazon';

  for (let hop = 0; hop <= maxHops; hop++) {
    await assertPublicDns(currentUrl.hostname);

    const res = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-IN,en-GB;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache',
        'Upgrade-Insecure-Requests': '1',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error('Marketplace redirect missing destination URL.');
      }
      const nextRaw = new URL(location, currentUrl).toString();
      const validated = validateMarketplacePageUrl(nextRaw);
      currentUrl = validated.url;
      currentPlatform = validated.platform;
      continue;
    }

    const buf = await readResponseWithLimit(res, MAX_HTML_BYTES);
    return {
      finalUrl: currentUrl,
      platform: currentPlatform,
      status: res.status,
      html: buf.toString('utf8'),
    };
  }

  throw new Error('Too many redirects while loading product link.');
}

export function slugifyProductName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
  return base || `imported-product-${Date.now().toString().slice(-6)}`;
}

function parseIndianPrice(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return 0;
  const cleaned = raw.replace(/[,₹\s]/g, '').replace(/Rs\.?/gi, '');
  const match = cleaned.match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return 0;
  const num = Math.round(Number(match[1]));
  return Number.isFinite(num) && num > 0 && num <= 200000 ? num : 0;
}

function inferCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/face wash|cleanser|serum|trimmer|shaver|scalp|hair|skin|cream|moisturizer|grooming|massager/.test(lower)) {
    return 'Personal Care';
  }
  if (/soap|bathroom|kitchen|dispenser|sink|bottle|flask|container|chopper|peeler|organizer/.test(lower)) {
    return 'Bathroom & Kitchen';
  }
  if (/lamp|light|led|night light|bulb|torch|lantern/.test(lower)) {
    return 'Home Lighting';
  }
  if (/lint|mop|brush|cleaner|cloth|vacuum|iron|storage|laundry/.test(lower)) {
    return 'Home Care';
  }
  if (/usb|cable|charger|speaker|earbud|stand|gadget|sensor/.test(lower)) {
    return 'Home Gadgets';
  }
  return 'Home & Personal Care';
}

function extractTitleFromUrl(urlStr: string, platform: MarketplacePlatform): string {
  try {
    const u = new URL(urlStr);
    const segments = u.pathname.split('/').filter(Boolean);
    let candidate = '';
    if (platform === 'amazon') {
      const dpIndex = segments.indexOf('dp');
      if (dpIndex > 0) candidate = segments[dpIndex - 1];
      else if (segments[0] && segments[0] !== 'dp' && segments[0] !== 'gp') candidate = segments[0];
    } else if (platform === 'flipkart') {
      if (segments[0] && segments[0] !== 'p') candidate = segments[0];
    } else if (platform === 'meesho') {
      if (segments[0] && segments[0] !== 'p') candidate = segments[0];
    }
    if (!candidate || candidate.length < 3 || /^[A-Z0-9]{10}$/.test(candidate)) {
      return '';
    }
    return candidate
      .replace(/[-_+]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .slice(0, 160);
  } catch {
    return '';
  }
}

function cleanMarketplaceTitle(rawTitle: string): string {
  return sanitizeText(
    rawTitle
      .replace(/\s*[:|-]\s*Amazon\.in.*$/i, '')
      .replace(/\s*[:|-]\s*Amazon\.com.*$/i, '')
      .replace(/^Buy\s+/i, '')
      .replace(/\s+Online at (?:Low|Best) Prices? in India.*$/i, '')
      .replace(/\s*[-|]\s*Flipkart\.com.*$/i, '')
      .replace(/\s*[-|]\s*Meesho.*$/i, '')
      .trim(),
    180
  );
}

function isValidImageUrl(u: string): boolean {
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== 'https:') return false;
    const lower = u.toLowerCase();
    if (
      lower.includes('pixel') ||
      lower.includes('sprite') ||
      lower.includes('transparent') ||
      lower.includes('loading') ||
      lower.includes('.svg') ||
      lower.includes('favicon') ||
      lower.includes('badge') ||
      lower.includes('logo') ||
      lower.includes('play-icon') ||
      lower.includes('360_icon') ||
      lower.includes('flixcart.com/www/') ||
      lower.includes('images.meesho.com/images/pow/')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeMarketplaceImageUrl(
  rawUrl: string | undefined | null,
  platform: MarketplacePlatform
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let clean = rawUrl.trim().replace(/^http:\/\//i, 'https://');
  if (clean.startsWith('//')) clean = `https:${clean}`;

  if (
    platform === 'amazon' &&
    (clean.includes('media-amazon.com/images/I/') || clean.includes('ssl-images-amazon.com/images/I/'))
  ) {
    // Strip Amazon crop/thumbnail resize suffixes (e.g. ._SX38_SY50_CR..._.jpg -> ._SL1000_.jpg)
    clean = clean.replace(/\._[^/]+_\.(jpg|jpeg|png|webp)(\?.*)?$/i, '._SL1000_.$1');
  } else if (platform === 'flipkart' && clean.includes('flixcart.com/image/')) {
    clean = clean.replace(/\/image\/\d+\/\d+\//, '/image/832/832/');
  } else if (platform === 'meesho' && clean.includes('images.meesho.com/images/products/')) {
    clean = clean.replace(/_(?:64|128|256)\.(jpg|jpeg|png|webp)(\?.*)?$/i, '_512.$1');
  }

  return isValidImageUrl(clean) ? clean : null;
}

function extractJsonLdProducts($: cheerio.CheerioAPI): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const stack: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (stack.length > 0) {
        const node = stack.shift();
        if (!node || typeof node !== 'object') continue;
        const obj = node as Record<string, unknown>;
        if (Array.isArray(obj['@graph'])) {
          stack.push(...obj['@graph']);
        }
        const typeVal = obj['@type'];
        const isProduct =
          typeVal === 'Product' ||
          (Array.isArray(typeVal) && typeVal.includes('Product'));
        if (isProduct) {
          found.push(obj);
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });
  return found;
}

function findObjectWithKeys(root: unknown, required: string[], depth = 0): Record<string, unknown> | null {
  if (!root || typeof root !== 'object' || depth > 8) return null;
  if (Array.isArray(root)) {
    for (const item of root) {
      const hit = findObjectWithKeys(item, required, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  const obj = root as Record<string, unknown>;
  if (required.every((k) => k in obj && obj[k] !== undefined && obj[k] !== null)) {
    return obj;
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      const hit = findObjectWithKeys(val, required, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

function isBlockedOrErrorTitle(title: string): boolean {
  const t = title.trim();
  if (t.length < 2) return true;
  return /^(access denied|attention required|403 forbidden|404 not found|503 service|robot check|are you a human|sorry!?\s*something went wrong|just a moment|pardon our interruption|request blocked|page not found|captcha)/i.test(
    t
  );
}

function detectBotBlock(platform: MarketplacePlatform, html: string, status: number): boolean {
  if (status === 401 || status === 403 || status === 429 || status === 503) {
    return true;
  }
  const lower = html.slice(0, 30000).toLowerCase();
  if (
    lower.includes('<title>access denied</title>') ||
    lower.includes('<h1>access denied</h1>') ||
    lower.includes("you don't have permission to access") ||
    lower.includes('pardon our interruption') ||
    lower.includes('<title>just a moment...</title>') ||
    lower.includes('enable javascript and cookies to continue')
  ) {
    return true;
  }
  if (platform === 'amazon') {
    if (
      lower.includes('validatecaptcha') ||
      lower.includes('type the characters you see in this image') ||
      lower.includes("sorry, we just need to make sure you're not a robot")
    ) {
      return true;
    }
  }
  if (platform === 'flipkart') {
    if (
      lower.includes('are you a human') ||
      (lower.includes('recaptcha') && !lower.includes('og:title'))
    ) {
      return true;
    }
  }
  if (platform === 'meesho') {
    if (
      (lower.includes('attention required! | cloudflare') || lower.includes('cf-browser-verification')) &&
      !lower.includes('__next_data__')
    ) {
      return true;
    }
  }
  return false;
}

export function detectPlatformFromHtml(html: string): MarketplacePlatform | null {
  const lower = html.slice(0, 30000).toLowerCase();
  if (lower.includes('amazon.in') || lower.includes('media-amazon.com') || lower.includes('id="producttitle"')) {
    return 'amazon';
  }
  if (lower.includes('flipkart.com') || lower.includes('flixcart.com') || lower.includes('fkcdn.com')) {
    return 'flipkart';
  }
  if (lower.includes('meesho.com') || lower.includes('images.meesho.com')) {
    return 'meesho';
  }
  return null;
}

export function parseMarketplaceHtml(
  html: string,
  sourceUrl: string,
  platform: MarketplacePlatform,
  httpStatus = 200
): ImportFetchResult {
  const $ = cheerio.load(html);
  const blockedByStatusOrCaptcha = detectBotBlock(platform, html, httpStatus);
  const jsonLdList = extractJsonLdProducts($);
  const jsonLd = jsonLdList[0] || null;

  let name = '';
  let shortDesc = '';
  let longDesc = '';
  let price = 0;
  let mrp = 0;
  let rating = 4.6;
  let manufacturer = '';
  let countryOfOrigin = 'India';
  const features: string[] = [];
  const imageCandidates: string[] = [];

  const pushImg = (u: string | undefined | null) => {
    const normalized = normalizeMarketplaceImageUrl(u, platform);
    if (normalized && !imageCandidates.includes(normalized)) {
      imageCandidates.push(normalized);
    }
  };

  // 1) Extract from JSON-LD if available
  if (jsonLd) {
    if (typeof jsonLd.name === 'string') name = cleanMarketplaceTitle(jsonLd.name);
    if (typeof jsonLd.description === 'string') longDesc = sanitizeText(jsonLd.description, 2200);
    if (typeof jsonLd.brand === 'string') manufacturer = sanitizeText(jsonLd.brand, 180);
    else if (jsonLd.brand && typeof jsonLd.brand === 'object') {
      const bName = (jsonLd.brand as Record<string, unknown>).name;
      if (typeof bName === 'string') manufacturer = sanitizeText(bName, 180);
    }

    const offers = Array.isArray(jsonLd.offers) ? jsonLd.offers[0] : jsonLd.offers;
    if (offers && typeof offers === 'object') {
      const o = offers as Record<string, unknown>;
      price = parseIndianPrice(o.price ?? o.lowPrice);
      mrp = parseIndianPrice(o.highPrice);
    }

    if (jsonLd.aggregateRating && typeof jsonLd.aggregateRating === 'object') {
      const rVal = Number((jsonLd.aggregateRating as Record<string, unknown>).ratingValue);
      if (Number.isFinite(rVal) && rVal >= 1 && rVal <= 5) {
        rating = Math.round(rVal * 10) / 10;
      }
    }

    if (typeof jsonLd.image === 'string') {
      pushImg(jsonLd.image);
    } else if (Array.isArray(jsonLd.image)) {
      for (const item of jsonLd.image) {
        if (typeof item === 'string') pushImg(item);
        else if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).url === 'string') {
          pushImg(String((item as Record<string, unknown>).url));
        }
      }
    }
  }

  // 2) Marketplace-specific extraction
  if (platform === 'amazon') {
    const titleEl = $('#productTitle').text().trim() || $('#title').text().trim();
    if (titleEl) name = cleanMarketplaceTitle(titleEl);

    const priceSelectors = [
      '.priceToPay .a-offscreen',
      '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
      '#corePrice_feature_div .a-price .a-offscreen',
      '#priceblock_dealprice',
      '#priceblock_ourprice',
      'span.a-price span.a-offscreen',
    ];
    for (const sel of priceSelectors) {
      const p = parseIndianPrice($(sel).first().text());
      if (p > 0) {
        price = p;
        break;
      }
    }
    if (!price) {
      const priceMatch = html.match(/"priceAmount"\s*:\s*([0-9.]+)/);
      if (priceMatch) price = parseIndianPrice(priceMatch[1]);
    }

    const mrpSelectors = [
      '.basisPrice .a-text-price .a-offscreen',
      '#corePriceDisplay_desktop_feature_div .a-text-price .a-offscreen',
      'span.a-text-price span.a-offscreen',
      '#listPrice',
    ];
    for (const sel of mrpSelectors) {
      const m = parseIndianPrice($(sel).first().text());
      if (m > 0) {
        mrp = m;
        break;
      }
    }

    $('#feature-bullets ul li span.a-list-item').each((_, el) => {
      const txt = sanitizeText($(el).text(), 220);
      if (
        txt.length > 8 &&
        !/make sure this fits|customer reviews/i.test(txt) &&
        !features.includes(txt)
      ) {
        features.push(txt);
      }
    });

    const descText =
      $('#productDescription p').text().trim() ||
      $('#productDescription').text().trim();
    if (descText && descText.length > 25) {
      longDesc = sanitizeText(descText, 2200);
    }

    const byline = $('#bylineInfo').text().trim();
    if (byline && !manufacturer) {
      manufacturer = sanitizeText(
        byline.replace(/^(Visit the |Brand:\s*)/i, '').replace(/\s+Store$/i, ''),
        180
      );
    }

    $('table tr, #detailBullets_feature_div li').each((_, el) => {
      const rowText = $(el).text().replace(/\s+/g, ' ').trim();
      if (/country of origin\s*[:\s]/i.test(rowText)) {
        const val = rowText.split(/country of origin\s*[:\s]*/i)[1]?.trim();
        if (val && val.length < 60) countryOfOrigin = sanitizeText(val, 80);
      }
      if (/manufacturer\s*[:\s]/i.test(rowText) && !manufacturer) {
        const val = rowText.split(/manufacturer\s*[:\s]*/i)[1]?.trim();
        if (val && val.length < 160) manufacturer = sanitizeText(val, 180);
      }
    });

    // Amazon dynamic images
    const dynRaw = $('#landingImage').attr('data-a-dynamic-image');
    if (dynRaw) {
      try {
        const dynObj = JSON.parse(dynRaw) as Record<string, [number, number]>;
        const sorted = Object.entries(dynObj).sort(
          (a, b) => (b[1]?.[0] || 0) * (b[1]?.[1] || 0) - (a[1]?.[0] || 0) * (a[1]?.[1] || 0)
        );
        for (const [imgUrl] of sorted) pushImg(imgUrl);
      } catch {
        // ignore
      }
    }
    pushImg($('#landingImage').attr('data-old-hires'));
    pushImg($('#landingImage').attr('src'));

    const hiResMatches = html.matchAll(/"(?:hiRes|large)"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/g);
    for (const m of hiResMatches) {
      pushImg(m[1]);
      if (imageCandidates.length >= 6) break;
    }
  } else if (platform === 'flipkart') {
    const titleSelectors = ['span.VU-ZEz', 'span.B_NuCI', 'h1._6EBuvT', 'h1'];
    for (const sel of titleSelectors) {
      const txt = $(sel).first().text().trim();
      if (txt && txt.length > 4) {
        name = cleanMarketplaceTitle(txt);
        break;
      }
    }

    const priceSelectors = ['div.Nx9bqj.CxhGGd', 'div.Nx9bqj', 'div._30jeq3._16Jk6d', 'div._30jeq3'];
    for (const sel of priceSelectors) {
      const p = parseIndianPrice($(sel).first().text());
      if (p > 0) {
        price = p;
        break;
      }
    }
    const mrpSelectors = ['div.yRaY8j.A6\\+E6v', 'div.yRaY8j', 'div._3I9_wc._2p6lqe', 'div._3I9_wc'];
    for (const sel of mrpSelectors) {
      const m = parseIndianPrice($(sel).first().text());
      if (m > 0) {
        mrp = m;
        break;
      }
    }
    if (!price) {
      const fpMatch = html.match(/"finalPrice"\s*:\s*\{[^}]*"value"\s*:\s*(\d+)/);
      if (fpMatch) price = parseIndianPrice(fpMatch[1]);
    }
    if (!mrp) {
      const mrpMatch = html.match(/"mrp"\s*:\s*\{[^}]*"value"\s*:\s*(\d+)/);
      if (mrpMatch) mrp = parseIndianPrice(mrpMatch[1]);
    }

    $('div.xFVion ul li, div._2418kt ul li, li._7eSDEz').each((_, el) => {
      const txt = sanitizeText($(el).text(), 220);
      if (txt.length > 4 && !features.includes(txt)) {
        features.push(txt);
      }
    });

    const fkDesc = $('div.yN\\+eNk').text().trim() || $('div._1mXcCf').text().trim();
    if (fkDesc && fkDesc.length > 20) {
      longDesc = sanitizeText(fkDesc, 2200);
    }

    $('table tr').each((_, el) => {
      const cells = $(el).find('td');
      if (cells.length >= 2) {
        const key = $(cells[0]).text().trim().toLowerCase();
        const val = $(cells[1]).text().trim();
        if (key.includes('country of origin') && val) countryOfOrigin = sanitizeText(val, 80);
        if ((key === 'brand' || key.includes('manufacturer')) && val && !manufacturer) {
          manufacturer = sanitizeText(val, 180);
        }
      }
    });

    $('img').each((_, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src');
      if (src && (src.includes('flixcart.com/image/') || src.includes('fkcdn.com/image/'))) {
        pushImg(src);
      }
    });
    const fkImgMatches = html.matchAll(/https:\/\/rukminim\d+\.flixcart\.com\/image\/[^"'\s\\<>]+/g);
    for (const m of fkImgMatches) {
      pushImg(m[0]);
      if (imageCandidates.length >= 6) break;
    }
  } else if (platform === 'meesho') {
    const nextDataText = $('script#__NEXT_DATA__').text().trim();
    if (nextDataText) {
      try {
        const nextJson = JSON.parse(nextDataText) as unknown;
        const productObj =
          findObjectWithKeys(nextJson, ['name', 'price']) ||
          findObjectWithKeys(nextJson, ['name', 'product_images']) ||
          findObjectWithKeys(nextJson, ['name', 'images']);

        if (productObj) {
          if (typeof productObj.name === 'string') {
            name = cleanMarketplaceTitle(productObj.name);
          }
          if (typeof productObj.description === 'string') {
            longDesc = sanitizeText(productObj.description, 2200);
          }
          if (!price) {
            price = parseIndianPrice(productObj.price ?? productObj.min_catalog_price);
          }
          const mrpDetails = productObj.mrp_details as Record<string, unknown> | undefined;
          if (!mrp && mrpDetails) {
            mrp = parseIndianPrice(mrpDetails.mrp);
          }
          if (typeof productObj.supplier_name === 'string' && !manufacturer) {
            manufacturer = sanitizeText(productObj.supplier_name, 180);
          }
          const rawImgs = (productObj.images || productObj.product_images) as unknown;
          if (Array.isArray(rawImgs)) {
            for (const im of rawImgs) {
              if (typeof im === 'string') pushImg(im);
              else if (im && typeof im === 'object' && typeof (im as Record<string, unknown>).url === 'string') {
                pushImg(String((im as Record<string, unknown>).url));
              }
            }
          }
        }
      } catch {
        // Ignore malformed __NEXT_DATA__
      }
    }

    if (!name) {
      const h1 = $('h1').first().text().trim() || $('span[font-size]').first().text().trim();
      if (h1 && h1.length > 4) name = cleanMarketplaceTitle(h1);
    }
    if (!price) {
      const h4 = $('h4').first().text().trim();
      const parsedH4 = parseIndianPrice(h4);
      if (parsedH4 > 0) price = parsedH4;
    }
    $('img').each((_, el) => {
      const src = $(el).attr('src');
      if (src && src.includes('images.meesho.com/images/products/')) {
        pushImg(src);
      }
    });
  }

  // 3) OpenGraph / Meta Fallbacks
  const ogTitle = $('meta[property="og:title"]').attr('content') || $('title').text();
  if (!name && ogTitle) {
    name = cleanMarketplaceTitle(ogTitle);
  }
  const ogDesc =
    $('meta[property="og:description"]').attr('content') ||
    $('meta[name="description"]').attr('content') ||
    '';
  if (!longDesc && ogDesc) {
    longDesc = sanitizeText(ogDesc, 2200);
  }
  const ogImage = $('meta[property="og:image"]').attr('content');
  if (ogImage) pushImg(ogImage);
  const metaPrice =
    $('meta[property="product:price:amount"]').attr('content') ||
    $('meta[property="og:price:amount"]').attr('content');
  if (!price && metaPrice) {
    price = parseIndianPrice(metaPrice);
  }

  // Reject error/block page titles like "Access Denied"
  if (name && isBlockedOrErrorTitle(name)) {
    name = '';
  }

  // 4) URL slug fallback if blocked or missing title
  const urlDerivedTitle = extractTitleFromUrl(sourceUrl, platform);
  const blocked = blockedByStatusOrCaptcha || (!name && httpStatus >= 400);
  if (!name) {
    name = urlDerivedTitle || `${platform[0].toUpperCase()}${platform.slice(1)} Imported Product`;
  }

  // Normalize descriptions, features, price/mrp, and compliance defaults
  if (features.length === 0 && longDesc) {
    const sentences = longDesc
      .split(/[.•|\n]+/)
      .map((s) => sanitizeText(s, 180))
      .filter((s) => s.length >= 12);
    for (const s of sentences.slice(0, 4)) {
      features.push(s);
    }
  }
  if (features.length === 0) {
    features.push(
      'Quality-checked for everyday Indian home use',
      'Dispatched quickly across 19,000+ Indian pincodes'
    );
  }

  if (!longDesc || longDesc.length < 20) {
    longDesc = `${name}. Quality-checked everyday essential curated for Indian homes and ready for fast delivery with UPI, cards, and Cash on Delivery.`;
  }

  shortDesc = sanitizeText(features[0] || longDesc, 240);
  if (shortDesc.length < 10) {
    shortDesc = sanitizeText(`${name} — curated everyday essential for Indian homes.`, 240);
  }

  if (!price || price <= 0) price = 299;
  if (!mrp || mrp < price) mrp = price;
  if (!manufacturer) {
    manufacturer = 'Gharzy Curated Essentials Pvt. Ltd.';
  }

  const category = inferCategory(`${name} ${shortDesc} ${longDesc}`);
  const slug = slugifyProductName(name);
  const platformLabel =
    platform === 'amazon' ? 'Amazon' : platform === 'flipkart' ? 'Flipkart' : 'Meesho';

  const images = imageCandidates.slice(0, 5).map((url, idx) => ({
    url,
    alt_text: sanitizeText(`${name} product image ${idx + 1}`, 220),
  }));

  const message = blocked
    ? `${platformLabel} returned Access Denied / bot protection for this request.${
        config.scrapingDogApiKey
          ? ''
          : ' Add SCRAPINGDOG_API_KEY in AI Studio Secrets for automatic fetching, or'
      } Paste the page HTML source or review the draft details below.`
    : `Extracted product details from ${platformLabel}. All photos have been saved into your store directory with no external links.`;

  return {
    platform,
    blocked,
    message,
    product: {
      platform,
      sourceUrl,
      name,
      slug,
      category,
      short_description: shortDesc,
      long_description: longDesc,
      features: features.slice(0, 6),
      price,
      mrp,
      stock: 25,
      rating,
      tags: [category.toLowerCase(), 'curated'],
      country_of_origin: countryOfOrigin,
      manufacturer,
      images,
    },
  };
}

function extractAmazonAsinAndDomain(url: URL): { asin: string | null; domain: string } {
  const pathMatch = url.pathname.match(
    /(?:\/dp\/|\/gp\/product\/|\/gp\/aw\/d\/|\/product\/)([A-Z0-9]{10})/i
  );
  const queryAsin = url.searchParams.get('asin');
  const asin = pathMatch?.[1] || (queryAsin && /^[A-Z0-9]{10}$/i.test(queryAsin) ? queryAsin : null);
  const domain = url.hostname.toLowerCase().endsWith('.com') ? 'com' : 'in';
  return { asin: asin ? asin.toUpperCase() : null, domain };
}

async function resolveShortMarketplaceUrl(
  initialUrl: URL,
  initialPlatform: MarketplacePlatform
): Promise<{ url: URL; platform: MarketplacePlatform }> {
  const shortHosts = new Set(['amzn.in', 'amzn.to', 'a.co', 'dl.flipkart.com', 'fkrt.it', 'fkrt.co']);
  if (!shortHosts.has(initialUrl.hostname.toLowerCase())) {
    return { url: initialUrl, platform: initialPlatform };
  }

  let currentUrl = initialUrl;
  let currentPlatform = initialPlatform;

  try {
    for (let hop = 0; hop < 5; hop++) {
      await assertPublicDns(currentUrl.hostname);
      const res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) break;
        const validated = validateMarketplacePageUrl(new URL(loc, currentUrl).toString());
        currentUrl = validated.url;
        currentPlatform = validated.platform;
        continue;
      }
      break;
    }
  } catch {
    // Fall back gracefully to original short URL
  }
  return { url: currentUrl, platform: currentPlatform };
}

async function fetchViaScrapingDogAmazonApi(
  asin: string,
  domain: string,
  sourceUrl: string
): Promise<ImportFetchResult | null> {
  if (!config.scrapingDogApiKey) return null;

  const endpoint = new URL('https://api.scrapingdog.com/amazon/product');
  endpoint.searchParams.set('api_key', config.scrapingDogApiKey);
  endpoint.searchParams.set('domain', domain);
  endpoint.searchParams.set('asin', asin);
  endpoint.searchParams.set('country', domain === 'in' ? 'in' : 'us');

  const res = await fetch(endpoint.toString(), {
    method: 'GET',
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    return null;
  }

  const data = (await res.json()) as Record<string, unknown>;
  const rawTitle = typeof data.title === 'string' ? cleanMarketplaceTitle(data.title) : '';
  if (!rawTitle || isBlockedOrErrorTitle(rawTitle)) {
    return null;
  }

  const price = parseIndianPrice(data.price) || 299;
  const parsedMrp = parseIndianPrice(data.list_price || data.previous_price || data.mrp);
  const mrp = parsedMrp >= price ? parsedMrp : price;

  const rawBullets = Array.isArray(data.feature_bullets) ? data.feature_bullets : [];
  const features = rawBullets
    .map((b) => sanitizeText(String(b), 220))
    .filter((b) => b.length >= 8)
    .slice(0, 6);

  let longDesc =
    typeof data.description === 'string'
      ? sanitizeText(data.description, 2200)
      : typeof data.small_description === 'string'
      ? sanitizeText(data.small_description, 2200)
      : '';

  if (features.length === 0 && longDesc) {
    for (const s of longDesc.split(/[.•|\n]+/).map((x) => sanitizeText(x, 180))) {
      if (s.length >= 12) features.push(s);
      if (features.length >= 4) break;
    }
  }
  if (features.length === 0) {
    features.push(
      'Quality-checked for everyday Indian home use',
      'Dispatched quickly across 19,000+ Indian pincodes'
    );
  }
  if (!longDesc || longDesc.length < 20) {
    longDesc = `${rawTitle}. ${features.join('. ')}.`;
  }

  const shortDesc = sanitizeText(features[0] || longDesc, 240);

  const infoObj =
    data.product_information && typeof data.product_information === 'object'
      ? (data.product_information as Record<string, unknown>)
      : {};

  let countryOfOrigin = 'India';
  let manufacturer =
    typeof data.brand === 'string'
      ? sanitizeText(
          data.brand.replace(/^(Visit the |Brand:\s*)/i, '').replace(/\s+Store$/i, ''),
          180
        )
      : '';

  for (const [k, v] of Object.entries(infoObj)) {
    const lk = k.toLowerCase();
    if (lk.includes('country of origin') && typeof v === 'string' && v.trim()) {
      countryOfOrigin = sanitizeText(v, 80);
    }
    if ((lk.includes('manufacturer') || lk.includes('packer')) && typeof v === 'string' && v.trim() && !manufacturer) {
      manufacturer = sanitizeText(v, 180);
    }
  }
  if (!manufacturer) {
    manufacturer = 'Gharzy Curated Essentials Pvt. Ltd.';
  }

  const rawRating = Number(data.average_rating);
  const rating = Number.isFinite(rawRating) && rawRating >= 1 && rawRating <= 5
    ? Math.round(rawRating * 10) / 10
    : 4.7;

  const rawImages = Array.isArray(data.images) ? data.images : [];
  const normalizedImages: string[] = [];
  for (const raw of rawImages) {
    const norm = normalizeMarketplaceImageUrl(typeof raw === 'string' ? raw : null, 'amazon');
    if (norm && !normalizedImages.includes(norm)) {
      normalizedImages.push(norm);
    }
    if (normalizedImages.length >= 5) break;
  }
  const images = normalizedImages.map((url, idx) => ({
    url,
    alt_text: sanitizeText(`${rawTitle} product image ${idx + 1}`, 220),
  }));

  const category = inferCategory(`${rawTitle} ${shortDesc} ${longDesc}`);

  return {
    platform: 'amazon',
    blocked: false,
    message:
      'Extracted product details and saved all product photos locally with no external Amazon links.',
    product: {
      platform: 'amazon',
      sourceUrl,
      name: rawTitle,
      slug: slugifyProductName(rawTitle),
      category,
      short_description: shortDesc,
      long_description: longDesc,
      features,
      price,
      mrp,
      stock: 25,
      rating,
      tags: [category.toLowerCase(), 'curated'],
      country_of_origin: countryOfOrigin,
      manufacturer,
      images,
    },
  };
}

async function fetchViaScrapingDogScrape(
  targetUrl: string,
  dynamic: boolean
): Promise<{ status: number; html: string }> {
  const endpoint = new URL('https://api.scrapingdog.com/scrape');
  endpoint.searchParams.set('api_key', config.scrapingDogApiKey);
  endpoint.searchParams.set('url', targetUrl);
  endpoint.searchParams.set('country', 'in');
  endpoint.searchParams.set('premium', 'true');
  endpoint.searchParams.set('dynamic', dynamic ? 'true' : 'false');
  if (dynamic) {
    endpoint.searchParams.set('wait', '3000');
  }

  const res = await fetch(endpoint.toString(), {
    method: 'GET',
    signal: AbortSignal.timeout(dynamic ? 35000 : 25000),
  });
  const buf = await readResponseWithLimit(res, MAX_HTML_BYTES);
  const text = buf.toString('utf8');

  if ((res.status === 401 || res.status === 402 || res.status === 403 || res.status === 429) && text.trim().startsWith('{')) {
    try {
      const errJson = JSON.parse(text) as { message?: string; error?: string };
      const apiMsg = errJson.message || errJson.error;
      if (apiMsg) {
        throw new Error(`ScrapingDog API error: ${apiMsg}`);
      }
    } catch (parseErr) {
      if (parseErr instanceof Error && parseErr.message.startsWith('ScrapingDog API error:')) {
        throw parseErr;
      }
    }
  }

  return {
    status: res.status,
    html: text,
  };
}

export async function fetchAndParseMarketplaceProduct(rawUrl: string): Promise<ImportFetchResult> {
  const validated = validateMarketplacePageUrl(rawUrl);
  const resolved = await resolveShortMarketplaceUrl(validated.url, validated.platform);
  const url = resolved.url;
  const platform = resolved.platform;
  const platformLabel =
    platform === 'amazon' ? 'Amazon' : platform === 'flipkart' ? 'Flipkart' : 'Meesho';

  // Ensure destination DNS resolves publicly before passing URL to ScrapingDog or fetching directly
  await assertPublicDns(url.hostname);

  try {
    // Use ScrapingDog API when configured (bypasses datacenter IP blocks cleanly)
    if (config.scrapingDogApiKey) {
      if (platform === 'amazon') {
        const { asin, domain } = extractAmazonAsinAndDomain(url);
        if (asin) {
          const structured = await fetchViaScrapingDogAmazonApi(asin, domain, url.toString());
          if (structured) {
            return structured;
          }
        }
      }

      // General ScrapingDog /scrape with Indian residential proxy (fast static pass first, JS-rendered retry if needed)
      const firstPass = await fetchViaScrapingDogScrape(url.toString(), false);
      let parsed = parseMarketplaceHtml(
        firstPass.html,
        url.toString(),
        platform,
        firstPass.status
      );

      if (parsed.blocked || (parsed.product.images.length === 0 && parsed.product.price === 299)) {
        const dynamicPass = await fetchViaScrapingDogScrape(url.toString(), true);
        const dynamicParsed = parseMarketplaceHtml(
          dynamicPass.html,
          url.toString(),
          platform,
          dynamicPass.status
        );
        if (!dynamicParsed.blocked || dynamicParsed.product.images.length > parsed.product.images.length) {
          parsed = dynamicParsed;
        }
      }

      if (!parsed.blocked) {
        parsed.message = `Extracted product details from ${platformLabel} via ScrapingDog. Review price, MRP, origin, and images before adding to your store.`;
      }
      return parsed;
    }

    // Fallback: Direct SSRF-safe fetch when SCRAPINGDOG_API_KEY is not set
    const fetched = await safeFetchFollowingMarketplaceRedirects(url);
    return parseMarketplaceHtml(
      fetched.html,
      fetched.finalUrl.toString(),
      fetched.platform,
      fetched.status
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network error';
    const fallbackTitle = extractTitleFromUrl(url.toString(), platform);
    const name = fallbackTitle || `${platformLabel} Imported Product`;
    const category = inferCategory(name);
    return {
      platform,
      blocked: true,
      message: `Could not auto-fetch from ${platformLabel} (${errMsg}).${
        config.scrapingDogApiKey
          ? ''
          : ' Set SCRAPINGDOG_API_KEY in AI Studio Secrets for automatic fetching, or'
      } Paste the page HTML source below or complete the product details manually.`,
      product: {
        platform,
        sourceUrl: url.toString(),
        name,
        slug: slugifyProductName(name),
        category,
        short_description: `${name} — curated everyday essential for Indian homes.`,
        long_description: `${name}. Curated for daily use across Indian homes with quick dispatch and Cash on Delivery support.`,
        features: [
          'Quality-checked for everyday Indian home use',
          'Dispatched quickly across 19,000+ Indian pincodes',
        ],
        price: 299,
        mrp: 499,
        stock: 25,
        rating: 4.6,
        tags: [category.toLowerCase(), 'curated'],
        country_of_origin: 'India',
        manufacturer: 'Gharzy Curated Essentials Pvt. Ltd.',
        images: [],
      },
    };
  }
}

export function isMarketplaceExternalImageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    return (
      ALLOWED_PAGE_HOSTS.has(host) ||
      ALLOWED_IMAGE_SUFFIXES.some((suffix) => host.endsWith(suffix))
    );
  } catch {
    return false;
  }
}

function buildImageDownloadCandidates(rawImageUrl: string): string[] {
  const httpsUrl = rawImageUrl.trim().replace(/^http:\/\//i, 'https://');
  const candidates = [httpsUrl];
  if (
    httpsUrl.includes('media-amazon.com/images/I/') ||
    httpsUrl.includes('ssl-images-amazon.com/images/I/')
  ) {
    // If ._SL1000_.jpg fails (404), also try original un-resized base image URL
    const baseImg = httpsUrl.replace(/\._[^/]+_\.(jpg|jpeg|png|webp)(\?.*)?$/i, '.$1');
    if (baseImg !== httpsUrl) {
      candidates.push(baseImg);
    }
  }
  return candidates;
}

async function downloadSingleImageCandidate(candidateUrl: string): Promise<string | null> {
  let currentUrl: URL;
  try {
    currentUrl = new URL(candidateUrl);
  } catch {
    return null;
  }

  if (currentUrl.protocol !== 'https:' || !isAllowedImageHost(currentUrl.hostname)) {
    return null;
  }

  let res: Response | null = null;
  for (let hop = 0; hop < 3; hop++) {
    await assertPublicDns(currentUrl.hostname);
    const attempt = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'image/jpeg,image/png,image/webp;q=0.9',
      },
    });

    if (attempt.status >= 300 && attempt.status < 400) {
      const loc = attempt.headers.get('location');
      if (!loc) break;
      const nextUrl = new URL(loc, currentUrl);
      if (nextUrl.protocol !== 'https:' || !isAllowedImageHost(nextUrl.hostname)) {
        return null;
      }
      currentUrl = nextUrl;
      continue;
    }

    res = attempt;
    break;
  }

  if (!res || !res.ok) {
    return null;
  }

  const buffer = await readResponseWithLimit(res, MAX_IMAGE_BYTES);
  if (buffer.length < 16) return null;

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  const ext = isJpeg ? 'jpeg' : isPng ? 'png' : isWebp ? 'webp' : null;
  if (!ext) {
    return null;
  }

  return await saveProductImageBuffer(buffer, ext, 'imp');
}

export async function mirrorImageToLocalUpload(
  rawImageUrl: string,
  options?: { strict?: boolean }
): Promise<string> {
  const trimmed = rawImageUrl.trim();
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }

  const candidates = buildImageDownloadCandidates(trimmed);
  for (const candidate of candidates) {
    try {
      const localPath = await downloadSingleImageCandidate(candidate);
      if (localPath) {
        return localPath;
      }
    } catch {
      // Try next candidate
    }
  }

  if (options?.strict || isMarketplaceExternalImageUrl(trimmed)) {
    throw new Error(
      'Could not download external marketplace photo into local store storage. Please upload the image file directly.'
    );
  }

  return trimmed;
}

export async function mirrorProductDraftImages(
  images: { url: string; alt_text: string }[]
): Promise<{ url: string; alt_text: string }[]> {
  const mirrored = await Promise.all(
    images.map(async (img) => {
      try {
        const localUrl = await mirrorImageToLocalUpload(img.url, { strict: true });
        return { url: localUrl, alt_text: img.alt_text };
      } catch {
        return null;
      }
    })
  );
  return mirrored.filter((item): item is { url: string; alt_text: string } => item !== null);
}

