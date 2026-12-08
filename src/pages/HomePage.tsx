import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Banknote,
  ChevronDown,
  RotateCcw,
  ShieldCheck,
  Star,
  Truck,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { AnimatedCounter, FadeIn, StaggerGrid, StaggerItem } from '../components/MotionPrimitives';
import { ProductCard } from '../components/ProductCard';
import { ProductImageFrame } from '../components/ProductImageFrame';
import { setPageMeta, setProductJsonLd } from '../lib/seo';
import { useCartStore } from '../store/cartStore';
import { useStoreConfig } from '../store/storeConfigStore';
import type { Product } from '../types/store';

const FAQS = [
  {
    q: 'Why does Gharzy only sell 6 products?',
    a: 'Instead of listing thousands of random items, we test and stock just six everyday home and personal-care essentials that solve real daily hassles—so every unit is quality-checked and dispatched quickly from India.',
  },
  {
    q: 'Is Cash on Delivery (COD) available across India?',
    a: 'Yes, COD is available across 19,000+ Indian pincodes with a nominal COD handling fee configured in store settings. Online UPI, debit/credit card, and netbanking orders carry zero COD fee.',
  },
  {
    q: 'How long does delivery take?',
    a: 'Orders placed before 2 PM IST are dispatched within 24 business hours. Metro cities usually receive parcels in 2–3 business days, and other Indian towns within 3–6 business days.',
  },
  {
    q: 'What if I receive a damaged or defective item?',
    a: 'We offer a straightforward 7-day replacement or refund for damaged, defective, or incorrect items. Reach out on WhatsApp or email with your Order ID and a quick photo.',
  },
];

const TESTIMONIALS = [
  {
    name: 'Ritika Sharma',
    city: 'Jaipur, Rajasthan',
    product: 'Magic Face Wash',
    quote:
      'Used to buy pricey cleansers that left my skin tight in summer heat. Gharzy Magic Face Wash cleans gently after college commutes and costs just ₹199.',
  },
  {
    name: 'Meera Nair',
    city: 'Bengaluru, Karnataka',
    product: 'Electric Lint Remover',
    quote:
      'My winter cardigans looked tired with lint pilling everywhere. Ten minutes with this rechargeable shaver and three sweaters look fresh again.',
  },
  {
    name: 'Rohan Malhotra',
    city: 'Noida, Uttar Pradesh',
    product: 'Motion-Sensor LED Night Light',
    quote:
      'Stuck one inside our dark hallway wardrobe and another near the stairs. Warm amber glow turns on the moment we step out at night.',
  },
];

