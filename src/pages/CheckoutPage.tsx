import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  Tag,
  Truck,
} from 'lucide-react';
import { z } from 'zod';
import { trackPurchase } from '../lib/analytics';
import { setPageMeta } from '../lib/seo';
import { useCartStore } from '../store/cartStore';
import { useStoreConfig } from '../store/storeConfigStore';
import type { OrderResult } from '../types/store';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: () => void) => void;
    };
  }
}

const checkoutFormSchema = z.object({
  customerName: z.string().trim().min(2, 'Enter your full name'),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, '').slice(-10))
    .refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit Indian mobile number'),
  email: z.string().trim().email('Enter a valid email address'),
  addressLine: z.string().trim().min(8, 'Enter your complete house/flat no. and street address'),
  landmark: z.string().trim().optional(),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian pincode'),
  city: z.string().trim().min(2, 'Enter your city'),
  state: z.string().trim().min(2, 'Enter your state'),
});

interface SimulatedPaymentModalState {
  order: OrderResult;
  razorpayOrderId: string;
  amountPaise: number;
}

export function CheckoutPage() {
  const { items, clearCart } = useCartStore();
  const storeConfig = useStoreConfig((s) => s.config);
  const navigate = useNavigate();

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincodeNotice, setPincodeNotice] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'cod'>('online');

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number } | null>(null);
  const [couponFeedback, setCouponFeedback] = useState('');
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [simModal, setSimModal] = useState<SimulatedPaymentModalState | null>(null);
  const [simProcessing, setSimProcessing] = useState(false);

  useEffect(() => {
    setPageMeta('Checkout — Gharzy', 'Complete your Gharzy order with UPI, cards, netbanking, or Cash on Delivery.');
  }, []);

  // Auto-fill City & State when 6-digit pincode is entered
  useEffect(() => {
    if (!/^[1-9]\d{5}$/.test(pincode)) {
      setPincodeNotice('');
      return;
    }

    let cancelled = false;
    fetch('/api/pincode/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pincode }),
    })
      .then((res) => res.json())
      .then((data: { serviceable?: boolean; city?: string; state?: string; estimatedDays?: string }) => {
        if (cancelled) return;
        if (data.serviceable) {
          if (data.city) setCity(data.city);
          if (data.state) setStateName(data.state);
          setPincodeNotice(`Estimated delivery: ${data.estimatedDays}`);
        } else {
          setPincodeNotice('Courier service unavailable for this pincode.');
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [pincode]);

  const settings = storeConfig?.settings ?? {
    free_shipping_threshold: 499,
    shipping_fee: 49,
    cod_fee: 29,
  };

  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const discountAmount = appliedCoupon ? Math.min(appliedCoupon.discountAmount, subtotal) : 0;
  const afterDiscount = Math.max(0, subtotal - discountAmount);
  const shippingFee = afterDiscount >= settings.free_shipping_threshold ? 0 : settings.shipping_fee;
  const codFee = paymentMethod === 'cod' ? settings.cod_fee : 0;
  const grandTotal = afterDiscount + shippingFee + codFee;

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponFeedback('');
    if (!couponInput.trim()) return;

    setCheckingCoupon(true);
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: couponInput.trim().toUpperCase(),
          subtotal,
          phone,
        }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        code?: string;
        discountAmount?: number;
        message?: string;
      };
      if (!res.ok || !data.valid) {
        setAppliedCoupon(null);
        setCouponFeedback(data.message || 'Invalid coupon code.');
      } else {
        setAppliedCoupon({
          code: data.code || couponInput.trim().toUpperCase(),
          discountAmount: Number(data.discountAmount || 0),
        });
        setCouponFeedback(data.message || 'Coupon applied!');
      }
    } catch {
      setCouponFeedback('Could not validate coupon right now.');
    } finally {
      setCheckingCoupon(false);
    }
  };

  const finalizeOrderSuccess = (order: OrderResult) => {
    clearCart();
    trackPurchase(order.orderCode, order.totalAmount);
    navigate(`/order-success?orderCode=${encodeURIComponent(order.orderCode)}&phone=${encodeURIComponent(order.phone)}`, {
      state: { order },
    });
  };

  const handleSimulatedPayment = async (outcome: 'success' | 'fail') => {
    if (!simModal) return;
    setSimProcessing(true);
    setErrorMsg('');

    try {
      const simRes = await fetch('/api/payments/razorpay/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode: simModal.order.orderCode,
          razorpayOrderId: simModal.razorpayOrderId,
          outcome,
        }),
      });
      const simData = (await simRes.json()) as {
        status?: string;
        message?: string;
        razorpayOrderId?: string;
        razorpayPaymentId?: string;
        razorpaySignature?: string;
        error?: string;
      };

      if (outcome === 'fail') {
        setSimModal(null);
        setErrorMsg(
          simData.message || 'Payment failed in test simulation. Stock was restored—you can retry.'
        );
        return;
      }

      const verifyRes = await fetch('/api/payments/razorpay/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode: simModal.order.orderCode,
          razorpayOrderId: simData.razorpayOrderId,
          razorpayPaymentId: simData.razorpayPaymentId,
          razorpaySignature: simData.razorpaySignature,
        }),
      });
      const verifyData = (await verifyRes.json()) as { verified?: boolean; error?: string };
      if (!verifyRes.ok || !verifyData.verified) {
        setSimModal(null);
        setErrorMsg(verifyData.error || 'Payment verification failed.');
        return;
      }

      const paidOrder: OrderResult = {
        ...simModal.order,
        paymentStatus: 'paid',
        orderStatus: 'paid',
      };
      setSimModal(null);
      finalizeOrderSuccess(paidOrder);
    } catch {
      setSimModal(null);
      setErrorMsg('Unable to complete payment verification.');
    } finally {
      setSimProcessing(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (items.length === 0) {
      setErrorMsg('Your bag is empty.');
      return;
    }

    const validation = checkoutFormSchema.safeParse({
      customerName,
      phone,
      email,
      addressLine,
      landmark,
      pincode,
      city,
      state: stateName,
    });

    if (!validation.success) {
      setErrorMsg(validation.error.issues[0]?.message || 'Please check your shipping details.');
      return;
    }

    setSubmitting(true);
    try {
      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...validation.data,
          paymentMethod,
          couponCode: appliedCoupon?.code || '',
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        }),
      });
      const orderData = (await orderRes.json()) as { order?: OrderResult; error?: string };
      if (!orderRes.ok || !orderData.order) {
        setErrorMsg(orderData.error || 'Could not place order. Please review your cart.');
        setSubmitting(false);
        return;
      }

      const createdOrder = orderData.order;

      if (paymentMethod === 'cod') {
        finalizeOrderSuccess(createdOrder);
        return;
      }

      // Online payment via Razorpay
      const rzpCreateRes = await fetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderCode: createdOrder.orderCode }),
      });
      const rzpData = (await rzpCreateRes.json()) as {
        razorpayOrderId: string;
        amount: number;
        currency: string;
        keyId: string;
        mode: 'live_or_test_api' | 'simulated_preview';
        prefill: { name: string; email: string; contact: string };
        error?: string;
      };

      if (!rzpCreateRes.ok || !rzpData.razorpayOrderId) {
        await fetch('/api/payments/razorpay/fail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderCode: createdOrder.orderCode }),
        });
        setErrorMsg(rzpData.error || 'Could not initialize payment gateway.');
        setSubmitting(false);
        return;
      }

      if (rzpData.mode === 'simulated_preview') {
        setSimModal({
          order: createdOrder,
          razorpayOrderId: rzpData.razorpayOrderId,
          amountPaise: rzpData.amount,
        });
        setSubmitting(false);
        return;
      }

      if (!window.Razorpay) {
        await new Promise<void>((resolve) => {
          const existing = document.querySelector<HTMLScriptElement>(
            'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
          );
          if (existing) {
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => resolve(), { once: true });
            window.setTimeout(resolve, 3500);
            return;
          }
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.async = true;
          script.onload = () => resolve();
          script.onerror = () => resolve();
          document.head.appendChild(script);
          window.setTimeout(resolve, 3500);
        });
      }

      if (!window.Razorpay) {
        await fetch('/api/payments/razorpay/fail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderCode: createdOrder.orderCode }),
        });
        setErrorMsg('Razorpay checkout script could not load. Please disable script blockers or choose Cash on Delivery.');
        setSubmitting(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: rzpData.keyId,
        amount: rzpData.amount,
        currency: rzpData.currency,
        name: 'Gharzy',
        description: `Order ${createdOrder.orderCode}`,
        order_id: rzpData.razorpayOrderId,
        prefill: rzpData.prefill,
        retry: { enabled: false },
        theme: { color: '#0F4C5C' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch('/api/payments/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderCode: createdOrder.orderCode,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            const verifyData = (await verifyRes.json().catch(() => ({}))) as {
              verified?: boolean;
              error?: string;
            };
            if (verifyRes.ok && verifyData.verified) {
              finalizeOrderSuccess({
                ...createdOrder,
                paymentStatus: 'paid',
                orderStatus: 'paid',
              });
            } else {
              setErrorMsg(
                verifyData.error ||
                  'Payment was not confirmed by Razorpay. No order was confirmed.'
              );
              setSubmitting(false);
            }
          } catch {
            setErrorMsg('Unable to verify payment status. Check Track Order before retrying.');
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: async () => {
            try {
              const statusRes = await fetch('/api/payments/razorpay/check-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderCode: createdOrder.orderCode }),
              });
              const statusData = (await statusRes.json().catch(() => ({}))) as {
                paid?: boolean;
              };
              if (statusRes.ok && statusData.paid) {
                finalizeOrderSuccess({
                  ...createdOrder,
                  paymentStatus: 'paid',
                  orderStatus: 'paid',
                });
                return;
              }
            } catch {
              await fetch('/api/payments/razorpay/fail', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderCode: createdOrder.orderCode }),
              }).catch(() => {});
            }
            setErrorMsg('Payment was not completed in the payment app. Your order was not confirmed.');
            setSubmitting(false);
          },
        },
      });

      rzp.on('payment.failed', async () => {
        await fetch('/api/payments/razorpay/fail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderCode: createdOrder.orderCode }),
        });
        setErrorMsg('Payment failed. Please retry or choose Cash on Delivery.');
        setSubmitting(false);
      });

      rzp.open();
    } catch {
      setErrorMsg('Network error while placing your order. Please try again.');
      setSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#182226]">Nothing to Check Out</h1>
        <p className="text-sm text-[#5A676B] mt-2">Add products to your bag before checking out.</p>
        <Link
          to="/shop"
          className="mt-6 inline-flex px-6 py-3 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold"
        >
          Go to Shop
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#182226]">Guest Checkout</h1>
          <p className="text-sm text-[#5A676B] mt-1">
            No account needed — enter your delivery address and choose UPI/Cards or COD.
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-[#0F4C5C]">
          <Lock className="w-4 h-4" />
          Encrypted Checkout
        </div>
      </div>

      {errorMsg && (
        <div className="mb-6 bg-[#E86A50]/10 border border-[#E86A50]/40 text-[#182226] rounded-xl p-4 flex items-start gap-3 text-sm">
          <AlertCircle className="w-5 h-5 text-[#E86A50] shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Shipping & Payment */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white rounded-xl border border-[#182226]/8 p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#182226]">
              1. Contact & Delivery Address
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5A676B] mb-1">Full Name *</label>
                <input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Aarav Mehta"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Mobile Number (10-digit) *
                </label>
                <div className="flex">
                  <span className="inline-flex items-center px-3 text-sm text-[#5A676B] bg-[#F3EFEA] border border-r-0 border-[#182226]/15 rounded-l-lg tabular-nums">
                    +91
                  </span>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    placeholder="9876543210"
                    className="w-full px-3.5 py-2.5 text-sm rounded-r-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">Email Address *</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aarav@example.com"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Flat / House No., Building, Street *
                </label>
                <input
                  required
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="B-402, Green Park Residency, MG Road"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">
                  Landmark (Optional)
                </label>
                <input
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="Near Metro Gate 2"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">Pincode *</label>
                <input
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                  placeholder="560038"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                />
                {pincodeNotice && (
                  <p className="text-[11px] text-[#0F4C5C] font-medium mt-1">{pincodeNotice}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">City *</label>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bengaluru"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">State *</label>
                <input
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  placeholder="Karnataka"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>
            </div>
          </section>

          <section className="bg-white rounded-xl border border-[#182226]/8 p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#182226]">
              2. Payment Method
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => setPaymentMethod('online')}
                className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer ${
                  paymentMethod === 'online'
                    ? 'border-[#0F4C5C] bg-[#0F4C5C]/5'
                    : 'border-[#182226]/10 bg-[#FAF8F5]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <CreditCard className="w-5 h-5 text-[#0F4C5C]" />
                  <span className="text-[11px] font-bold text-[#0F4C5C]">₹0 Extra Fee</span>
                </div>
                <p className="font-display text-sm font-semibold text-[#182226] mt-2.5">
                  UPI / Cards / Netbanking
                </p>
                <p className="text-xs text-[#5A676B] mt-0.5">
                  Instant Razorpay checkout (GPay, PhonePe, Paytm, Visa/RuPay)
                </p>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('cod')}
                className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer ${
                  paymentMethod === 'cod'
                    ? 'border-[#0F4C5C] bg-[#0F4C5C]/5'
                    : 'border-[#182226]/10 bg-[#FAF8F5]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Banknote className="w-5 h-5 text-[#E86A50]" />
                  <span className="text-[11px] font-semibold text-[#5A676B] tabular-nums">
                    +₹{settings.cod_fee} COD Fee
                  </span>
                </div>
                <p className="font-display text-sm font-semibold text-[#182226] mt-2.5">
                  Cash on Delivery (COD)
                </p>
                <p className="text-xs text-[#5A676B] mt-0.5">
                  Pay in cash or UPI to the courier partner upon delivery
                </p>
              </button>
            </div>
            {paymentMethod === 'online' && storeConfig?.razorpayTestMode && (
              <p className="text-xs text-[#9A422E] bg-[#E86A50]/10 border border-[#E86A50]/30 rounded-lg px-3 py-2">
                Razorpay <strong>Test Mode</strong> keys are active—UPI/bank apps run in Razorpay sandbox simulation without debiting real money. Switch to Live keys (`rzp_live_`) for real customer payments.
              </p>
            )}
          </section>
        </div>

        {/* Right Column: Order Summary & Coupon */}
        <aside className="lg:col-span-5 bg-white rounded-xl border border-[#182226]/8 p-6 space-y-5 lg:sticky lg:top-24">
          <h2 className="font-display text-lg font-semibold text-[#182226]">Order Summary</h2>

          <div className="space-y-3 max-h-60 overflow-y-auto pr-1 border-b border-[#182226]/10 pb-4">
            {items.map((item) => (
              <div key={item.productId} className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-[#182226] truncate">{item.name}</p>
                  <p className="text-xs text-[#5A676B] tabular-nums">
                    Qty {item.quantity} × ₹{item.price}
                  </p>
                </div>
                <span className="font-semibold text-[#182226] tabular-nums shrink-0">
                  ₹{item.price * item.quantity}
                </span>
              </div>
            ))}
          </div>

          {/* Coupon Input */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#182226] mb-1.5">
              <Tag className="w-3.5 h-3.5 text-[#0F4C5C]" />
              Have a Coupon Code?
            </label>
            <div className="flex gap-2">
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Try FIRST50"
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] uppercase"
              />
              <button
                type="button"
                disabled={checkingCoupon}
                onClick={handleApplyCoupon}
                className="px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold hover:bg-[#0B3A47] cursor-pointer whitespace-nowrap"
              >
                {checkingCoupon ? 'Applying...' : 'Apply'}
              </button>
            </div>
            {couponFeedback && (
              <p
                className={`text-xs mt-1.5 font-medium ${
                  appliedCoupon ? 'text-[#0F4C5C]' : 'text-[#D4583E]'
                }`}
              >
                {couponFeedback}
              </p>
            )}
          </div>

          {/* Totals */}
          <div className="space-y-2 text-sm border-t border-[#182226]/10 pt-4 tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#5A676B]">Items Subtotal</span>
              <span className="font-medium">₹{subtotal}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-[#0F4C5C]">
                <span>Coupon ({appliedCoupon?.code})</span>
                <span className="font-semibold">-₹{discountAmount}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#5A676B]">Shipping</span>
              <span className="font-medium">
                {shippingFee === 0 ? 'Free' : `₹${shippingFee}`}
              </span>
            </div>
            {codFee > 0 && (
              <div className="flex justify-between">
                <span className="text-[#5A676B]">COD Handling Fee</span>
                <span className="font-medium">₹{codFee}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-3 border-t border-[#182226]/10">
              <span className="font-semibold text-[#182226]">Total Payable</span>
              <span className="font-display text-2xl font-bold text-[#182226]">₹{grandTotal}</span>
            </div>
            <p className="text-[11px] text-[#5A676B]">Inclusive of all applicable taxes</p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-lg bg-[#E86A50] text-white text-sm font-semibold hover:bg-[#D4583E] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting
              ? 'Processing Order...'
              : paymentMethod === 'cod'
              ? `Place COD Order · ₹${grandTotal}`
              : `Pay Securely · ₹${grandTotal}`}
          </button>

          <div className="flex items-center justify-center gap-4 text-[11px] text-[#5A676B] pt-1">
            <span className="inline-flex items-center gap-1">
              <Truck className="w-3.5 h-3.5 text-[#0F4C5C]" />
              24h Dispatch
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F4C5C]" />
              Server-Verified Pricing
            </span>
          </div>
        </aside>
      </form>

      {/* Razorpay Preview Simulator Modal (shown only when RAZORPAY_KEY_ID is not configured) */}
      {simModal && (
        <div className="fixed inset-0 z-50 bg-[#182226]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-[#182226]/10 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#182226]/10 pb-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F4C5C]">
                  Razorpay Test Mode
                </p>
                <h3 className="font-display text-lg font-bold text-[#182226]">
                  Complete Payment for {simModal.order.orderCode}
                </h3>
              </div>
              <span className="font-display text-xl font-bold text-[#182226] tabular-nums">
                ₹{Math.round(simModal.amountPaise / 100)}
              </span>
            </div>

            <p className="text-sm text-[#5A676B] leading-relaxed">
              Live Razorpay keys are not set in `.env` yet. Use this built-in test simulator to verify Gharzy’s end-to-end HMAC signature verification and stock restoration.
            </p>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={simProcessing}
                onClick={() => handleSimulatedPayment('success')}
                className="w-full py-3 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {simProcessing ? 'Verifying Signature...' : 'Simulate Successful UPI / Card Payment'}
              </button>

              <button
                type="button"
                disabled={simProcessing}
                onClick={() => handleSimulatedPayment('fail')}
                className="w-full py-2.5 rounded-lg border border-[#E86A50]/40 text-[#D4583E] text-sm font-semibold hover:bg-[#E86A50]/8 cursor-pointer"
              >
                Simulate Failed / Cancelled Payment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
