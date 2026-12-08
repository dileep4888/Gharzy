import nodemailer from 'nodemailer';
import { config } from '../config.ts';

export interface OrderEmailPayload {
  orderCode: string;
  customerName: string;
  phone: string;
  email: string;
  addressLine: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  codFee: number;
  totalAmount: number;
  items: { productName: string; quantity: number; unitPrice: number; lineTotal: number }[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getTransporter() {
  if (!config.smtpHost || !config.smtpUser || !config.smtpPass) {
    return null;
  }
  return nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpPort === 465,
    auth: {
      user: config.smtpUser,
      pass: config.smtpPass,
    },
  });
}

export async function sendOrderConfirmationEmails(order: OrderEmailPayload): Promise<void> {
  const transporter = getTransporter();
  const trackUrl = `${config.appUrl}/track?orderId=${encodeURIComponent(order.orderCode)}&phone=${encodeURIComponent(order.phone)}`;

  const itemsHtml = order.items
    .map(
      (i) =>
        `<tr>
          <td style="padding:8px 0;border-bottom:1px solid #eee;">${escapeHtml(i.productName)} &times; ${i.quantity}</td>
          <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">&#8377;${i.lineTotal}</td>
        </tr>`
    )
    .join('');

  const customerHtml = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#182226;background:#FAF8F5;padding:24px;border-radius:12px;">
      <h2 style="margin:0 0 4px;color:#0F4C5C;">Gharzy</h2>
      <p style="margin:0 0 20px;color:#5A676B;font-size:13px;">Smart finds for your ghar</p>
      <div style="background:#ffffff;padding:20px;border-radius:10px;border:1px solid #e6e2dc;">
        <h3 style="margin:0 0 8px;">Thank you, ${escapeHtml(order.customerName)}!</h3>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.5;">
          Your order <strong>${escapeHtml(order.orderCode)}</strong> has been received (${order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online Payment — ' + escapeHtml(order.paymentStatus)}).
        </p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;">
          ${itemsHtml}
          <tr><td style="padding:6px 0;color:#5A676B;">Subtotal</td><td style="text-align:right;">&#8377;${order.subtotal}</td></tr>
          ${order.discountAmount > 0 ? `<tr><td style="padding:6px 0;color:#0F4C5C;">Coupon Discount</td><td style="text-align:right;color:#0F4C5C;">-&#8377;${order.discountAmount}</td></tr>` : ''}
          <tr><td style="padding:6px 0;color:#5A676B;">Shipping</td><td style="text-align:right;">${order.shippingFee === 0 ? 'Free' : '&#8377;' + order.shippingFee}</td></tr>
          ${order.codFee > 0 ? `<tr><td style="padding:6px 0;color:#5A676B;">COD Handling Fee</td><td style="text-align:right;">&#8377;${order.codFee}</td></tr>` : ''}
          <tr><td style="padding:10px 0 0;font-weight:700;border-top:1px solid #ddd;">Total (Incl. all taxes)</td><td style="padding:10px 0 0;font-weight:700;text-align:right;border-top:1px solid #ddd;">&#8377;${order.totalAmount}</td></tr>
        </table>
        <p style="font-size:13px;color:#5A676B;margin:0 0 12px;">
          <strong>Delivering to:</strong><br/>
          ${escapeHtml(order.addressLine)}${order.landmark ? ', ' + escapeHtml(order.landmark) : ''}<br/>
          ${escapeHtml(order.city)}, ${escapeHtml(order.state)} - ${escapeHtml(order.pincode)}<br/>
          Phone: +91 ${escapeHtml(order.phone)}
        </p>
        <a href="${trackUrl}" style="display:inline-block;background:#0F4C5C;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;font-weight:600;">Track Order</a>
      </div>
      <p style="font-size:12px;color:#5A676B;margin-top:18px;line-height:1.5;">
        Need help? WhatsApp +${escapeHtml(config.supportWhatsapp)} or email ${escapeHtml(config.supportEmail)}.<br/>
        ${escapeHtml(config.businessAddress)}
      </p>
    </div>
  `;

  const adminHtml = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;color:#182226;">
      <h3>New Gharzy Order: ${escapeHtml(order.orderCode)} (&#8377;${order.totalAmount})</h3>
      <p><strong>Customer:</strong> ${escapeHtml(order.customerName)} (+91 ${escapeHtml(order.phone)}, ${escapeHtml(order.email)})</p>
      <p><strong>Payment:</strong> ${order.paymentMethod.toUpperCase()} (${escapeHtml(order.paymentStatus)})</p>
      <p><strong>Shipping Address:</strong><br/>${escapeHtml(order.addressLine)}, ${escapeHtml(order.city)}, ${escapeHtml(order.state)} - ${escapeHtml(order.pincode)}</p>
      <ul>
        ${order.items.map((i) => `<li>${escapeHtml(i.productName)} &times; ${i.quantity} = &#8377;${i.lineTotal}</li>`).join('')}
      </ul>
    </div>
  `;

  if (!transporter) {
    console.info(
      `[Gharzy Email Preview] Order ${order.orderCode} confirmation prepared for ${order.email} & admin ${config.supportEmail} (SMTP not configured).`
    );
    return;
  }

  try {
    await Promise.all([
      transporter.sendMail({
        from: config.smtpFrom,
        to: order.email,
        subject: `Gharzy Order Confirmed: ${order.orderCode}`,
        html: customerHtml,
      }),
      transporter.sendMail({
        from: config.smtpFrom,
        to: config.supportEmail,
        subject: `[New Order] ${order.orderCode} — ₹${order.totalAmount} (${order.paymentMethod.toUpperCase()})`,
        html: adminHtml,
      }),
    ]);
  } catch (err) {
    console.error('[Gharzy Email Error]', err);
  }
}
