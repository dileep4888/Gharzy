import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { ProductImageFrame } from '../components/ProductImageFrame';
import { setPageMeta } from '../lib/seo';
import { useCartStore } from '../store/cartStore';
import { useStoreConfig } from '../store/storeConfigStore';

export function CartPage() {
  const { items, updateQuantity, removeItem } = useCartStore();
  const storeConfig = useStoreConfig((s) => s.config);

  useEffect(() => {
    setPageMeta('Your Shopping Bag — Gharzy', 'Review items in your Gharzy shopping bag and proceed to checkout.');
  }, []);

  const freeThreshold = storeConfig?.settings.free_shipping_threshold ?? 499;
  const shippingFeeBase = storeConfig?.settings.shipping_fee ?? 49;

  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const mrpTotal = items.reduce((sum, i) => sum + i.mrp * i.quantity, 0);
  const totalSavings = Math.max(0, mrpTotal - subtotal);
  const estimatedShipping = subtotal === 0 || subtotal >= freeThreshold ? 0 : shippingFeeBase;

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="w-16 h-16 rounded-2xl bg-[#F3EFEA] text-[#0F4C5C] flex items-center justify-center mx-auto mb-4">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#182226]">Your Bag Is Empty</h1>
        <p className="text-sm text-[#5A676B] mt-2">
          Add any of our 6 smart home or personal-care gadgets to get started.
        </p>
        <Link
          to="/shop"
          className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] transition-colors"
        >
          Explore Products
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
      <h1 className="font-display text-3xl font-bold text-[#182226] mb-8">Shopping Bag</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-4">
          {items.map((item) => (
            <div
              key={item.productId}
              className="bg-white rounded-xl border border-[#182226]/8 p-4 sm:p-5 flex gap-4 items-center"
            >
              <Link
                to={`/product/${item.slug}`}
                className="w-24 h-24 rounded-xl overflow-hidden bg-[#FAF8F5] border border-[#182226]/8 shrink-0"
              >
                <ProductImageFrame src={item.image} alt={item.name} />
              </Link>

              <div className="flex-1 min-w-0">
                <Link
                  to={`/product/${item.slug}`}
                  className="font-display text-base font-semibold text-[#182226] hover:text-[#0F4C5C]"
                >
                  {item.name}
                </Link>
                <div className="flex items-center gap-2 mt-1 tabular-nums text-sm">
                  <span className="font-semibold text-[#182226]">₹{item.price}</span>
                  {item.mrp > item.price && (
                    <span className="text-xs text-[#5A676B] line-through">₹{item.mrp}</span>
                  )}
                </div>

                <div className="flex items-center justify-between mt-3">
                  <div className="inline-flex items-center border border-[#182226]/15 rounded-lg bg-[#FAF8F5]">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                      aria-label="Decrease quantity"
                      className="p-2 hover:bg-[#F3EFEA] rounded-l-lg cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 text-xs font-semibold tabular-nums">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                      disabled={item.quantity >= item.stock}
                      aria-label="Increase quantity"
                      className="p-2 hover:bg-[#F3EFEA] rounded-r-lg disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-4">
                    <span className="font-bold text-base text-[#182226] tabular-nums">
                      ₹{item.price * item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.productId)}
                      aria-label={`Remove ${item.name}`}
                      className="p-2 text-[#5A676B] hover:text-[#E86A50] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <aside className="lg:col-span-4 bg-white rounded-xl border border-[#182226]/8 p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#182226]">Order Summary</h2>
          <div className="space-y-2.5 text-sm border-b border-[#182226]/10 pb-4">
            <div className="flex justify-between">
              <span className="text-[#5A676B]">Subtotal</span>
              <span className="font-semibold tabular-nums">₹{subtotal}</span>
            </div>
            {totalSavings > 0 && (
              <div className="flex justify-between text-[#0F4C5C]">
                <span>MRP Savings</span>
                <span className="font-semibold tabular-nums">-₹{totalSavings}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#5A676B]">Estimated Shipping</span>
              <span className="font-semibold tabular-nums">
                {estimatedShipping === 0 ? 'Free' : `₹${estimatedShipping}`}
              </span>
            </div>
          </div>

          <div className="flex justify-between items-baseline">
            <span className="font-semibold text-[#182226]">Estimated Total</span>
            <span className="font-display text-2xl font-bold text-[#182226] tabular-nums">
              ₹{subtotal + estimatedShipping}
            </span>
          </div>
          <p className="text-xs text-[#5A676B]">
            Apply coupon codes like <span className="font-semibold text-[#0F4C5C]">FIRST50</span> on the next step.
          </p>

          <Link
            to="/checkout"
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#E86A50] text-white text-sm font-semibold hover:bg-[#D4583E] transition-colors"
          >
            Proceed to Checkout
            <ArrowRight className="w-4 h-4" />
          </Link>
        </aside>
      </div>
    </div>
  );
}
