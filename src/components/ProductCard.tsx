import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ShoppingBag, Star } from 'lucide-react';
import { trackAddToCart } from '../lib/analytics';
import { useCartStore } from '../store/cartStore';
import type { Product } from '../types/store';
import { ProductImageFrame } from './ProductImageFrame';

export function ProductCard({ product }: { product: Product }) {
  const addItem = useCartStore((s) => s.addItem);
  const [justAdded, setJustAdded] = useState(false);

  const primaryImage = product.images[0];
  const isOutOfStock = product.stock <= 0;
  const hasDiscount = product.mrp > product.price && product.discount_percent > 0;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isOutOfStock) return;
    addItem(product, 1, true);
    trackAddToCart(product.name, product.price);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1200);
  };

  return (
    <article className="group h-full bg-white rounded-xl border border-[#182226]/8 overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <Link
        to={`/product/${product.slug}`}
        className="block relative aspect-square bg-[#FAF8F5] border-b border-[#182226]/6 overflow-hidden"
      >
        <ProductImageFrame
          src={primaryImage?.url || ''}
          alt={primaryImage?.alt_text || product.name}
          fit={product.display_options?.image_fit || 'smart'}
          insetPadding={product.display_options?.image_padding ?? 0}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />
        {hasDiscount && !isOutOfStock && (
          <span className="absolute top-3 left-3 bg-[#E86A50] text-white text-[11px] font-semibold tracking-wide px-2 py-0.5 rounded-md tabular-nums">
            {product.discount_percent}% OFF
          </span>
        )}
        {isOutOfStock && (
          <span className="absolute top-3 left-3 bg-[#182226] text-white text-[11px] font-semibold px-2 py-0.5 rounded-md">
            Out of Stock
          </span>
        )}
      </Link>

      <div className="p-5 flex flex-col flex-1 justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#5A676B] mb-1.5">
            <span className="uppercase tracking-wider font-medium">{product.category}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums text-[#182226] font-medium">
              <Star className="w-3.5 h-3.5 fill-[#E86A50] text-[#E86A50]" />
              {product.rating.toFixed(1)}
            </span>
          </div>

          <Link to={`/product/${product.slug}`} className="block">
            <h3 className="font-display text-base font-semibold text-[#182226] group-hover:text-[#0F4C5C] transition-colors leading-snug line-clamp-2">
              {product.name}
            </h3>
          </Link>

          <p className="text-sm text-[#5A676B] mt-1.5 line-clamp-2 leading-relaxed">
            {product.short_description}
          </p>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-[#182226]/8 gap-3">
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-lg font-bold text-[#182226]">₹{product.price}</span>
            {hasDiscount && (
              <span className="text-sm text-[#5A676B] line-through">₹{product.mrp}</span>
            )}
          </div>

          <button
            type="button"
            disabled={isOutOfStock}
            onClick={handleQuickAdd}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[40px] ${
              isOutOfStock
                ? 'bg-[#F3EFEA] text-[#5A676B] cursor-not-allowed'
                : justAdded
                ? 'bg-[#0F4C5C] text-white'
                : 'bg-[#0F4C5C]/8 text-[#0F4C5C] hover:bg-[#0F4C5C] hover:text-white'
            }`}
          >
            {justAdded ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Added
              </>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5" />
                {isOutOfStock ? 'Sold Out' : 'Add to Cart'}
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
