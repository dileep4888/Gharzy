import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, Package, Search, Truck, XCircle } from 'lucide-react';
import { setPageMeta } from '../lib/seo';
import type { TrackedOrder } from '../types/store';

const PIPELINE_STEPS = [
  { key: 'confirmed', label: 'Order Confirmed' },
  { key: 'shipped', label: 'Dispatched' },
  { key: 'delivered', label: 'Delivered' },
];

export function TrackOrderPage() {
  const [searchParams] = useSearchParams();
  const [orderId, setOrderId] = useState(searchParams.get('orderId') || '');
  const [phone, setPhone] = useState(searchParams.get('phone') || '');
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runLookup = async (id: string, ph: string) => {
    setError('');
    setOrder(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/api/orders/track?orderId=${encodeURIComponent(id.trim())}&phone=${encodeURIComponent(ph.trim())}`
      );
      const data = (await res.json()) as { order?: TrackedOrder; error?: string };
      if (!res.ok || !data.order) {
        setError(data.error || 'No matching order found.');
      } else {
        setOrder(data.order);
      }
    } catch {
      setError('Unable to fetch order status right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPageMeta('Track Order — Gharzy', 'Track your Gharzy order status using your Order ID and mobile number.');
    const qId = searchParams.get('orderId');
    const qPh = searchParams.get('phone');
    if (qId && qPh) {
      void runLookup(qId, qPh);
    }
  }, [searchParams]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(orderId, phone);
  };

  const getStepIndex = (status: string) => {
    if (status === 'delivered') return 2;
    if (status === 'shipped') return 1;
    if (status === 'confirmed' || status === 'paid') return 0;
    return -1;
  };

  const activeStep = order ? getStepIndex(order.orderStatus) : -1;
  const isTerminalNegative =
    order?.orderStatus === 'cancelled' || order?.orderStatus === 'returned';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
      <div className="text-center mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E86A50]">
          Live Order Lookup
        </p>
        <h1 className="font-display text-3xl font-bold text-[#182226] mt-1">Track Your Order</h1>
        <p className="text-sm text-[#5A676B] mt-2">
          Enter your Gharzy Order ID (e.g. GHZ-123456AB) and 10-digit mobile number.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-[#182226]/8 p-6 grid grid-cols-1 sm:grid-cols-12 gap-3"
      >
        <div className="sm:col-span-5">
          <label className="block text-xs font-medium text-[#5A676B] mb-1">Order ID</label>
          <input
            required
            value={orderId}
            onChange={(e) => setOrderId(e.target.value.toUpperCase())}
            placeholder="GHZ-123456AB"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] font-mono-num uppercase"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="block text-xs font-medium text-[#5A676B] mb-1">Mobile Number</label>
          <input
            required
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
            placeholder="9876543210"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
          />
        </div>
        <div className="sm:col-span-3 flex items-end">
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] inline-flex items-center justify-center gap-2 cursor-pointer min-h-[42px]"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Searching...' : 'Track'}
          </button>
        </div>
      </form>

      {error && (
        <div className="mt-6 bg-[#E86A50]/10 border border-[#E86A50]/30 text-[#182226] rounded-xl p-4 text-sm text-center">
          {error}
        </div>
      )}

      {order && (
        <div className="mt-8 bg-white rounded-2xl border border-[#182226]/8 p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#182226]/10 pb-4">
            <div>
              <p className="text-xs text-[#5A676B]">Order Code</p>
              <p className="font-mono-num text-lg font-bold text-[#182226]">{order.orderCode}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#5A676B]">Current Status</p>
              <p className="text-sm font-bold uppercase tracking-wide text-[#0F4C5C]">
                {order.orderStatus}
              </p>
            </div>
          </div>

          {isTerminalNegative ? (
            <div className="bg-[#F3EFEA] rounded-xl p-4 flex items-center gap-3 text-sm text-[#182226]">
              <XCircle className="w-5 h-5 text-[#E86A50] shrink-0" />
              <span>
                This order is marked as <strong className="capitalize">{order.orderStatus}</strong>. Contact support on WhatsApp if you need assistance.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              {PIPELINE_STEPS.map((step, idx) => {
                const done = idx <= activeStep;
                const Icon = idx === 0 ? Clock : idx === 1 ? Truck : CheckCircle2;
                return (
                  <div
                    key={step.key}
                    className={`p-4 rounded-xl border ${
                      done
                        ? 'bg-[#0F4C5C]/8 border-[#0F4C5C]/30 text-[#0F4C5C]'
                        : 'bg-[#FAF8F5] border-[#182226]/8 text-[#5A676B]'
                    }`}
                  >
                    <Icon className="w-5 h-5 mb-2" />
                    <p className="text-xs font-semibold">{step.label}</p>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2.5 text-sm border-t border-[#182226]/10 pt-4">
            <div className="flex items-center gap-2 font-semibold text-[#182226] mb-1">
              <Package className="w-4 h-4 text-[#0F4C5C]" />
              Items & Totals
            </div>
            {order.items.map((item, i) => (
              <div key={i} className="flex justify-between tabular-nums">
                <span className="text-[#374347]">
                  {item.product_name} × {item.quantity}
                </span>
                <span className="font-medium">₹{item.line_total}</span>
              </div>
            ))}
            <div className="flex justify-between pt-3 border-t border-[#182226]/10 font-bold tabular-nums">
              <span>Total ({order.paymentMethod.toUpperCase()} — {order.paymentStatus})</span>
              <span>₹{order.totalAmount}</span>
            </div>
            <p className="text-xs text-[#5A676B]">
              Destination: {order.city}, {order.state} - {order.pincode}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
