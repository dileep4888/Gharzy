import crypto from 'node:crypto';
import { config } from '../config.ts';

export function isRazorpayConfigured(): boolean {
  return Boolean(config.razorpayKeyId && config.razorpayKeySecret);
}

export function isRazorpayTestMode(): boolean {
  return config.razorpayKeyId.trim().startsWith('rzp_test_');
}

function getRazorpayAuthHeader(): string {
  return `Basic ${Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64')}`;
}

export interface RazorpayOrderResult {
  id: string;
  amount: number;
  currency: string;
  keyId: string;
  mode: 'live_or_test_api' | 'simulated_preview';
  testMode: boolean;
}

export async function createRazorpayOrder(
  amountInInr: number,
  receipt: string,
  notes: Record<string, string>
): Promise<RazorpayOrderResult> {
  const amountPaise = Math.round(amountInInr * 100);

  if (!isRazorpayConfigured()) {
    const simId = `order_sim_${crypto.randomBytes(6).toString('hex')}`;
    return {
      id: simId,
      amount: amountPaise,
      currency: 'INR',
      keyId: 'rzp_test_preview_mode',
      mode: 'simulated_preview',
      testMode: true,
    };
  }

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: getRazorpayAuthHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      payment_capture: 1,
      notes,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    let description = '';
    try {
      const parsed = JSON.parse(errText) as { error?: { description?: string } };
      description = parsed.error?.description || '';
    } catch {
      // ignore non-JSON error body
    }
    if (response.status === 401) {
      throw new Error('Razorpay authentication failed. Check that RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET match.');
    }
    throw new Error(
      description
        ? `Razorpay error: ${description}`
        : `Razorpay order creation failed (${response.status}).`
    );
  }

  const data = (await response.json()) as { id: string; amount: number; currency: string };
  return {
    id: data.id,
    amount: data.amount,
    currency: data.currency || 'INR',
    keyId: config.razorpayKeyId,
    mode: 'live_or_test_api',
    testMode: isRazorpayTestMode(),
  };
}

export function createSimulatedPaymentSignature(razorpayOrderId: string, razorpayPaymentId: string): string {
  return crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
}

export function verifyRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  razorpaySignature: string
): boolean {
  const secret = isRazorpayConfigured() ? config.razorpayKeySecret : config.jwtSecret;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(razorpaySignature, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

interface RazorpayPaymentEntity {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: string;
  captured?: boolean;
  method?: string;
}

async function captureAuthorizedPayment(
  paymentId: string,
  amountPaise: number
): Promise<RazorpayPaymentEntity | null> {
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/capture`,
    {
      method: 'POST',
      headers: {
        Authorization: getRazorpayAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: amountPaise, currency: 'INR' }),
    }
  );
  if (!res.ok) return null;
  return (await res.json()) as RazorpayPaymentEntity;
}

export async function verifyCapturedRazorpayPayment(params: {
  razorpayPaymentId: string;
  razorpayOrderId: string;
  expectedAmountInr: number;
}): Promise<{ ok: boolean; reason?: string; method?: string }> {
  if (!isRazorpayConfigured()) {
    return { ok: true, method: 'simulated' };
  }

  const expectedPaise = Math.round(params.expectedAmountInr * 100);
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.razorpayPaymentId)}`,
    {
      method: 'GET',
      headers: { Authorization: getRazorpayAuthHeader() },
    }
  );

  if (!res.ok) {
    return { ok: false, reason: 'Could not confirm payment status with Razorpay.' };
  }

  let payment = (await res.json()) as RazorpayPaymentEntity;

  if (payment.order_id !== params.razorpayOrderId) {
    return { ok: false, reason: 'Razorpay payment does not match this order.' };
  }
  if (Number(payment.amount) !== expectedPaise || payment.currency !== 'INR') {
    return { ok: false, reason: 'Payment amount mismatch detected.' };
  }

  if (payment.status === 'authorized') {
    const captured = await captureAuthorizedPayment(payment.id, expectedPaise);
    if (captured) {
      payment = captured;
    }
  }

  if (payment.status !== 'captured') {
    return {
      ok: false,
      reason: `Payment was not completed in Razorpay (status: ${payment.status}).`,
    };
  }

  return { ok: true, method: payment.method };
}

export async function findCapturedPaymentForOrder(
  razorpayOrderId: string,
  expectedAmountInr: number
): Promise<{ paid: boolean; paymentId?: string; latestStatus?: string }> {
  if (!isRazorpayConfigured() || !razorpayOrderId) {
    return { paid: false };
  }

  const expectedPaise = Math.round(expectedAmountInr * 100);
  const res = await fetch(
    `https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}/payments`,
    {
      method: 'GET',
      headers: { Authorization: getRazorpayAuthHeader() },
    }
  );
  if (!res.ok) {
    return { paid: false };
  }

  const data = (await res.json()) as { items?: RazorpayPaymentEntity[] };
  const items = Array.isArray(data.items) ? data.items : [];
  let latestStatus: string | undefined;

  for (const item of items) {
    latestStatus = item.status;
    if (Number(item.amount) !== expectedPaise || item.currency !== 'INR') continue;
    if (item.status === 'captured') {
      return { paid: true, paymentId: item.id, latestStatus: 'captured' };
    }
    if (item.status === 'authorized') {
      const captured = await captureAuthorizedPayment(item.id, expectedPaise);
      if (captured?.status === 'captured') {
        return { paid: true, paymentId: captured.id, latestStatus: 'captured' };
      }
    }
  }

  return { paid: false, latestStatus };
}

export function verifyRazorpayWebhookSignature(rawBody: Buffer, signatureHeader: string): boolean {
  if (!config.razorpayWebhookSecret || !signatureHeader) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', config.razorpayWebhookSecret)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signatureHeader, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
