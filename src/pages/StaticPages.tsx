import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, MessageCircle, ShieldCheck } from 'lucide-react';
import { setPageMeta } from '../lib/seo';
import { useStoreConfig } from '../store/storeConfigStore';

export function AboutPage() {
  useEffect(() => {
    setPageMeta('About Gharzy — Smart Finds for Your Ghar', 'Learn why Gharzy curates only 6 everyday home and personal-care essentials for Indian homes.');
  }, []);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E86A50]">Our Story</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#182226] mt-1">
          Why Gharzy sells only six products.
        </h1>
      </div>

      <div className="bg-white rounded-2xl border border-[#182226]/8 p-6 sm:p-8 space-y-4 text-[#374347] leading-relaxed">
        <p>
          Shopping online for simple everyday fixes—like keeping sweaters lint-free, lighting up a dark almirah, or switching to a touchless soap dispenser—often means scrolling through hundreds of identical listings with confusing quality.
        </p>
        <p>
          <strong>Gharzy</strong> started in India with one rule: stock only six genuinely useful home and personal-care essentials between ₹99 and ₹499, test every batch carefully, price them honestly with MRP printed transparently, and ship them quickly with both UPI and Cash on Delivery.
        </p>
        <p>
          Every item on our store is inspected before dispatch so you get dependable utility at an everyday Indian household price.
        </p>
      </div>

      <div className="flex gap-3">
        <Link
          to="/shop"
          className="px-6 py-3 rounded-lg bg-[#0F4C5C] text-white text-sm font-semibold hover:bg-[#0B3A47] transition-colors"
        >
          Browse All 6 Essentials
        </Link>
        <Link
          to="/contact"
          className="px-6 py-3 rounded-lg border border-[#182226]/15 bg-white text-sm font-semibold text-[#182226] hover:bg-[#F3EFEA] transition-colors"
        >
          Contact Support
        </Link>
      </div>
    </div>
  );
}

