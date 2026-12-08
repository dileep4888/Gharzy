import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Check,
  ChevronRight,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  ZoomIn,
} from 'lucide-react';
import { ProductImageFrame } from '../components/ProductImageFrame';
import { trackAddToCart } from '../lib/analytics';
import { setPageMeta, setProductJsonLd } from '../lib/seo';
import { useCartStore } from '../store/cartStore';
import type { Product } from '../types/store';

interface PincodeResponse {
  valid: boolean;
  serviceable: boolean;
  pincode: string;
  city: string;
  state: string;
  codAvailable: boolean;
  estimatedDays: string;
}

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const addItem = useCartStore((s) => s.addItem);

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomActive, setZoomActive] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState('50% 50%');
  const [quantity, setQuantity] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  // Pincode checker state
  const [pincode, setPincode] = useState('');
  const [pincodeResult, setPincodeResult] = useState<PincodeResponse | null>(null);
  const [pincodeError, setPincodeError] = useState('');
  const [checkingPincode, setCheckingPincode] = useState(false);

  // Review form state
  const [reviewName, setReviewName] = useState('');
  const [reviewCity, setReviewCity] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadProduct = async () => {
    if (!slug) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(slug)}`);
      const data = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !data.product) {
        setError(data.error || 'Product not found.');
        setProduct(null);
      } else {
        setProduct(data.product);
        setActiveImageIdx(0);
        setQuantity(1);
        setPageMeta(
          `${data.product.name} — ₹${data.product.price} | Gharzy`,
          data.product.short_description
        );
        setProductJsonLd(data.product);
      }
    } catch {
      setError('Unable to load product details right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProduct();
    return () => setProductJsonLd(null);
  }, [slug]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setZoomOrigin(`${x}% ${y}%`);
  };

  const handleAddToCart = () => {
    if (!product || product.stock <= 0) return;
    addItem(product, quantity, true);
    trackAddToCart(product.name, product.price);
    setAddedFeedback(true);
    window.setTimeout(() => setAddedFeedback(false), 1400);
  };

  const handleBuyNow = () => {
    if (!product || product.stock <= 0) return;
    addItem(product, quantity, false);
    trackAddToCart(product.name, product.price);
    navigate('/checkout');
  };

  const handleCheckPincode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPincodeError('');
    setPincodeResult(null);
    if (!/^[1-9]\d{5}$/.test(pincode.trim())) {
      setPincodeError('Enter a valid 6-digit Indian pincode.');
      return;
    }
    setCheckingPincode(true);
    try {
      const res = await fetch('/api/pincode/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pincode: pincode.trim() }),
      });
      const data = (await res.json()) as PincodeResponse & { error?: string };
      if (!res.ok) {
        setPincodeError(data.error || 'Could not verify pincode.');
      } else {
        setPincodeResult(data);
      }
    } catch {
      setPincodeError('Could not verify pincode right now.');
    } finally {
      setCheckingPincode(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setReviewMsg('');
    setSubmittingReview(true);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(product.slug)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: reviewName,
          city: reviewCity,
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setReviewMsg(data.error || 'Could not submit review.');
      } else {
        setReviewMsg(data.message || 'Review added.');
        setReviewName('');
        setReviewCity('');
        setReviewComment('');
        void loadProduct();
      }
    } catch {
      setReviewMsg('Unable to submit review right now.');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-6 aspect-square bg-white rounded-2xl animate-pulse" />
        <div className="lg:col-span-6 space-y-4">
          <div className="h-8 w-2/3 bg-white rounded animate-pulse" />
          <div className="h-6 w-1/3 bg-white rounded animate-pulse" />
          <div className="h-32 w-full bg-white rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#182226]">Product Not Found</h1>
        <p className="text-sm text-[#5A676B] mt-2">{error}</p>
        <Link
          to="/shop"
          className="mt-6 inline-flex px-5 py-2.5 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold"
        >
          Return to Shop
        </Link>
      </div>
    );
  }

  const images = product.images.length > 0 ? product.images : [];
  const activeImage = images[activeImageIdx] || images[0];
  const hasDiscount = product.mrp > product.price && product.discount_percent > 0;
  const isOutOfStock = product.stock <= 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-24 md:pb-12">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#5A676B] mb-6">
        <Link to="/" className="hover:text-[#0F4C5C]">Home</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <Link to="/shop" className="hover:text-[#0F4C5C]">Shop</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-[#182226] font-medium truncate">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Sticky Left Gallery */}
        <div className="lg:col-span-6 lg:sticky lg:top-24 space-y-3">
          <div
            onMouseEnter={() => setZoomActive(true)}
            onMouseLeave={() => setZoomActive(false)}
            onMouseMove={handleMouseMove}
            onClick={() => setZoomActive((z) => !z)}
            className="relative aspect-square rounded-2xl overflow-hidden bg-[#FAF8F5] border border-[#182226]/8 cursor-zoom-in"
          >
            <div
              className="w-full h-full transition-transform duration-200"
              style={{
                transform: zoomActive ? 'scale(1.65)' : 'scale(1)',
                transformOrigin: zoomOrigin,
              }}
            >
              <ProductImageFrame
                src={activeImage?.url || ''}
                alt={activeImage?.alt_text || product.name}
                fit={product.display_options?.image_fit || 'smart'}
                insetPadding={product.display_options?.image_padding ?? 0}
                priority
              />
            </div>
            <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 bg-white/90 text-[#182226] text-[11px] font-medium px-2.5 py-1 rounded-md border border-[#182226]/10 pointer-events-none">
              <ZoomIn className="w-3.5 h-3.5" />
              Hover or tap to zoom
            </span>
          </div>

          {images.length > 1 && (
            <div className="grid grid-cols-5 gap-2.5">
              {images.map((img, idx) => (
                <button
                  key={img.id || idx}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`aspect-square rounded-xl overflow-hidden bg-[#FAF8F5] border-2 transition-all cursor-pointer ${
                    idx === activeImageIdx
                      ? 'border-[#0F4C5C]'
                      : 'border-transparent hover:border-[#182226]/20'
                  }`}
                >
                  <ProductImageFrame
                    src={img.url}
                    alt={img.alt_text}
                    fit={product.display_options?.image_fit || 'smart'}
                    insetPadding={product.display_options?.image_padding ?? 0}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Contiguous Right Purchase Module */}
        <div className="lg:col-span-6 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#5A676B] mb-2">
              <span className="uppercase tracking-wider font-semibold text-[#0F4C5C]">
                {product.category}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-[#182226] tabular-nums">
                <Star className="w-3.5 h-3.5 fill-[#E86A50] text-[#E86A50]" />
                {product.rating.toFixed(1)} ({product.reviews?.length || 0} reviews)
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#182226] leading-tight">
              {product.name}
            </h1>

            <p className="text-sm sm:text-base text-[#5A676B] mt-2.5 leading-relaxed">
              {product.short_description}
            </p>
          </div>

          {/* Pricing Block */}
          <div className="bg-white rounded-xl border border-[#182226]/8 p-5 space-y-2">
            <div className="flex flex-wrap items-baseline gap-3 tabular-nums">
              <span className="font-display text-3xl font-bold text-[#182226]">
                ₹{product.price}
              </span>
              {hasDiscount && (
                <>
                  <span className="text-base text-[#5A676B] line-through">MRP ₹{product.mrp}</span>
                  <span className="text-xs font-bold uppercase tracking-wide bg-[#E86A50] text-white px-2 py-0.5 rounded">
                    Save {product.discount_percent}%
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-[#5A676B]">MRP inclusive of all taxes</p>
            <p
              className={`text-xs font-semibold pt-1 ${
                isOutOfStock
                  ? 'text-[#E86A50]'
                  : product.stock <= 8
                  ? 'text-[#D4583E]'
                  : 'text-[#0F4C5C]'
              }`}
            >
              {isOutOfStock
                ? 'Currently out of stock'
                : product.stock <= 8
                ? `Hurry — only ${product.stock} left in stock`
                : 'In stock — Ready to dispatch within 24 hours'}
            </p>
          </div>

          {/* Quantity + CTA Row */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center border border-[#182226]/15 rounded-lg bg-white min-h-[44px]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={isOutOfStock || quantity <= 1}
                  aria-label="Decrease quantity"
                  className="px-3.5 py-2.5 text-[#182226] hover:bg-[#F3EFEA] rounded-l-lg disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-semibold tabular-nums">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                  disabled={isOutOfStock || quantity >= product.stock}
                  aria-label="Increase quantity"
                  className="px-3.5 py-2.5 text-[#182226] hover:bg-[#F3EFEA] rounded-r-lg disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleAddToCart}
                className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] disabled:bg-[#5A676B]/40 disabled:cursor-not-allowed transition-colors cursor-pointer min-h-[44px]"
              >
                {addedFeedback ? (
                  <>
                    <Check className="w-4 h-4" />
                    Added to Bag
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleBuyNow}
                className="flex-1 min-w-[140px] inline-flex items-center justify-center px-5 py-3 rounded-lg bg-[#E86A50] text-white text-sm font-semibold hover:bg-[#D4583E] disabled:bg-[#5A676B]/40 disabled:cursor-not-allowed transition-colors cursor-pointer min-h-[44px]"
              >
                Buy Now
              </button>
            </div>
          </div>

          {/* Delivery Pincode Checker */}
          <div className="bg-white rounded-xl border border-[#182226]/8 p-5">
            <label
              htmlFor="pincode-input"
              className="flex items-center gap-2 text-sm font-semibold text-[#182226] mb-2.5"
            >
              <MapPin className="w-4 h-4 text-[#0F4C5C]" />
              Check Delivery & COD Availability
            </label>
            <form onSubmit={handleCheckPincode} className="flex gap-2">
              <input
                id="pincode-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter 6-digit pincode (e.g. 560038)"
                className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] focus:outline-none focus:border-[#0F4C5C] tabular-nums"
              />
              <button
                type="submit"
                disabled={checkingPincode}
                className="px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold hover:bg-[#0B3A47] transition-colors cursor-pointer whitespace-nowrap"
              >
                {checkingPincode ? 'Checking...' : 'Check'}
              </button>
            </form>
            {pincodeError && <p className="text-xs text-[#D4583E] mt-2">{pincodeError}</p>}
            {pincodeResult && (
              <div className="mt-3 text-xs space-y-1 text-[#182226]">
                {pincodeResult.serviceable ? (
                  <>
                    <p className="font-semibold text-[#0F4C5C] flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5" />
                      Delivering to {pincodeResult.city}, {pincodeResult.state} in{' '}
                      {pincodeResult.estimatedDays}
                    </p>
                    <p className="text-[#5A676B]">
                      {pincodeResult.codAvailable
                        ? 'Cash on Delivery & Online UPI/Cards available'
                        : 'Prepaid orders only for this pincode'}
                    </p>
                  </>
                ) : (
                  <p className="text-[#D4583E] font-medium">
                    Courier delivery is currently unavailable for {pincodeResult.pincode}.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Features & Details */}
          <div className="space-y-4 pt-2 border-t border-[#182226]/10">
            <h2 className="font-display text-lg font-semibold text-[#182226]">Key Highlights</h2>
            <ul
              className={`space-y-2 text-sm text-[#374347] ${
                product.display_options?.highlights_indent === 2
                  ? 'pl-8'
                  : product.display_options?.highlights_indent === 1
                  ? 'pl-4'
                  : 'pl-0'
              }`}
            >
              {product.features.map((feat, idx) => {
                const isIndented = /^(\s{2,}|\t|↳\s*)/.test(feat);
                const label = feat.replace(/^(\s+|↳\s*)/, '');
                return (
                  <li
                    key={`${idx}-${label}`}
                    className={`flex items-start gap-2.5 ${isIndented ? 'ml-6 text-[#5A676B]' : ''}`}
                  >
                    {isIndented ? (
                      <span className="w-4 text-center text-[#0F4C5C] font-bold shrink-0">↳</span>
                    ) : (
                      <Check className="w-4 h-4 text-[#0F4C5C] shrink-0 mt-0.5" />
                    )}
                    <span>{label}</span>
                  </li>
                );
              })}
            </ul>
            <p
              className={`text-sm text-[#5A676B] leading-relaxed pt-2 whitespace-pre-wrap ${
                product.display_options?.description_align === 'justify'
                  ? 'text-justify'
                  : product.display_options?.description_align === 'center'
                  ? 'text-center'
                  : 'text-left'
              } ${
                product.display_options?.description_indent === 'first-line'
                  ? 'indent-8'
                  : product.display_options?.description_indent === 'block'
                  ? 'pl-4 border-l-2 border-[#0F4C5C]/25'
                  : ''
              }`}
            >
              {product.long_description}
            </p>
          </div>

          {/* Mandatory Indian E-Commerce Pack & Compliance Info */}
          <div className="bg-[#F3EFEA] rounded-xl p-5 space-y-2 text-xs text-[#374347]">
            <div className="flex items-center gap-1.5 font-semibold text-[#182226] text-sm mb-2">
              <ShieldCheck className="w-4 h-4 text-[#0F4C5C]" />
              Product Information & Origin
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <span className="text-[#5A676B]">Country of Origin: </span>
                <span className="font-semibold text-[#182226]">{product.country_of_origin}</span>
              </div>
              <div>
                <span className="text-[#5A676B]">Tax Note: </span>
                <span className="font-semibold text-[#182226]">MRP inclusive of all taxes</span>
              </div>
            </div>
            <div>
              <span className="text-[#5A676B]">Brand / Packer / Manufacturer: </span>
              <span className="font-semibold text-[#182226]">{product.manufacturer}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Customer Reviews + Write a Review */}
      <section className="mt-14 pt-10 border-t border-[#182226]/10 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#182226]">
            Customer Reviews ({product.reviews?.length || 0})
          </h2>

          {product.reviews && product.reviews.length > 0 ? (
            <div className="space-y-4">
              {product.reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="bg-white rounded-xl border border-[#182226]/8 p-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1 text-[#E86A50]">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                    <span className="text-xs text-[#5A676B]">
                      {rev.verified_purchase ? 'Verified Buyer' : 'Customer Review'}
                    </span>
                  </div>
                  <p className="text-sm text-[#182226] mt-2.5 leading-relaxed">{rev.comment}</p>
                  <p className="text-xs text-[#5A676B] mt-3">
                    <span className="font-semibold text-[#182226]">{rev.author_name}</span> · {rev.city}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#5A676B]">Be the first to review {product.name}.</p>
          )}
        </div>

        <div className="lg:col-span-5">
          <form
            onSubmit={handleReviewSubmit}
            className="bg-white rounded-xl border border-[#182226]/8 p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-[#182226]">Write a Review</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">Your Name</label>
                <input
                  required
                  value={reviewName}
                  onChange={(e) => setReviewName(e.target.value)}
                  placeholder="Priya Verma"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">City</label>
                <input
                  required
                  value={reviewCity}
                  onChange={(e) => setReviewCity(e.target.value)}
                  placeholder="Pune"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A676B] mb-1">Rating</label>
              <select
                value={reviewRating}
                onChange={(e) => setReviewRating(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
              >
                <option value={5}>5 Stars — Loved it</option>
                <option value={4}>4 Stars — Works well</option>
                <option value={3}>3 Stars — Decent</option>
                <option value={2}>2 Stars — Could be better</option>
                <option value={1}>1 Star — Disappointed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A676B] mb-1">Your Experience</label>
              <textarea
                required
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share how you use this product at home..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
              />
            </div>
            <button
              type="submit"
              disabled={submittingReview}
              className="w-full py-2.5 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] transition-colors cursor-pointer"
            >
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </button>
            {reviewMsg && <p className="text-xs text-[#0F4C5C] font-medium">{reviewMsg}</p>}
          </form>
        </div>
      </section>

      {/* Mobile Sticky Bottom Add-to-Cart Bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[#182226]/10 px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg">
        <div className="tabular-nums">
          <p className="text-base font-bold text-[#182226]">₹{product.price}</p>
          {hasDiscount && (
            <p className="text-[11px] text-[#5A676B] line-through">MRP ₹{product.mrp}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={handleAddToCart}
            className="px-4 py-2.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold whitespace-nowrap min-h-[40px]"
          >
            {isOutOfStock ? 'Sold Out' : addedFeedback ? 'Added' : 'Add to Cart'}
          </button>
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={handleBuyNow}
            className="px-4 py-2.5 rounded-lg bg-[#E86A50] text-white text-xs font-semibold whitespace-nowrap min-h-[40px]"
          >
            Buy Now
          </button>
        </div>
      </div>
    </div>
  );
}
