import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCartStore } from '../store/cartStore';
import { useStoreConfig } from '../store/storeConfigStore';
import { ProductImageFrame } from './ProductImageFrame';

export function CartDrawer() {
  const { items, isDrawerOpen, closeDrawer, updateQuantity, removeItem } = useCartStore();
  const storeConfig = useStoreConfig((s) => s.config);
  const prefersReduced = useReducedMotion();

  const freeThreshold = storeConfig?.settings.free_shipping_threshold ?? 499;
  const shippingFee = storeConfig?.settings.shipping_fee ?? 49;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const remainingForFree = Math.max(0, freeThreshold - subtotal);
  const progressPct = Math.min(100, Math.round((subtotal / Math.max(1, freeThreshold)) * 100));

  return (
    <AnimatePresence>
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Bag">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.2 }}
            onClick={closeDrawer}
            className="fixed inset-0 bg-[#182226]/45 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={prefersReduced ? { opacity: 0 } : { x: '100%' }}
            animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { x: '100%' }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md bg-[#FAF8F5] h-full flex flex-col shadow-2xl border-l border-[#182226]/10"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-[#182226]/8">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-5 h-5 text-[#0F4C5C]" />
                <h2 className="font-display text-lg font-semibold text-[#182226]">
                  Your Bag <span className="text-sm font-normal text-[#5A676B] tabular-nums">({totalCount})</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close bag"
                className="p-2 rounded-lg text-[#5A676B] hover:text-[#182226] hover:bg-[#F3EFEA] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {items.length > 0 && (
              <div className="px-6 py-3 bg-[#F3EFEA] border-b border-[#182226]/8">
                <p className="text-xs font-medium text-[#182226] mb-1.5 tabular-nums">
                  {remainingForFree === 0
                    ? 'You unlocked Free Express Shipping across India!'
                    : `Add ₹${remainingForFree} more to unlock Free Shipping (save ₹${shippingFee})`}
                </p>
                <div className="w-full h-1.5 bg-white rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F4C5C] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {items.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12">
                  <div className="w-14 h-14 rounded-2xl bg-[#F3EFEA] flex items-center justify-center text-[#0F4C5C] mb-4">
                    <ShoppingBag className="w-7 h-7" />
                  </div>
                  <p className="font-display font-semibold text-[#182226] text-base">
                    Your Gharzy bag is empty
                  </p>
                  <p className="text-sm text-[#5A676B] mt-1 max-w-xs">
                    Explore our 6 curated home and personal-care essentials starting at ₹129.
                  </p>
                  <Link
                    to="/shop"
                    onClick={closeDrawer}
                    className="mt-5 inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] transition-colors"
                  >
                    Browse Products
                  </Link>
                </div>
              ) : (
                items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex gap-3.5 bg-white p-3.5 rounded-xl border border-[#182226]/8"
                  >
                    <Link
                      to={`/product/${item.slug}`}
                      onClick={closeDrawer}
                      className="w-20 h-20 rounded-lg overflow-hidden bg-[#FAF8F5] border border-[#182226]/8 shrink-0"
                    >
                      <ProductImageFrame src={item.image} alt={item.name} />
                    </Link>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/product/${item.slug}`}
                          onClick={closeDrawer}
                          className="text-sm font-semibold text-[#182226] hover:text-[#0F4C5C] line-clamp-2"
                        >
                          {item.name}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeItem(item.productId)}
                          aria-label={`Remove ${item.name}`}
                          className="text-[#5A676B] hover:text-[#E86A50] p-1 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        <div className="inline-flex items-center border border-[#182226]/12 rounded-lg bg-[#FAF8F5]">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                            aria-label="Decrease quantity"
                            className="p-1.5 text-[#182226] hover:bg-[#F3EFEA] rounded-l-lg cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                            aria-label="Increase quantity"
                            disabled={item.quantity >= item.stock}
                            className="p-1.5 text-[#182226] hover:bg-[#F3EFEA] rounded-r-lg disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-right tabular-nums">
                          <p className="text-sm font-bold text-[#182226]">
                            ₹{item.price * item.quantity}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {items.length > 0 && (
              <div className="p-6 bg-white border-t border-[#182226]/10 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#5A676B]">Subtotal (incl. GST)</span>
                  <span className="font-bold text-base text-[#182226] tabular-nums">₹{subtotal}</span>
                </div>
                <p className="text-xs text-[#5A676B]">
                  Apply coupon <span className="font-semibold text-[#0F4C5C]">FIRST50</span> & choose Online or COD at checkout.
                </p>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <Link
                    to="/cart"
                    onClick={closeDrawer}
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg border border-[#182226]/15 text-sm font-semibold text-[#182226] hover:bg-[#F3EFEA] transition-colors whitespace-nowrap"
                  >
                    View Bag
                  </Link>
                  <Link
                    to="/checkout"
                    onClick={closeDrawer}
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-[#E86A50] text-white text-sm font-semibold hover:bg-[#D4583E] transition-colors whitespace-nowrap"
                  >
                    Checkout
                  </Link>
                </div>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