export function ContactPage() {
  const config = useStoreConfig((s) => s.config);

  useEffect(() => {
    setPageMeta('Contact Gharzy — Support & Grievance Officer', 'Reach Gharzy support via WhatsApp or email, and view statutory Indian seller and grievance officer details.');
  }, []);

  const whatsapp = config?.supportWhatsapp || '919876543210';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#E86A50]">Help & Seller Info</p>
        <h1 className="font-display text-3xl font-bold text-[#182226] mt-1">Contact Gharzy</h1>
        <p className="text-sm text-[#5A676B] mt-2">
          Questions about an order, delivery pincode, or replacement? Reach us Monday to Saturday, 10 AM – 7 PM IST.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#182226]/8 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <MessageCircle className="w-5 h-5 text-[#128C7E] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display font-semibold text-[#182226]">WhatsApp Support</h2>
              <p className="text-sm text-[#5A676B] mt-1">Fastest response for order updates & returns.</p>
              <a
                href={`https://wa.me/${whatsapp}?text=${encodeURIComponent('Hi Gharzy support team!')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block mt-2 text-sm font-semibold text-[#0F4C5C] underline"
              >
                Chat on WhatsApp (+{whatsapp})
              </a>
            </div>
          </div>

          <div className="flex items-start gap-3 pt-4 border-t border-[#182226]/8">
            <Mail className="w-5 h-5 text-[#0F4C5C] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display font-semibold text-[#182226]">Customer Care Email</h2>
              <a
                href={`mailto:${config?.supportEmail}`}
                className="text-sm font-semibold text-[#0F4C5C] underline mt-1 inline-block"
              >
                {config?.supportEmail}
              </a>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#182226]/8 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <MapPin className="w-5 h-5 text-[#0F4C5C] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display font-semibold text-[#182226]">Seller & Registered Office</h2>
              <p className="text-sm text-[#5A676B] mt-1 leading-relaxed">{config?.businessAddress}</p>
            </div>
          </div>

          <div className="flex items-start gap-3 pt-4 border-t border-[#182226]/8">
            <ShieldCheck className="w-5 h-5 text-[#E86A50] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display font-semibold text-[#182226]">
                Grievance Officer (Consumer Protection Rules, 2020)
              </h2>
              <p className="text-sm text-[#5A676B] mt-1">
                Name: <strong className="text-[#182226]">{config?.grievanceOfficerName}</strong>
              </p>
              <p className="text-sm text-[#5A676B]">
                Email:{' '}
                <a
                  href={`mailto:${config?.grievanceOfficerEmail}`}
                  className="text-[#0F4C5C] font-medium underline"
                >
                  {config?.grievanceOfficerEmail}
                </a>
              </p>
              <p className="text-xs text-[#5A676B] mt-1">
                Grievances are acknowledged within 48 hours and resolved within 30 days.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PolicyPage({ type }: { type: 'shipping' | 'return' | 'privacy' | 'terms' }) {
  const config = useStoreConfig((s) => s.config);
  const settings = config?.settings ?? {
    free_shipping_threshold: 499,
    shipping_fee: 49,
    cod_fee: 29,
  };

  const titles = {
    shipping: 'Shipping Policy',
    return: 'Return & Refund Policy',
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
  };

  useEffect(() => {
    setPageMeta(`${titles[type]} — Gharzy`, `Read Gharzy's ${titles[type].toLowerCase()}.`);
  }, [type]);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
      <h1 className="font-display text-3xl font-bold text-[#182226] mb-6">{titles[type]}</h1>

      <div className="bg-white rounded-2xl border border-[#182226]/8 p-6 sm:p-8 space-y-4 text-sm text-[#374347] leading-relaxed">
        {type === 'shipping' && (
          <>
            <p>
              We deliver across serviceable Indian pincodes via trusted domestic courier partners. Orders placed before 2:00 PM IST on business days are typically dispatched within 24 hours.
            </p>
            <p>
              <strong>Shipping Charges:</strong> Orders of ₹{settings.free_shipping_threshold} and above qualify for <strong>Free Shipping</strong>. Orders below ₹{settings.free_shipping_threshold} carry a flat ₹{settings.shipping_fee} delivery fee.
            </p>
            <p>
              <strong>Cash on Delivery (COD):</strong> Available on serviceable pincodes with a flat ₹{settings.cod_fee} COD handling fee added at checkout.
            </p>
            <p>
              <strong>Estimated Delivery:</strong> 2–4 business days for metro cities and 3–6 business days for other Indian regions.
            </p>
          </>
        )}

        {type === 'return' && (
          <>
            <p>
              We offer a <strong>7-day replacement or refund</strong> from the date of delivery for products that arrive damaged, defective, or different from what you ordered.
            </p>
            <p>
              For hygiene reasons, personal-care consumables (such as Magic Face Wash) and grooming heads (Nose & Ear Hair Trimmer) are eligible for return only if unopened, unused, or defective upon arrival.
            </p>
            <p>
              To raise a return request, email <strong>{config?.supportEmail}</strong> or message us on WhatsApp (+{config?.supportWhatsapp}) with your Order ID and a short photo/video of the issue. Prepaid refunds are credited back to your original payment source within 5–7 business days; COD refunds are processed via UPI/bank transfer.
            </p>
          </>
        )}

        {type === 'privacy' && (
          <>
            <p>
              Gharzy respects your privacy. We collect only the details necessary to process and deliver your order: your name, mobile number, email address, and shipping address.
            </p>
            <p>
              Online payments are processed securely through Razorpay. Gharzy does not store your card numbers, CVV, or UPI PINs on our servers.
            </p>
            <p>
              For data access or deletion requests, write to <strong>{config?.supportEmail}</strong> or our Grievance Officer ({config?.grievanceOfficerName} — {config?.grievanceOfficerEmail}).
            </p>
          </>
        )}

        {type === 'terms' && (
          <>
            <p>
              By placing an order on Gharzy, you confirm that your shipping address and contact number are accurate for courier delivery in India. All prices listed are in Indian Rupees (INR) and are inclusive of all applicable taxes.
            </p>
            <p>
              Gharzy reserves the right to cancel orders in case of pricing errors, unserviceable pincodes, or suspected fraudulent activity, with a full refund issued for any prepaid amount.
            </p>
            <p>
              Seller: {config?.businessAddress}. Support: {config?.supportEmail}.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
