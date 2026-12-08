import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, MapPin, PackageCheck } from 'lucide-react';
import { setPageMeta } from '../lib/seo';
import type { OrderResult, TrackedOrder } from '../types/store';

export function OrderSuccessPage() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const stateOrder = (location.state as { order?: OrderResult } | null)?.order || null;

  const orderCodeParam = searchParams.get('orderCode') || stateOrder?.orderCode || '';
  const phoneParam = searchParams.get('phone') || stateOrder?.phone || '';

  const [fetchedOrder, setFetchedOrder] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(!stateOrder && Boolean(orderCodeParam && phoneParam));

  useEffect(() => {
    setPageMeta(`Order Confirmed ${orderCodeParam} — Gharzy`, 'Your Gharzy order confirmation and receipt.');
    if (stateOrder || !orderCodeParam || !phoneParam) return;

    fetch(
      `/api/orders/track?orderId=${encodeURIComponent(orderCodeParam)}&phone=${encodeURIComponent(phoneParam)}`
    )
      .then((res) => res.json())
      .then((data: { order?: TrackedOrder }) => {
        if (data.order) setFetchedOrder(data.order);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [stateOrder, orderCodeParam, phoneParam]);

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center text-sm text-[#5A676B]">
        Loading your order receipt...
      </div>
    );
  }

  const displayCode = stateOrder?.orderCode || fetchedOrder?.orderCode || orderCodeParam;
  const displayName = stateOrder?.customerName || fetchedOrder?.customerName || 'Customer';
  const totalAmount = stateOrder?.totalAmount ?? fetchedOrder?.totalAmount ?? 0;
  const paymentMethod = stateOrder?.paymentMethod ?? fetchedOrder?.paymentMethod ?? 'cod';
  const paymentStatus = stateOrder?.paymentStatus ?? fetchedOrder?.paymentStatus ?? 'pending';
  const isUnpaidOnline = paymentMethod === 'online' && paymentStatus !== 'paid';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
      <div className="bg-white rounded-2xl border border-[#182226]/10 p-6 sm:p-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-[#182226]/10 pb-6">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${
              isUnpaidOnline
                ? 'bg-[#E86A50]/15 text-[#D4583E]'
                : 'bg-[#0F4C5C]/10 text-[#0F4C5C]'
            }`}
          >
            {isUnpaidOnline ? (
              <AlertCircle className="w-8 h-8" />
            ) : (
              <CheckCircle2 className="w-8 h-8" />
            )}
          </div>
          <div>
            <p
              className={`text-xs font-semibold uppercase tracking-wider ${
                isUnpaidOnline ? 'text-[#D4583E]' : 'text-[#0F4C5C]'
              }`}
            >
              {isUnpaidOnline ? 'Payment Not Completed' : 'Order Confirmed'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#182226]">
              {isUnpaidOnline ? `Order ${displayCode} is awaiting payment` : `Thank you, ${displayName}!`}
            </h1>
            <p className="text-sm text-[#5A676B] mt-1">
              Order ID:{' '}
              <span className="font-mono-num font-bold text-[#182226]">{displayCode}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="bg-[#FAF8F5] rounded-xl p-4 border border-[#182226]/8">
            <p className="text-xs font-semibold text-[#5A676B] uppercase tracking-wider mb-1">
              Payment Summary
            </p>
            <p className="font-semibold text-[#182226]">
              {paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online Payment (Razorpay)'}
            </p>
            <p className="text-xs text-[#5A676B] mt-0.5 capitalize">
              Status: {paymentStatus} · Total ₹{totalAmount}
            </p>
          </div>

          <div className="bg-[#FAF8F5] rounded-xl p-4 border border-[#182226]/8">
            <p className="text-xs font-semibold text-[#5A676B] uppercase tracking-wider mb-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#0F4C5C]" />
              Delivery Destination
            </p>
            {stateOrder ? (
              <p className="text-xs text-[#182226] leading-relaxed">
                {stateOrder.addressLine}, {stateOrder.city}, {stateOrder.state} - {stateOrder.pincode}
              </p>
            ) : fetchedOrder ? (
              <p className="text-xs text-[#182226] leading-relaxed">
                {fetchedOrder.city}, {fetchedOrder.state} - {fetchedOrder.pincode}
              </p>
            ) : (
              <p className="text-xs text-[#5A676B]">Confirmed address saved with your order.</p>
            )}
          </div>
        </div>

        {(stateOrder?.items || fetchedOrder?.items) && (
          <div className="border-t border-[#182226]/10 pt-5 space-y-2.5 text-sm">
            <p className="font-display font-semibold text-[#182226] mb-2">Items Ordered</p>
            {stateOrder
              ? stateOrder.items.map((item, i) => (
                  <div key={i} className="flex justify-between tabular-nums">
                    <span className="text-[#374347]">
                      {item.productName} × {item.quantity}
                    </span>
                    <span className="font-semibold">₹{item.lineTotal}</span>
                  </div>
                ))
              : fetchedOrder?.items.map((item, i) => (
                  <div key={i} className="flex justify-between tabular-nums">
                    <span className="text-[#374347]">
                      {item.product_name} × {item.quantity}
                    </span>
                    <span className="font-semibold">₹{item.line_total}</span>
                  </div>
                ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#182226]/10">
          <Link
            to={`/track?orderId=${encodeURIComponent(displayCode)}&phone=${encodeURIComponent(phoneParam)}`}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] transition-colors"
          >
            <PackageCheck className="w-4 h-4" />
            Track Order Status
          </Link>
          <Link
            to="/shop"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg border border-[#182226]/15 text-sm font-semibold text-[#182226] hover:bg-[#F3EFEA] transition-colors"
          >
            Continue Shopping
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
