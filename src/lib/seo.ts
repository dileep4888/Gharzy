import type { Product } from '../types/store';

export function setPageMeta(title: string, description: string): void {
  document.title = title;
  const descTag = document.querySelector('meta[name="description"]');
  if (descTag) descTag.setAttribute('content', description);
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', title);
  const ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', description);
}

export function setProductJsonLd(product: Product | null): void {
  const existing = document.getElementById('gharzy-product-jsonld');
  if (existing) existing.remove();
  if (!product) return;

  const script = document.createElement('script');
  script.id = 'gharzy-product-jsonld';
  script.type = 'application/ld+json';
  script.text = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.short_description,
    image: product.images.map((img) =>
      img.url.startsWith('http') ? img.url : `${window.location.origin}${img.url}`
    ),
    brand: {
      '@type': 'Brand',
      name: 'Gharzy',
    },
    offers: {
      '@type': 'Offer',
      url: window.location.href,
      priceCurrency: 'INR',
      price: String(product.price),
      availability:
        product.stock > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: String(product.rating),
      reviewCount: String(Math.max(1, product.reviews?.length || 12)),
    },
  });
  document.head.appendChild(script);
}
