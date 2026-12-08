import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  Download,
  DownloadCloud,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  LayoutDashboard,
  LogOut,
  Package,
  Plus,
  Settings,
  ShoppingCart,
  Tag,
  Trash2,
} from 'lucide-react';
import { AdminProductImportModal } from '../components/AdminProductImportModal';
import { ProductImageFrame } from '../components/ProductImageFrame';
import { setPageMeta } from '../lib/seo';
import type { Product, ProductDisplayOptions, StoreSettings } from '../types/store';

const DEFAULT_DISPLAY_OPTIONS: ProductDisplayOptions = {
  description_indent: 'none',
  description_align: 'left',
  highlights_indent: 0,
  image_fit: 'smart',
  image_padding: 0,
};

interface DashboardData {
  todayOrders: number;
  todayRevenue: number;
  pendingOrders: number;
  totalOrders: number;
  totalRevenue: number;
  lowStockProducts: number;
  recentOrders: {
    order_code: string;
    customer_name: string;
    phone: string;
    city: string;
    payment_method: string;
    payment_status: string;
    order_status: string;
    total_amount: number;
    created_at: string;
  }[];
}

interface AdminOrderRow {
  id: number;
  order_code: string;
  customer_name: string;
  phone: string;
  email: string;
  address_line: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  payment_method: string;
  payment_status: string;
  order_status: string;
  subtotal: number;
  discount_amount: number;
  coupon_code: string | null;
  shipping_fee: number;
  cod_fee: number;
  total_amount: number;
  created_at: string;
  items: {
    id: number;
    product_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
}

interface AdminCoupon {
  id: number;
  code: string;
  description: string;
  discount_type: 'flat' | 'percent';
  discount_value: number;
  min_order_amount: number;
  first_order_only: number;
  is_active: number;
  used_count: number;
}

const ORDER_STATUSES = [
  'pending',
  'paid',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
] as const;

export function AdminPage() {
  // Keep JWT token strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string>('');
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [authStatus, setAuthStatus] = useState<{ needsSetup: boolean; envManaged: boolean } | null>(
    null
  );
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'orders' | 'products' | 'coupons' | 'settings'
  >('dashboard');
  const [toast, setToast] = useState('');

  // Dashboard
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);

  // Orders
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderRow | null>(null);
  const [copiedCode, setCopiedCode] = useState('');