export function HomePage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const storeConfig = useStoreConfig((s) => s.config);
  const syncStock = useCartStore((s) => s.syncStockFromProducts);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    setPageMeta(
      'Gharzy — Smart Finds for Your Ghar',
      'Shop 6 curated everyday home and personal-care essentials in India from ₹129 to ₹449. UPI, cards, and Cash on Delivery.'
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

  const freeThreshold = storeConfig?.settings.free_shipping_threshold ?? 499;

  return (
    <div>
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-10 md:pt-12 md:pb-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#E86A50] mb-3">
                Curated for Indian Homes · ₹129 to ₹449
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#182226] leading-[1.12] tracking-tight text-balance">
                Smart finds for your ghar.
              </h1>
              <p className="text-base sm:text-lg text-[#5A676B] mt-4 max-w-xl leading-relaxed">
                Six genuinely useful home and personal-care essentials—tested for daily Indian routines, stocked in India, and delivered to your doorstep with UPI or Cash on Delivery.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/shop"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] transition-colors whitespace-nowrap min-h-[44px]"
                >
                  Shop All {products.length > 0 ? products.length : 6} Essentials
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/track"
                  className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-[#182226]/15 bg-white text-sm font-semibold text-[#182226] hover:bg-[#F3EFEA] transition-colors whitespace-nowrap min-h-[44px]"
                >
                  Track Your Order
                </Link>
              </div>
            </motion.div>
          </div>

          <div className="lg:col-span-6">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="relative h-full min-h-[280px] sm:min-h-[360px] rounded-2xl overflow-hidden bg-[#F3EFEA] border border-[#182226]/8"
            >
              <ProductImageFrame
                src="/src/assets/images/product_lint_remover_1796612507851.jpg"
                alt="Gharzy Electric Lint Remover alongside folded woollen knitwear"
                priority
                fit="cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#182226]/75 via-[#182226]/15 to-transparent flex items-end p-6">
                <div className="flex items-end justify-between w-full gap-4 text-white">
                  <div>
                    <p className="text-xs font-medium text-white/80">Featured Home Essential</p>
                    <p className="font-display text-lg font-semibold">Electric Lint Remover</p>
                  </div>
                  <Link
                    to="/product/electric-lint-remover"
                    className="px-4 py-2 rounded-lg bg-[#E86A50] text-white text-xs font-semibold hover:bg-[#D4583E] transition-colors whitespace-nowrap shrink-0 tabular-nums"
                  >
                    View · ₹449
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        </div>

        {/* 4-column Trust Strip below hero split */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
          <div className="bg-white rounded-xl border border-[#182226]/8 p-4 flex items-start gap-3">
            <Truck className="w-5 h-5 text-[#0F4C5C] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#182226]">Free Delivery</p>
              <p className="text-xs text-[#5A676B] mt-0.5 tabular-nums">On orders ₹{freeThreshold}+</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#182226]/8 p-4 flex items-start gap-3">
            <Banknote className="w-5 h-5 text-[#0F4C5C] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#182226]">COD Available</p>
              <p className="text-xs text-[#5A676B] mt-0.5">Pay in cash at doorstep</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#182226]/8 p-4 flex items-start gap-3">
            <RotateCcw className="w-5 h-5 text-[#0F4C5C] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#182226]">Easy Returns</p>
              <p className="text-xs text-[#5A676B] mt-0.5">7-day hassle-free replacement</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-[#182226]/8 p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#0F4C5C] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#182226]">Secure Payment</p>
              <p className="text-xs text-[#5A676B] mt-0.5">UPI, cards & Razorpay</p>
            </div>
          </div>
        </div>
      </section>

      {/* Featured 6 Products Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F4C5C]">
              The Complete Collection
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#182226] mt-1">
              {products.length > 6
                ? `Our ${products.length} Everyday Essentials`
                : 'Our 6 Everyday Essentials'}
            </h2>
          </div>
          <Link
            to="/shop"
            className="text-sm font-semibold text-[#0F4C5C] hover:text-[#E86A50] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            Filter & explore catalog
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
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
        ) : (
          <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {products.map((product) => (
              <StaggerItem key={product.id} className="h-full">
                <ProductCard product={product} />
              </StaggerItem>
            ))}
          </StaggerGrid>
        )}
      </section>

      {/* Social Proof & Quantitative Counters */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <FadeIn className="bg-[#0F4C5C] text-white rounded-2xl p-6 sm:p-10">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 pb-8 border-b border-white/15">
            <div>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums">
                <AnimatedCounter target={18500} suffix="+" />
              </p>
              <p className="text-xs sm:text-sm text-white/75 mt-1">Indian Homes Served</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums">
                <AnimatedCounter target={28} />
              </p>
              <p className="text-xs sm:text-sm text-white/75 mt-1">States & UTs Delivered</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums">
                4.8 / 5
              </p>
              <p className="text-xs sm:text-sm text-white/75 mt-1">Verified Customer Rating</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums">
                <AnimatedCounter target={24} suffix=" hrs" />
              </p>
              <p className="text-xs sm:text-sm text-white/75 mt-1">Dispatch Turnaround</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8">
            {TESTIMONIALS.map((t) => (
              <div key={t.name} className="bg-white/8 rounded-xl p-5 border border-white/10">
                <div className="flex items-center gap-1 text-[#E86A50] mb-3">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                  ))}
                </div>
                <p className="text-sm text-white/90 leading-relaxed">“{t.quote}”</p>
                <div className="mt-4 pt-3 border-t border-white/10 text-xs text-white/75">
                  <span className="font-semibold text-white">{t.name}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{t.city}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{t.product}</span>
                </div>
              </div>
            ))}
          </div>
        </FadeIn>
      </section>

      {/* FAQ Section */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <FadeIn>
          <div className="text-center mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F4C5C]">
              Common Questions
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#182226] mt-1">
              Delivery, COD & Quality Checks
            </h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="bg-white rounded-xl border border-[#182226]/8 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left font-display text-sm sm:text-base font-semibold text-[#182226] hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#5A676B] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm text-[#5A676B] leading-relaxed border-t border-[#182226]/6 pt-3">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </FadeIn>
      </section>
    </div>
  );
}
