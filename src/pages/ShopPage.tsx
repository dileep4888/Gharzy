import { useEffect, useMemo, useState } from 'react';
import { ProductCard } from '../components/ProductCard';
import { StaggerGrid, StaggerItem } from '../components/MotionPrimitives';
import { setPageMeta, setProductJsonLd } from '../lib/seo';
import { useCartStore } from '../store/cartStore';
import type { Product } from '../types/store';

export function ShopPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc'>('featured');
  const syncStock = useCartStore((s) => s.syncStockFromProducts);

  useEffect(() => {
    setPageMeta(
      'Shop All 6 Products — Gharzy',
      'Browse Gharzy’s 6 daily-use home and personal-care essentials in India. Filter by category and order online or via Cash on Delivery.'
    );
    setProductJsonLd(null);

    fetch('/api/products')
      .then((res) => res.json())
      .then((data: { products?: Product[] }) => {
        if (data.products) {
          setProducts(data.products);
          syncStock(data.products);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [syncStock]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category)));
    return ['All', ...unique];
  }, [products]);

  const visibleProducts = useMemo(() => {
    const filtered =
      category === 'All' ? products : products.filter((p) => p.category === category);
    if (sortBy === 'price_asc') {
      return [...filtered].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price_desc') {
      return [...filtered].sort((a, b) => b.price - a.price);
    }
    return filtered;
  }, [products, category, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#182226]/10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E86A50]">
            Curated Catalog
          </p>
          <h1 className="font-display text-3xl font-bold text-[#182226] mt-1">
            All {products.length > 0 ? products.length : 6} Gharzy Essentials
          </h1>
          <p className="text-sm text-[#5A676B] mt-1">
            Every price shown is inclusive of all taxes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFEA] rounded-lg overflow-x-auto max-w-full">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  category === cat
                    ? 'bg-white text-[#0F4C5C] shadow-sm'
                    : 'text-[#5A676B] hover:text-[#182226]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort products"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'featured' | 'price_asc' | 'price_desc')}
            className="px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-[#182226]/12 text-[#182226] min-h-[38px]"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-xl border border-[#182226]/8 overflow-hidden animate-pulse"
            >
              <div className="aspect-square bg-[#F3EFEA]" />
              <div className="p-5 space-y-3">
                <div className="h-3 w-24 bg-[#F3EFEA] rounded" />
                <div className="h-5 w-44 bg-[#F3EFEA] rounded" />
                <div className="h-4 w-full bg-[#F3EFEA] rounded" />
                <div className="h-9 w-full bg-[#F3EFEA] rounded mt-4" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-[#182226]/8 mt-8">
          <p className="font-display font-semibold text-[#182226]">No active products in this category.</p>
        </div>
      ) : (
        <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
          {visibleProducts.map((product) => (
            <StaggerItem key={product.id} className="h-full">
              <ProductCard product={product} />
            </StaggerItem>
          ))}
        </StaggerGrid>
      )}
    </div>
  );
}