  // Products
  const [products, setProducts] = useState<Product[]>([]);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [importModalMode, setImportModalMode] = useState<'import' | 'manual' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Coupons
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponDesc, setNewCouponDesc] = useState('');
  const [newCouponType, setNewCouponType] = useState<'flat' | 'percent'>('flat');
  const [newCouponVal, setNewCouponVal] = useState(50);
  const [newCouponMin, setNewCouponMin] = useState(299);
  const [newCouponFirstOnly, setNewCouponFirstOnly] = useState(false);

  // Settings
  const [settings, setSettings] = useState<StoreSettings>({
    free_shipping_threshold: 499,
    shipping_fee: 49,
    cod_fee: 29,
  });

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3000);
  };

  useEffect(() => {
    setPageMeta('Admin Panel — Gharzy', 'Manage Gharzy orders, 6 products, coupons, and shipping settings.');
    fetch('/api/admin/auth/status')
      .then((res) => res.json())
      .then((data: { needsSetup: boolean; envManaged: boolean }) => setAuthStatus(data))
      .catch(() => setAuthStatus({ needsSetup: false, envManaged: false }));
  }, []);

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...init, headers });
      if (res.status === 401) {
        setToken('');
        setAuthError('Session expired. Please sign in again.');
      }
      return res;
    },
    [token]
  );

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    const res = await authFetch('/api/admin/dashboard');
    if (res.ok) {
      const data = (await res.json()) as DashboardData;
      setDashboard(data);
    }
  }, [token, authFetch]);

  const loadOrders = useCallback(async () => {
    if (!token) return;
    const params = new URLSearchParams();
    if (orderStatusFilter !== 'all') params.set('status', orderStatusFilter);
    if (orderSearch.trim()) params.set('search', orderSearch.trim());
    const res = await authFetch(`/api/admin/orders?${params.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { orders: AdminOrderRow[] };
      setOrders(data.orders);
    }
  }, [token, authFetch, orderStatusFilter, orderSearch]);

  const loadProducts = useCallback(async () => {
    if (!token) return;
    const res = await authFetch('/api/admin/products');
    if (res.ok) {
      const data = (await res.json()) as { products: Product[] };
      setProducts(data.products);
    }
  }, [token, authFetch]);

  const loadCoupons = useCallback(async () => {
    if (!token) return;
    const res = await authFetch('/api/admin/coupons');
    if (res.ok) {
      const data = (await res.json()) as { coupons: AdminCoupon[] };
      setCoupons(data.coupons);
    }
  }, [token, authFetch]);

  const loadSettings = useCallback(async () => {
    if (!token) return;
    const res = await authFetch('/api/admin/settings');
    if (res.ok) {
      const data = (await res.json()) as { settings: StoreSettings };
      setSettings(data.settings);
    }
  }, [token, authFetch]);

  useEffect(() => {
    if (!token) return;
    void loadDashboard();
    void loadOrders();
    void loadProducts();
    void loadCoupons();
    void loadSettings();
  }, [token, loadDashboard, loadOrders, loadProducts, loadCoupons, loadSettings]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);

    const endpoint = authStatus?.needsSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = (await res.json()) as { token?: string; email?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
      } else {
        setToken(data.token);
        setAdminEmail(data.email || loginEmail);
        setLoginPassword('');
        setAuthStatus((prev) => (prev ? { ...prev, needsSetup: false } : prev));
      }
    } catch {
      setAuthError('Unable to connect to authentication server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleCopyShipping = async (order: AdminOrderRow) => {
    const itemsList = order.items.map((i) => `${i.product_name} x${i.quantity}`).join(', ');
    const text = [
      `Order: ${order.order_code}`,
      `Name: ${order.customer_name}`,
      `Phone: +91 ${order.phone}`,
      `Address: ${order.address_line}${order.landmark ? ', ' + order.landmark : ''}`,
      `City/State: ${order.city}, ${order.state} - ${order.pincode}`,
      `Items: ${itemsList}`,
      `Payment: ${order.payment_method.toUpperCase()} (₹${order.total_amount})`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(order.order_code);
      showToast(`Copied shipping details for ${order.order_code}`);
      window.setTimeout(() => setCopiedCode(''), 1800);
    } catch {
      showToast('Copy failed — please copy manually from detail panel.');
    }
  };

  const handleStatusChange = async (orderCode: string, nextStatus: string) => {
    const res = await authFetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ orderStatus: nextStatus }),
    });
    if (res.ok) {
      showToast(`Order ${orderCode} updated to ${nextStatus}`);
      void loadOrders();
      void loadDashboard();
      if (selectedOrder?.order_code === orderCode) {
        setSelectedOrder({ ...selectedOrder, order_status: nextStatus });
      }
    } else {
      const data = (await res.json()) as { error?: string };
      showToast(data.error || 'Status update failed.');
    }
  };

  const handleExportCsv = async () => {
    const res = await authFetch('/api/admin/orders-export');
    if (!res.ok) {
      showToast('Failed to export orders.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gharzy-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Orders CSV exported.');
  };

  const handleImageUpload = async (file: File) => {
    if (!editingProduct) return;
    setUploadingImage(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || '');
        const res = await authFetch('/api/admin/upload', {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        });
        const data = (await res.json()) as { url?: string; error?: string };
        if (res.ok && data.url) {
          setEditingProduct((prev) =>
            prev
              ? {
                  ...prev,
                  images: [
                    ...prev.images,
                    {
                      id: Date.now(),
                      url: data.url!,
                      alt_text: `${prev.name} product photo`,
                      sort_order: prev.images.length,
                    },
                  ],
                }
              : prev
          );
          showToast('Image uploaded. Click Save Changes to publish.');
        } else {
          showToast(data.error || 'Upload failed.');
        }
        setUploadingImage(false);
      };
      reader.readAsDataURL(file);
    } catch {
      setUploadingImage(false);
      showToast('Could not upload image.');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const cleanFeatures = editingProduct.features.filter((f) => f.trim().length >= 2);
    const res = await authFetch(`/api/admin/products/${editingProduct.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: editingProduct.name,
        category: editingProduct.category,
        short_description: editingProduct.short_description,
        long_description: editingProduct.long_description,
        features: cleanFeatures.length > 0 ? cleanFeatures : undefined,
        tags: editingProduct.tags,
        price: Number(editingProduct.price),
        mrp: Number(editingProduct.mrp),
        stock: Number(editingProduct.stock),
        is_active: Boolean(editingProduct.is_active),
        display_options: editingProduct.display_options || DEFAULT_DISPLAY_OPTIONS,
        country_of_origin: editingProduct.country_of_origin,
        manufacturer: editingProduct.manufacturer,
        images: editingProduct.images.map((img) => ({
          url: img.url,
          alt_text: img.alt_text,
        })),
      }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok) {
      showToast(`Saved "${editingProduct.name}"`);
      setEditingProduct(null);
      void loadProducts();
      void loadDashboard();
    } else {
      showToast(data.error || 'Could not update product.');
    }
  };

  const handleMoveProduct = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= products.length) return;
    const prev = products;
    const next = [...products];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    setProducts(next);

    const res = await authFetch('/api/admin/products/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ orderedIds: next.map((p) => p.id) }),
    });
    if (res.ok) {
      showToast(`Moved "${moved.name}" to position #${targetIdx + 1}`);
    } else {
      setProducts(prev);
      showToast('Could not update product order.');
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    const res = await authFetch(`/api/admin/products/${product.id}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    setConfirmDeleteId(null);
    if (res.ok) {
      showToast(`Removed "${product.name}"`);
      void loadProducts();
      void loadDashboard();
    } else {
      showToast(data.error || 'Could not delete product.');
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: newCouponCode.trim().toUpperCase(),
        description: newCouponDesc,
        discount_type: newCouponType,
        discount_value: Number(newCouponVal),
        min_order_amount: Number(newCouponMin),
        first_order_only: newCouponFirstOnly,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      showToast(`Coupon ${newCouponCode.toUpperCase()} created.`);
      setNewCouponCode('');
      setNewCouponDesc('');
      void loadCoupons();
    } else {
      showToast(data.error || 'Could not create coupon.');
    }
  };

  const handleToggleCoupon = async (coupon: AdminCoupon) => {
    const res = await authFetch(`/api/admin/coupons/${coupon.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !coupon.is_active }),
    });
    if (res.ok) {
      showToast(`Coupon ${coupon.code} ${coupon.is_active ? 'disabled' : 'enabled'}.`);
      void loadCoupons();
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        free_shipping_threshold: Number(settings.free_shipping_threshold),
        shipping_fee: Number(settings.shipping_fee),
        cod_fee: Number(settings.cod_fee),
      }),
    });
    if (res.ok) {
      showToast('Shipping & COD settings updated.');
    } else {
      showToast('Failed to save settings.');
    }
  };

  // Unauthenticated View: Setup or Login
  if (!token) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#182226]/10 p-8 shadow-sm space-y-6">
          <div>
            <Link to="/" className="font-display text-xl font-bold text-[#0F4C5C]">
              Gharzy
            </Link>
            <h1 className="font-display text-2xl font-bold text-[#182226] mt-3">
              {authStatus?.needsSetup ? 'Claim Store Admin Account' : 'Store Admin Sign In'}
            </h1>
            <p className="text-sm text-[#5A676B] mt-1">
              {authStatus?.needsSetup
                ? 'First-time setup: create your admin credentials to manage orders, stock, and settings.'
                : 'Sign in with your Gharzy admin email and password.'}
            </p>
          </div>

          {authError && (
            <div className="bg-[#E86A50]/10 border border-[#E86A50]/35 text-sm text-[#182226] p-3 rounded-lg">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#5A676B] mb-1">Admin Email</label>
              <input
                required
                type="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="owner@gharzy.in"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5A676B] mb-1">
                Password {authStatus?.needsSetup ? '(min 8 characters)' : ''}
              </label>
              <input
                required
                type="password"
                minLength={8}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting || !authStatus}
              className="w-full py-3 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] transition-colors cursor-pointer"
            >
              {authSubmitting
                ? 'Please wait...'
                : authStatus?.needsSetup
                ? 'Create Admin Account'
                : 'Sign In to Admin'}
            </button>
          </form>

          <div className="pt-4 border-t border-[#182226]/8 text-center">
            <Link to="/" className="text-xs font-medium text-[#0F4C5C] hover:underline">
              Back to Gharzy Storefront
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#182226]">
      {/* Admin Top Header */}
      <header className="bg-[#182226] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link to="/" className="font-display text-xl font-bold text-white whitespace-nowrap">
              Gharzy Admin
            </Link>
            <span className="hidden sm:inline text-xs text-white/60">{adminEmail}</span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-xs font-medium text-white/80 hover:text-white whitespace-nowrap"
            >
              View Store
            </Link>
            <button
              type="button"
              onClick={() => setToken('')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0F4C5C] text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-[#F3EFEA] rounded-xl overflow-x-auto mb-8 max-w-2xl">
          {[
            { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
            { id: 'orders', label: 'Orders', icon: ShoppingCart },
            { id: 'products', label: `Products (${products.length || 6})`, icon: Package },
            { id: 'coupons', label: 'Coupons', icon: Tag },
            { id: 'settings', label: 'Settings', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'bg-white text-[#0F4C5C] shadow-sm' : 'text-[#5A676B] hover:text-[#182226]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Dashboard */}
        {activeTab === 'dashboard' && dashboard && (
          <div className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-xl border border-[#182226]/8 p-5">
                <p className="text-xs font-medium text-[#5A676B]">Today’s Orders</p>
                <p className="font-display text-2xl font-bold mt-1 tabular-nums">
                  {dashboard.todayOrders}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-[#182226]/8 p-5">
                <p className="text-xs font-medium text-[#5A676B]">Today’s Revenue</p>
                <p className="font-display text-2xl font-bold mt-1 text-[#0F4C5C] tabular-nums">
                  ₹{dashboard.todayRevenue.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-[#182226]/8 p-5">
                <p className="text-xs font-medium text-[#5A676B]">Pending / To Ship</p>
                <p className="font-display text-2xl font-bold mt-1 text-[#E86A50] tabular-nums">
                  {dashboard.pendingOrders}
                </p>
              </div>
              <div className="bg-white rounded-xl border border-[#182226]/8 p-5">
                <p className="text-xs font-medium text-[#5A676B]">Total Revenue ({dashboard.totalOrders} orders)</p>
                <p className="font-display text-2xl font-bold mt-1 tabular-nums">
                  ₹{dashboard.totalRevenue.toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#182226]/8 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-lg font-semibold">Recent Orders</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="text-xs font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                >
                  Manage All Orders
                </button>
              </div>
              {dashboard.recentOrders.length === 0 ? (
                <p className="text-sm text-[#5A676B]">No orders placed yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-[#5A676B] border-b border-[#182226]/8">
                      <tr>
                        <th className="py-2.5 pr-4">Order ID</th>
                        <th className="py-2.5 pr-4">Customer</th>
                        <th className="py-2.5 pr-4">City</th>
                        <th className="py-2.5 pr-4">Payment</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182226]/6 tabular-nums">
                      {dashboard.recentOrders.map((o) => (
                        <tr key={o.order_code}>
                          <td className="py-3 pr-4 font-mono-num font-semibold">{o.order_code}</td>
                          <td className="py-3 pr-4">{o.customer_name}</td>
                          <td className="py-3 pr-4 text-[#5A676B]">{o.city}</td>
                          <td className="py-3 pr-4 uppercase text-xs">
                            {o.payment_method} · {o.payment_status}
                          </td>
                          <td className="py-3 pr-4 capitalize font-medium text-[#0F4C5C]">
                            {o.order_status}
                          </td>
                          <td className="py-3 text-right font-semibold">₹{o.total_amount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Orders */}
        {activeTab === 'orders' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search Order ID, name, phone..."
                  className="px-3.5 py-2 text-sm rounded-lg border border-[#182226]/15 bg-white w-64"
                />
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  className="px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-white"
                >
                  <option value="all">All Statuses</option>
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s} className="capitalize">
                      {s}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void loadOrders()}
                  className="px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold cursor-pointer"
                >
                  Filter
                </button>
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#182226]/15 bg-white text-xs font-semibold hover:bg-[#F3EFEA] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-white rounded-xl border border-[#182226]/8 overflow-hidden">
                {orders.length === 0 ? (
                  <p className="p-6 text-sm text-[#5A676B]">No orders match the current filter.</p>
                ) : (
                  <div className="divide-y divide-[#182226]/8">
                    {orders.map((order) => (
                      <div
                        key={order.order_code}
                        onClick={() => setSelectedOrder(order)}
                        className={`p-4 cursor-pointer transition-colors hover:bg-[#FAF8F5] ${
                          selectedOrder?.order_code === order.order_code ? 'bg-[#0F4C5C]/5' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-mono-num text-sm font-bold text-[#182226]">
                              {order.order_code}
                            </p>
                            <p className="text-xs text-[#5A676B] mt-0.5">
                              {order.customer_name} · +91 {order.phone} · {order.city}
                            </p>
                          </div>
                          <div className="text-right tabular-nums">
                            <p className="text-sm font-bold">₹{order.total_amount}</p>
                            <p className="text-xs uppercase font-semibold text-[#0F4C5C]">
                              {order.order_status}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white rounded-xl border border-[#182226]/8 p-6">
                {!selectedOrder ? (
                  <p className="text-sm text-[#5A676B]">
                    Select an order on the left to view shipping details, update status, or copy address for supplier dispatch.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-b border-[#182226]/10 pb-3">
                      <div>
                        <p className="font-mono-num text-base font-bold">
                          {selectedOrder.order_code}
                        </p>
                        <p className="text-xs text-[#5A676B]">{selectedOrder.created_at}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyShipping(selectedOrder)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold hover:bg-[#0B3A47] cursor-pointer"
                      >
                        {copiedCode === selectedOrder.order_code ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy Shipping Details
                          </>
                        )}
                      </button>
                    </div>

                    <div className="text-xs space-y-1 bg-[#FAF8F5] p-3.5 rounded-lg border border-[#182226]/8">
                      <p className="font-semibold text-sm text-[#182226]">
                        {selectedOrder.customer_name}
                      </p>
                      <p>+91 {selectedOrder.phone} · {selectedOrder.email}</p>
                      <p>
                        {selectedOrder.address_line}
                        {selectedOrder.landmark ? `, ${selectedOrder.landmark}` : ''}
                      </p>
                      <p>
                        {selectedOrder.city}, {selectedOrder.state} - {selectedOrder.pincode}
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#5A676B] mb-1">
                        Update Order Status
                      </label>
                      <select
                        value={selectedOrder.order_status}
                        onChange={(e) =>
                          handleStatusChange(selectedOrder.order_code, e.target.value)
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] capitalize"
                      >
                        {ORDER_STATUSES.map((s) => (
                          <option key={s} value={s} className="capitalize">
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5 text-sm border-t border-[#182226]/10 pt-3 tabular-nums">
                      {selectedOrder.items.map((item) => (
                        <div key={item.id} className="flex justify-between">
                          <span>
                            {item.product_name} × {item.quantity}
                          </span>
                          <span className="font-semibold">₹{item.line_total}</span>
                        </div>
                      ))}
                      <div className="flex justify-between pt-2 border-t border-[#182226]/8 font-bold">
                        <span>
                          Total ({selectedOrder.payment_method.toUpperCase()} /{' '}
                          {selectedOrder.payment_status})
                        </span>
                        <span>₹{selectedOrder.total_amount}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Products */}
        {activeTab === 'products' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-[#182226]/8 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#182226]">
                  Store Catalog ({products.length})
                </h2>
                <p className="text-xs text-[#5A676B] mt-0.5">
                  Import products directly from Amazon, Flipkart, or Meesho links, or manage existing pricing and stock.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setImportModalMode('import')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold hover:bg-[#0B3A47] transition-colors cursor-pointer"
                >
                  <DownloadCloud className="w-4 h-4" />
                  Import from Amazon / Flipkart / Meesho
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalMode('manual')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#182226]/15 bg-[#FAF8F5] text-xs font-semibold text-[#182226] hover:bg-[#F3EFEA] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Manually
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {products.map((p, idx) => {
                const sourceTag = p.tags.find((t) => t.startsWith('source:'));
                const sourceLabel = sourceTag
                  ? sourceTag.replace('source:', '').replace(/^\w/, (c) => c.toUpperCase())
                  : null;
                return (
                  <div
                    key={p.id}
                    className="bg-white rounded-xl border border-[#182226]/8 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        {p.images[0]?.url ? (
                          <div className="w-16 h-16 rounded-lg overflow-hidden border border-[#182226]/10 shrink-0 bg-[#FAF8F5]">
                            <ProductImageFrame
                              src={p.images[0].url}
                              alt={p.images[0].alt_text || p.name}
                              fit={p.display_options?.image_fit || 'smart'}
                              insetPadding={p.display_options?.image_padding ?? 0}
                            />
                          </div>
                        ) : (
                          <div className="w-16 h-16 rounded-lg bg-[#F3EFEA] flex items-center justify-center text-[#5A676B] shrink-0">
                            <Package className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#5A676B] mb-1">
                            <span className="truncate">
                              <strong className="text-[#182226] mr-1.5">#{idx + 1}</strong>
                              {p.category}
                            </span>
                            <span
                              className={
                                p.is_active
                                  ? 'text-[#0F4C5C] font-semibold shrink-0'
                                  : 'text-[#E86A50] shrink-0'
                              }
                            >
                              {p.is_active ? 'Active' : 'Hidden'}
                            </span>
                          </div>
                          <h3 className="font-display font-semibold text-sm leading-snug line-clamp-2">
                            {p.name}
                          </h3>
                        </div>
                      </div>

                      <div>
                        <p className="text-sm tabular-nums">
                          Price: <strong>₹{p.price}</strong> · MRP: ₹{p.mrp} · Stock:{' '}
                          <strong className={p.stock <= 5 ? 'text-[#E86A50]' : ''}>{p.stock}</strong>
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <p className="text-xs text-[#5A676B] line-clamp-1">
                            Origin: {p.country_of_origin}
                          </p>
                          {sourceLabel && (
                            <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-[#E86A50]/10 text-[#D4583E] shrink-0">
                              Imported · {sourceLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        title="Move product earlier in catalog"
                        onClick={() => void handleMoveProduct(idx, -1)}
                        className="p-2 rounded-lg border border-[#182226]/12 text-[#5A676B] hover:text-[#0F4C5C] hover:border-[#0F4C5C]/40 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === products.length - 1}
                        title="Move product later in catalog"
                        onClick={() => void handleMoveProduct(idx, 1)}
                        className="p-2 rounded-lg border border-[#182226]/12 text-[#5A676B] hover:text-[#0F4C5C] hover:border-[#0F4C5C]/40 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          const copy = JSON.parse(JSON.stringify(p)) as Product;
                          copy.display_options = {
                            ...DEFAULT_DISPLAY_OPTIONS,
                            ...(copy.display_options || {}),
                          };
                          setEditingProduct(copy);
                        }}
                        className="flex-1 py-2 rounded-lg bg-[#0F4C5C]/8 text-[#0F4C5C] hover:bg-[#0F4C5C] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Edit & Formatting
                      </button>

                      {confirmDeleteId === p.id ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteProduct(p)}
                          className="px-3 py-2 rounded-lg bg-[#E86A50] text-white text-xs font-semibold hover:bg-[#D4583E] cursor-pointer whitespace-nowrap"
                        >
                          Confirm Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          title="Delete product"
                          onClick={() => setConfirmDeleteId(p.id)}
                          className="p-2 rounded-lg border border-[#182226]/12 text-[#5A676B] hover:text-[#E86A50] hover:border-[#E86A50]/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {importModalMode && (
              <AdminProductImportModal
                initialMode={importModalMode}
                authFetch={authFetch}
                onClose={() => setImportModalMode(null)}
                onImported={(created) => {
                  setImportModalMode(null);
                  showToast(`Added "${created.name}" to your store!`);
                  void loadProducts();
                  void loadDashboard();
                }}
              />
            )}

            {editingProduct && (
              <div className="fixed inset-0 z-50 bg-[#182226]/55 flex items-center justify-center p-4 overflow-y-auto">
                <form
                  onSubmit={handleSaveProduct}
                  className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto"
                >
                  <div className="flex items-center justify-between border-b border-[#182226]/10 pb-3">
                    <h3 className="font-display text-lg font-bold">Edit {editingProduct.name}</h3>
                    <button
                      type="button"
                      onClick={() => setEditingProduct(null)}
                      className="text-xs text-[#5A676B] hover:text-[#182226] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#5A676B] mb-1">
                        Product Name
                      </label>
                      <input
                        required
                        value={editingProduct.name}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, name: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#5A676B] mb-1">
                        Category
                      </label>
                      <input
                        required
                        value={editingProduct.category}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, category: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5A676B] mb-1">
                      Short Description
                    </label>
                    <input
                      required
                      maxLength={300}
                      value={editingProduct.short_description}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          short_description: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-[#5A676B]">
                        Long Description (line breaks & Tab indents preserved)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const lines = editingProduct.long_description
                            .split('\n')
                            .map((line) => (line.trim() ? `    ${line.replace(/^\s+/, '')}` : line));
                          setEditingProduct({
                            ...editingProduct,
                            long_description: lines.join('\n'),
                          });
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                      >
                        <IndentIncrease className="w-3 h-3" />
                        Indent All Lines
                      </button>
                    </div>
                    <textarea
                      required
                      rows={4}
                      maxLength={2500}
                      value={editingProduct.long_description}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab') {
                          e.preventDefault();
                          const el = e.currentTarget;
                          const start = el.selectionStart;
                          const end = el.selectionEnd;
                          const val = editingProduct.long_description;
                          const nextVal = `${val.slice(0, start)}    ${val.slice(end)}`;
                          setEditingProduct({ ...editingProduct, long_description: nextVal });
                          window.requestAnimationFrame(() => {
                            el.selectionStart = el.selectionEnd = start + 4;
                          });
                        }
                      }}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          long_description: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] font-sans"
                    />
                  </div>

                  {/* Key Highlights with Per-Bullet Indentation */}
                  <div className="space-y-2 border-t border-[#182226]/10 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#182226]">
                        Key Highlights & Bullet Indentation ({editingProduct.features.length})
                      </span>
                      {editingProduct.features.length < 12 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct({
                              ...editingProduct,
                              features: [...editingProduct.features, ''],
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F4C5C] hover:underline cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Highlight
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      {editingProduct.features.map((feat, fIdx) => {
                        const isIndented = /^(\s{2,}|\t|↳\s*)/.test(feat);
                        const cleanText = feat.replace(/^(\s+|↳\s*)/, '');
                        return (
                          <div
                            key={fIdx}
                            className={`flex items-center gap-1.5 ${isIndented ? 'pl-5' : ''}`}
                          >
                            <button
                              type="button"
                              title={isIndented ? 'Outdent highlight' : 'Indent as sub-point'}
                              onClick={() => {
                                const next = [...editingProduct.features];
                                next[fIdx] = isIndented ? cleanText : `  ${cleanText}`;
                                setEditingProduct({ ...editingProduct, features: next });
                              }}
                              className={`p-1.5 rounded border text-xs cursor-pointer shrink-0 ${
                                isIndented
                                  ? 'bg-[#0F4C5C] text-white border-[#0F4C5C]'
                                  : 'bg-[#FAF8F5] text-[#5A676B] border-[#182226]/15 hover:text-[#0F4C5C]'
                              }`}
                            >
                              {isIndented ? (
                                <IndentDecrease className="w-3.5 h-3.5" />
                              ) : (
                                <IndentIncrease className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <input
                              value={cleanText}
                              onChange={(e) => {
                                const next = [...editingProduct.features];
                                next[fIdx] = isIndented ? `  ${e.target.value}` : e.target.value;
                                setEditingProduct({ ...editingProduct, features: next });
                              }}
                              placeholder={isIndented ? 'Indented sub-detail...' : `Highlight ${fIdx + 1}`}
                              className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                            />
                            {fIdx > 0 && (
                              <button
                                type="button"
                                title="Move up"
                                onClick={() => {
                                  const next = [...editingProduct.features];
                                  [next[fIdx - 1], next[fIdx]] = [next[fIdx], next[fIdx - 1]];
                                  setEditingProduct({ ...editingProduct, features: next });
                                }}
                                className="p-1.5 text-[#5A676B] hover:text-[#0F4C5C] cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {editingProduct.features.length > 1 && (
                              <button
                                type="button"
                                title="Delete highlight"
                                onClick={() =>
                                  setEditingProduct({
                                    ...editingProduct,
                                    features: editingProduct.features.filter((_, i) => i !== fIdx),
                                  })
                                }
                                className="p-1.5 text-[#5A676B] hover:text-[#E86A50] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Indentation, Alignment & Image Frame Controls */}
                  <div className="bg-[#FAF8F5] rounded-xl border border-[#182226]/10 p-4 space-y-3">
                    <p className="text-xs font-semibold text-[#182226]">
                      Product Indentation, Alignment & Image Frame
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[#5A676B] mb-1">
                          Description Indent
                        </label>
                        <select
                          value={editingProduct.display_options?.description_indent || 'none'}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              display_options: {
                                ...(editingProduct.display_options || DEFAULT_DISPLAY_OPTIONS),
                                description_indent: e.target.value as ProductDisplayOptions['description_indent'],
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-white"
                        >
                          <option value="none">Standard (No Indent)</option>
                          <option value="first-line">First-Line Indent</option>
                          <option value="block">Block Indented Quote</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[#5A676B] mb-1">
                          Description Alignment
                        </label>
                        <select
                          value={editingProduct.display_options?.description_align || 'left'}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              display_options: {
                                ...(editingProduct.display_options || DEFAULT_DISPLAY_OPTIONS),
                                description_align: e.target.value as ProductDisplayOptions['description_align'],
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-white"
                        >
                          <option value="left">Left Aligned</option>
                          <option value="justify">Justified</option>
                          <option value="center">Centered</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[#5A676B] mb-1">
                          Highlights List Indent
                        </label>
                        <select
                          value={editingProduct.display_options?.highlights_indent ?? 0}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              display_options: {
                                ...(editingProduct.display_options || DEFAULT_DISPLAY_OPTIONS),
                                highlights_indent: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-white"
                        >
                          <option value={0}>Flush Left (0)</option>
                          <option value={1}>Medium Indent (1)</option>
                          <option value={2}>Deep Indent (2)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[#5A676B] mb-1">
                          Image Frame Fit
                        </label>
                        <select
                          value={editingProduct.display_options?.image_fit || 'smart'}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              display_options: {
                                ...(editingProduct.display_options || DEFAULT_DISPLAY_OPTIONS),
                                image_fit: e.target.value as ProductDisplayOptions['image_fit'],
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-white"
                        >
                          <option value="smart">Auto Smart Fit (Recommended)</option>
                          <option value="contain">Full Product Visible (Contain)</option>
                          <option value="cover">Full Frame Fill (Cover)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-[#5A676B] mb-1">
                          Image Inset Padding
                        </label>
                        <select
                          value={editingProduct.display_options?.image_padding ?? 0}
                          onChange={(e) =>
                            setEditingProduct({
                              ...editingProduct,
                              display_options: {
                                ...(editingProduct.display_options || DEFAULT_DISPLAY_OPTIONS),
                                image_padding: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#182226]/15 bg-white"
                        >
                          <option value={0}>None (Edge-to-Edge)</option>
                          <option value={1}>Compact Inset (8px)</option>
                          <option value={2}>Standard Inset (16px)</option>
                          <option value={3}>Wide Gallery Inset (24px)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#5A676B] mb-1">
                        Selling Price (₹)
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={editingProduct.price}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, price: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#5A676B] mb-1">
                        Printed MRP (₹)
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={editingProduct.mrp}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, mrp: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#5A676B] mb-1">
                        Stock Count
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={editingProduct.stock}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#5A676B] mb-1">
                        Country of Origin
                      </label>
                      <input
                        required
                        value={editingProduct.country_of_origin}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            country_of_origin: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#5A676B] mb-1">
                        Brand / Manufacturer
                      </label>
                      <input
                        required
                        value={editingProduct.manufacturer}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, manufacturer: e.target.value })
                        }
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingProduct.is_active}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, is_active: e.target.checked })
                      }
                    />
                    Product is Active & Visible in Storefront
                  </label>

                  <div className="space-y-2 border-t border-[#182226]/10 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#182226]">
                        Product Gallery Images ({editingProduct.images.length})
                      </span>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F3EFEA] text-xs font-semibold text-[#0F4C5C] cursor-pointer hover:bg-[#e7e0d7]">
                        <ImagePlus className="w-3.5 h-3.5" />
                        {uploadingImage ? 'Uploading...' : 'Upload Photo (JPG/PNG/WebP)'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleImageUpload(f);
                          }}
                        />
                      </label>
                    </div>

                    <div className="space-y-2">
                      {editingProduct.images.map((img, idx) => (
                        <div key={img.id || idx} className="flex items-center gap-2">
                          <div className="w-14 h-14 rounded overflow-hidden border border-[#182226]/10 shrink-0 bg-[#FAF8F5]">
                            <ProductImageFrame
                              src={img.url}
                              alt={img.alt_text}
                              fit={editingProduct.display_options?.image_fit || 'smart'}
                              insetPadding={editingProduct.display_options?.image_padding ?? 0}
                            />
                          </div>
                          <input
                            value={img.url}
                            onChange={(e) => {
                              const next = [...editingProduct.images];
                              next[idx] = { ...next[idx], url: e.target.value };
                              setEditingProduct({ ...editingProduct, images: next });
                            }}
                            className="flex-1 px-2.5 py-1.5 text-xs rounded border border-[#182226]/15 bg-[#FAF8F5]"
                          />
                          {idx > 0 && (
                            <button
                              type="button"
                              title="Set as primary image"
                              onClick={() => {
                                const next = [...editingProduct.images];
                                const [picked] = next.splice(idx, 1);
                                next.unshift(picked);
                                setEditingProduct({ ...editingProduct, images: next });
                              }}
                              className="p-1.5 text-[#5A676B] hover:text-[#0F4C5C] cursor-pointer"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                          )}
                          {editingProduct.images.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = editingProduct.images.filter((_, i) => i !== idx);
                                setEditingProduct({ ...editingProduct, images: next });
                              }}
                              className="p-1.5 text-[#5A676B] hover:text-[#E86A50] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-[#182226]/10">
                    <button
                      type="button"
                      onClick={() => setEditingProduct(null)}
                      className="px-4 py-2 rounded-lg border border-[#182226]/15 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-semibold hover:bg-[#0B3A47] cursor-pointer"
                    >
                      Save Changes
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Coupons */}
        {activeTab === 'coupons' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white rounded-xl border border-[#182226]/8 p-6 space-y-3">
              <h2 className="font-display text-lg font-semibold mb-3">Active & Disabled Coupons</h2>
              {coupons.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-[#182226]/8 bg-[#FAF8F5]"
                >
                  <div>
                    <p className="font-mono-num font-bold text-sm text-[#0F4C5C]">
                      {c.code}{' '}
                      <span className="font-sans font-normal text-xs text-[#5A676B]">
                        ({c.discount_type === 'flat' ? `₹${c.discount_value} off` : `${c.discount_value}% off`} · min ₹{c.min_order_amount})
                      </span>
                    </p>
                    <p className="text-xs text-[#5A676B] mt-0.5">{c.description}</p>
                    <p className="text-[11px] text-[#5A676B] mt-1 tabular-nums">
                      Used {c.used_count} times {c.first_order_only ? '· First order only' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleCoupon(c)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      c.is_active
                        ? 'bg-[#0F4C5C]/10 text-[#0F4C5C]'
                        : 'bg-[#E86A50]/10 text-[#D4583E]'
                    }`}
                  >
                    {c.is_active ? 'Active (Disable)' : 'Disabled (Enable)'}
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleCreateCoupon}
              className="lg:col-span-5 bg-white rounded-xl border border-[#182226]/8 p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#0F4C5C]" />
                Create New Coupon
              </h2>
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">Code</label>
                <input
                  required
                  value={newCouponCode}
                  onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                  placeholder="DIWALI75"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] uppercase font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A676B] mb-1">Description</label>
                <input
                  required
                  value={newCouponDesc}
                  onChange={(e) => setNewCouponDesc(e.target.value)}
                  placeholder="₹75 off on festive home bundles above ₹499"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#5A676B] mb-1">Type</label>
                  <select
                    value={newCouponType}
                    onChange={(e) => setNewCouponType(e.target.value as 'flat' | 'percent')}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5]"
                  >
                    <option value="flat">Flat ₹</option>
                    <option value="percent">Percent %</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A676B] mb-1">Value</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newCouponVal}
                    onChange={(e) => setNewCouponVal(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A676B] mb-1">Min Order ₹</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newCouponMin}
                    onChange={(e) => setNewCouponMin(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={newCouponFirstOnly}
                  onChange={(e) => setNewCouponFirstOnly(e.target.checked)}
                />
                Valid only for first-time phone numbers
              </label>
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] cursor-pointer"
              >
                Create Coupon
              </button>
            </form>
          </div>
        )}

        {/* Tab 5: Settings */}
        {activeTab === 'settings' && (
          <form
            onSubmit={handleSaveSettings}
            className="max-w-lg bg-white rounded-xl border border-[#182226]/8 p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-semibold">Shipping & COD Settings</h2>
            <p className="text-xs text-[#5A676B]">
              These fees apply immediately at checkout and on shipping policy pages.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#5A676B] mb-1">
                Free Shipping Threshold (₹)
              </label>
              <input
                type="number"
                min={0}
                required
                value={settings.free_shipping_threshold}
                onChange={(e) =>
                  setSettings({ ...settings, free_shipping_threshold: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A676B] mb-1">
                Flat Shipping Fee Below Threshold (₹)
              </label>
              <input
                type="number"
                min={0}
                required
                value={settings.shipping_fee}
                onChange={(e) =>
                  setSettings({ ...settings, shipping_fee: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A676B] mb-1">
                COD Handling Fee (₹, COD orders only)
              </label>
              <input
                type="number"
                min={0}
                required
                value={settings.cod_fee}
                onChange={(e) => setSettings({ ...settings, cod_fee: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#182226]/15 bg-[#FAF8F5] tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] cursor-pointer"
            >
              Save Store Settings
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
