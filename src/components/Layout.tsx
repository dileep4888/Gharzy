import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, MessageCircle, ShoppingBag, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { trackPageView } from '../lib/analytics';
import { useCartStore } from '../store/cartStore';
import { useStoreConfig } from '../store/storeConfigStore';
import { CartDrawer } from './CartDrawer';

export function Layout() {
  const { items, openDrawer, lastAddedAt } = useCartStore();
  const { config, fetchConfig } = useStoreConfig();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const location = useLocation();
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    void fetchConfig();
  }, [fetchConfig]);

  useEffect(() => {
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
    trackPageView(location.pathname);
  }, [location.pathname]);

  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const freeThreshold = config?.settings.free_shipping_threshold ?? 499;
  const whatsappNumber = config?.supportWhatsapp || '919876543210';
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    'Hi Gharzy team, I have a question about a product or order.'
  )}`;

  const navItems = [
    { to: '/', label: 'Home' },
    { to: '/shop', label: 'Shop' },
    { to: '/track', label: 'Track Order' },
    { to: '/about', label: 'About' },
    { to: '/contact', label: 'Contact' },
  ];

  const isPdp = location.pathname.startsWith('/product/');

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#182226]">
      {!bannerDismissed && (
        <div className="bg-[#0F4C5C] text-white text-xs px-4 py-1.5 flex items-center justify-center relative">
          <p className="text-center truncate pr-6">
            Free delivery above ₹{freeThreshold} · Use <span className="font-semibold">FIRST50</span> for ₹50 off on first order over ₹299
          </p>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement"
            className="absolute right-3 p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#182226]/8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <Link
            to="/"
            className="font-display text-2xl font-bold tracking-tight text-[#0F4C5C] whitespace-nowrap shrink-0"
          >
            Gharzy
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary Navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                    isActive
                      ? 'text-[#0F4C5C] border-[#E86A50]'
                      : 'text-[#5A676B] border-transparent hover:text-[#182226]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action (Bag) + Mobile Menu Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              key={lastAddedAt}
              type="button"
              onClick={openDrawer}
              initial={lastAddedAt > 0 && !prefersReduced ? { scale: 0.92 } : false}
              animate={{ scale: 1 }}
              transition={{ duration: 0.2 }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Bag</span>
              <span className="tabular-nums bg-[#E86A50] text-white text-xs font-bold px-1.5 py-0.5 rounded min-w-[20px] text-center">
                {totalCount}
              </span>
            </motion.button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="md:hidden p-2 rounded-lg text-[#182226] hover:bg-[#F3EFEA] cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden bg-white border-t border-[#182226]/8 px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `block px-3 py-2.5 rounded-lg text-sm font-medium ${
                    isActive
                      ? 'bg-[#0F4C5C]/8 text-[#0F4C5C]'
                      : 'text-[#182226] hover:bg-[#F3EFEA]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-[#182226] text-[#FAF8F5] mt-16 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <p className="font-display text-xl font-bold text-white">Gharzy</p>
            <p className="text-sm text-white/75 mt-2 leading-relaxed">
              Smart finds for your ghar. Six thoughtfully curated home and personal-care essentials delivered across India.
            </p>
            <p className="text-xs text-white/60 mt-4 leading-relaxed">
              {config?.businessAddress}
            </p>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white mb-3">Shop & Track</h3>
            <ul className="space-y-2 text-sm text-white/75">
              <li><Link to="/shop" className="hover:text-white transition-colors">All 6 Products</Link></li>
              <li><Link to="/cart" className="hover:text-white transition-colors">Shopping Bag</Link></li>
              <li><Link to="/track" className="hover:text-white transition-colors">Track Your Order</Link></li>
              <li><Link to="/about" className="hover:text-white transition-colors">About Gharzy</Link></li>
              <li><Link to="/contact" className="hover:text-white transition-colors">Contact Us</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white mb-3">Policies</h3>
            <ul className="space-y-2 text-sm text-white/75">
              <li><Link to="/shipping-policy" className="hover:text-white transition-colors">Shipping Policy</Link></li>
              <li><Link to="/return-policy" className="hover:text-white transition-colors">Return & Refund Policy</Link></li>
              <li><Link to="/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-white transition-colors">Terms of Service</Link></li>
              <li><Link to="/admin" className="hover:text-white transition-colors">Store Admin</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white mb-3">Customer Support</h3>
            <ul className="space-y-2 text-sm text-white/75">
              <li>
                <a href={`mailto:${config?.supportEmail}`} className="hover:text-white transition-colors">
                  {config?.supportEmail}
                </a>
              </li>
              <li>
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
                  WhatsApp: +{whatsappNumber}
                </a>
              </li>
              <li className="text-xs text-white/60 pt-2">
                Grievance Officer: {config?.grievanceOfficerName} ({config?.grievanceOfficerEmail})
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/60">
            <span>© {new Date().getFullYear()} Gharzy Home Essentials. All rights reserved.</span>
            <span>All prices in INR (₹), inclusive of applicable taxes.</span>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Support Button */}
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Gharzy on WhatsApp"
        className={`fixed right-4 z-30 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#128C7E] text-white text-sm font-semibold shadow-lg hover:bg-[#0E7367] transition-transform hover:scale-[1.03] ${
          isPdp ? 'bottom-20 md:bottom-6' : 'bottom-5'
        }`}
      >
        <MessageCircle className="w-5 h-5" />
        <span className="hidden sm:inline">WhatsApp Help</span>
      </a>

      <CartDrawer />
    </div>
  );
}
