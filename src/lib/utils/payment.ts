export type PortexPaymentMethod = 'CASH_ON_DELIVERY' | 'ONLINE_PAYMENT';

export const PORTEX_PAYMENT_OPTIONS: ReadonlyArray<{
  id: PortexPaymentMethod;
  label: string;
  description: string;
}> = [
  {
    id: 'CASH_ON_DELIVERY',
    label: 'Cash on Delivery (COD)',
    description: 'Pay when the goods are delivered.',
  },
  {
    id: 'ONLINE_PAYMENT',
    label: 'Online Payment',
    description: 'Secure digital payment through the supported payment gateway.',
  },
];

const ONLINE_ALIASES = new Set([
  'ONLINE_PAYMENT',
  'ONLINE',
  'ONLINE_ESCROW',
  'ONLINE_UPI',
  'RAZORPAY',
  'RAZORPAY_UPI',
  'RAZORPAY_CARD',
  'RAZORPAY_NETBANKING',
  'RAZORPAY_WALLET',
  'UPI',
  'QR',
  'PHONEPE',
  'GPAY',
  'PAYTM',
  'CARD',
  'NETBANKING',
  'NET_BANKING',
  'WALLET',
]);

const COD_ALIASES = new Set([
  'CASH_ON_DELIVERY',
  'COD',
  'CASH',
  'PAY_ON_DELIVERY',
  'CASH_COLLECTED',
]);

const ENTERPRISE_CREDIT_ALIASES = new Set([
  'ENTERPRISE_CREDIT',
  'CORPORATE_CREDIT',
]);

export function normalizePaymentMethod(
  raw?: string | null
): PortexPaymentMethod | null {
  const key = String(raw || '')
    .trim()
    .toUpperCase();
  if (!key) return null;
  if (COD_ALIASES.has(key)) return 'CASH_ON_DELIVERY';
  if (ONLINE_ALIASES.has(key)) return 'ONLINE_PAYMENT';
  return null;
}

export function normalizeCheckoutPaymentMethod(
  raw?: string | null,
  options?: { allowEnterpriseCredit?: boolean }
): string | null {
  const key = String(raw || '')
    .trim()
    .toUpperCase();
  if (!key) return null;
  if (options?.allowEnterpriseCredit && ENTERPRISE_CREDIT_ALIASES.has(key)) {
    return key;
  }
  return normalizePaymentMethod(key);
}

export function formatPaymentMethodLabel(raw?: string | null): string {
  const key = String(raw || '')
    .trim()
    .toUpperCase();
  if (ENTERPRISE_CREDIT_ALIASES.has(key)) return 'Enterprise Credit';
  const normalized = normalizePaymentMethod(key);
  if (normalized === 'CASH_ON_DELIVERY') return 'Cash on Delivery (COD)';
  if (normalized === 'ONLINE_PAYMENT') return 'Online Payment';
  return raw ? String(raw) : 'Online Payment';
}
