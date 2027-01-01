/**
 * Shared Delivery Lifecycle Status Helpers
 * Maps backend delivery stages to the 10 canonical user-facing labels and guards.
 */

export const TERMINAL_DELIVERY_STATUSES = new Set<string>(['DELIVERED', 'CANCELLED']);

export const PRE_PICKUP_CANCELLABLE_STATUSES = new Set<string>([
  'DRAFT',
  'AWAITING_PAYMENT',
  'BOOKING_CREATED',
  'CONFIRMED',
  'SEARCHING_FOR_DRIVER',
  'DRIVER_ASSIGNED',
  'ACCEPTED',
  'DRIVER_ARRIVING_PICKUP',
  'DRIVER_ARRIVED_PICKUP',
]);

export const POST_PICKUP_STATUSES = new Set<string>([
  'PICKUP_OTP_VERIFIED',
  'ITEM_PICKED_UP',
  'IN_TRANSIT',
  'REACHED_DESTINATION',
  'NEAR_DESTINATION',
  'OUT_FOR_DELIVERY',
  'DELIVERY_OTP_VERIFIED',
  'DELIVERED',
]);

export const CLAIMABLE_DELIVERY_STATUSES = new Set<string>([
  'BOOKING_CREATED',
  'CONFIRMED',
  'SEARCHING_FOR_DRIVER',
]);

export function isTerminalDeliveryStatus(status?: string | null): boolean {
  return TERMINAL_DELIVERY_STATUSES.has(String(status || '').toUpperCase());
}

export function canDriverCancelDelivery(status?: string | null): boolean {
  const s = String(status || '').toUpperCase();
  if (!s || TERMINAL_DELIVERY_STATUSES.has(s) || POST_PICKUP_STATUSES.has(s)) return false;
  return PRE_PICKUP_CANCELLABLE_STATUSES.has(s);
}

export function canCustomerCancelDelivery(status?: string | null): boolean {
  const s = String(status || '').toUpperCase();
  if (!s || TERMINAL_DELIVERY_STATUSES.has(s) || POST_PICKUP_STATUSES.has(s)) return false;
  return PRE_PICKUP_CANCELLABLE_STATUSES.has(s);
}

export function getDeliveryStatusLabel(status?: string | null): string {
  const s = String(status || '').toUpperCase();
  switch (s) {
    case 'DRAFT':
    case 'AWAITING_PAYMENT':
      return 'Awaiting Payment';
    case 'BOOKING_CREATED':
    case 'CONFIRMED':
    case 'SEARCHING_FOR_DRIVER':
      return 'Searching for Driver';
    case 'DRIVER_ASSIGNED':
      return 'Driver Assigned';
    case 'ACCEPTED':
      return 'Accepted';
    case 'DRIVER_ARRIVING_PICKUP':
      return 'Driver Assigned';
    case 'DRIVER_ARRIVED_PICKUP':
      return 'Reached Pickup';
    case 'PICKUP_OTP_VERIFIED':
    case 'ITEM_PICKED_UP':
      return 'Pickup OTP Verified';
    case 'IN_TRANSIT':
      return 'In Transit';
    case 'REACHED_DESTINATION':
    case 'NEAR_DESTINATION':
    case 'OUT_FOR_DELIVERY':
      return 'Reached Destination';
    case 'DELIVERY_OTP_VERIFIED':
      return 'Delivery OTP Verified';
    case 'DELIVERED':
      return 'Completed';
    case 'CANCELLED':
      return 'Cancelled';
    case 'DISPUTED':
      return 'Disputed';
    default:
      return s ? s.replace(/_/g, ' ') : 'Unknown';
  }
}

export function getDeliveryStatusBadgeClasses(status?: string | null): string {
  const s = String(status || '').toUpperCase();
  if (s === 'DELIVERED') {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30';
  }
  if (s === 'CANCELLED') {
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30';
  }
  if (['IN_TRANSIT', 'PICKUP_OTP_VERIFIED', 'ITEM_PICKED_UP', 'REACHED_DESTINATION', 'NEAR_DESTINATION', 'OUT_FOR_DELIVERY', 'DELIVERY_OTP_VERIFIED'].includes(s)) {
    return 'bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6] border border-[#0755C9]/30';
  }
  if (['DRIVER_ASSIGNED', 'ACCEPTED', 'DRIVER_ARRIVING_PICKUP', 'DRIVER_ARRIVED_PICKUP'].includes(s)) {
    return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30';
  }
  return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30';
}
