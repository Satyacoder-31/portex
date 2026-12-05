import { maskPhoneNumber } from './cryptoUtils';
import type { PlatformDeliveryRecord, PlatformUserRecord } from './platformTypes';

/**
 * Enforces OTP & phone privacy guarantees per authenticated viewer:
 * - Only Customer / Admin / Sender ever see plaintext customerPreviewCode for Pickup/Delivery OTPs.
 * - Drivers NEVER receive OTP plaintext or OTP SHA-256 hashes over API responses.
 */
export function sanitizeDeliveryForViewer(
  del: PlatformDeliveryRecord,
  viewer?: PlatformUserRecord | null
) {
  const isOwnerOrAdmin =
    viewer && (viewer.role === 'ADMIN' || viewer.id === del.customerId);
  const isAssignedDriver = viewer && viewer.id === del.driverId;

  return {
    ...del,
    customerPhone: isOwnerOrAdmin ? del.customerPhone : maskPhoneNumber(del.customerPhone),
    driverPhone:
      isOwnerOrAdmin || isAssignedDriver ? del.driverPhone : maskPhoneNumber(del.driverPhone),
    pickup: {
      ...del.pickup,
      contactPhone:
        isOwnerOrAdmin || isAssignedDriver
          ? del.pickup.contactPhone
          : maskPhoneNumber(del.pickup.contactPhone),
      ...(isOwnerOrAdmin ? { otp: del.otps.pickup.customerPreviewCode } : {}),
    },
    drop: {
      ...del.drop,
      contactPhone:
        isOwnerOrAdmin || isAssignedDriver
          ? del.drop.contactPhone
          : maskPhoneNumber(del.drop.contactPhone),
      ...(isOwnerOrAdmin ? { otp: del.otps.delivery.customerPreviewCode } : {}),
    },
    pickupOtp: isOwnerOrAdmin ? del.otps.pickup.customerPreviewCode : undefined,
    deliveryOtp: isOwnerOrAdmin ? del.otps.delivery.customerPreviewCode : undefined,
    otps: {
      pickup: {
        verifiedAt: del.otps.pickup.verifiedAt,
        attempts: del.otps.pickup.attempts,
        maxAttempts: del.otps.pickup.maxAttempts,
        expiresAt: del.otps.pickup.expiresAt,
        ...(isOwnerOrAdmin ? { code: del.otps.pickup.customerPreviewCode } : {}),
      },
      delivery: {
        verifiedAt: del.otps.delivery.verifiedAt,
        attempts: del.otps.delivery.attempts,
        maxAttempts: del.otps.delivery.maxAttempts,
        expiresAt: del.otps.delivery.expiresAt,
        ...(isOwnerOrAdmin ? { code: del.otps.delivery.customerPreviewCode } : {}),
      },
    },
  };
}
