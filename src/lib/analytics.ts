declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
  }
}

const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID || '';
const META_PIXEL_ID = import.meta.env.VITE_META_PIXEL_ID || '';

let initialized = false;

export function initAnalytics(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (GA_ID && /^G-[A-Z0-9]+$/i.test(GA_ID)) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
    document.head.appendChild(script);
    window.dataLayer = window.dataLayer || [];
    window.gtag = (...args: unknown[]) => {
      window.dataLayer?.push(args);
    };
    window.gtag('js', new Date());
    window.gtag('config', GA_ID);
  }

  if (META_PIXEL_ID && /^\d+$/.test(META_PIXEL_ID)) {
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
    const fbqFn = (...args: unknown[]) => {
      (fbqFn as { queue?: unknown[] }).queue = (fbqFn as { queue?: unknown[] }).queue || [];
      (fbqFn as { queue?: unknown[] }).queue?.push(args);
    };
    window.fbq = fbqFn;
    window.fbq('init', META_PIXEL_ID);
    window.fbq('track', 'PageView');
  }
}

export function trackPageView(path: string): void {
  if (GA_ID && window.gtag) {
    window.gtag('event', 'page_view', { page_path: path });
  }
  if (META_PIXEL_ID && window.fbq) {
    window.fbq('track', 'PageView');
  }
}

export function trackAddToCart(productName: string, price: number): void {
  if (GA_ID && window.gtag) {
    window.gtag('event', 'add_to_cart', {
      currency: 'INR',
      value: price,
      items: [{ item_name: productName, price }],
    });
  }
  if (META_PIXEL_ID && window.fbq) {
    window.fbq('track', 'AddToCart', { content_name: productName, value: price, currency: 'INR' });
  }
}

export function trackPurchase(orderCode: string, value: number): void {
  if (GA_ID && window.gtag) {
    window.gtag('event', 'purchase', {
      transaction_id: orderCode,
      value,
      currency: 'INR',
    });
  }
  if (META_PIXEL_ID && window.fbq) {
    window.fbq('track', 'Purchase', { value, currency: 'INR' });
  }
}
