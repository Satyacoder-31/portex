import { NextResponse } from 'next/server';
import { isPostgresConfigured } from '@/lib/server/prismaClient';
import { isRazorpayConfigured } from '@/lib/server/paymentService';
import { getOlaCredentials } from '@/lib/server/olaMapsClient';
import {
  getActiveCloudBackend,
  getLastCloudSyncError,
  isCloudDbHydrated,
  syncPlatformDbFromCloud,
} from '@/lib/server/platformStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  const db = await syncPlatformDbFromCloud();
  const ola = getOlaCredentials();
  const lastCloudError = getLastCloudSyncError();

  return NextResponse.json({
    success: true,
    status: lastCloudError ? 'DEGRADED' : 'OK',
    timestamp: new Date().toISOString(),
    database: {
      mode: getActiveCloudBackend(),
      hydrated: isCloudDbHydrated(),
      lastError: lastCloudError,
      postgresConfigured: isPostgresConfigured(),
      records: {
        users: db.users.length,
        drivers: db.drivers.length,
        vehicles: db.vehicleCategories.length,
        deliveries: db.deliveries.length,
        listings: db.listings.length,
      },
    },
    integrations: {
      olaMaps: Boolean(ola.apiKey && ola.clientId && ola.clientSecret),
      razorpay: isRazorpayConfigured(),
      googleOAuth: Boolean(process.env.GOOGLE_CLIENT_ID),
      smsProvider: Boolean(process.env.TWILIO_ACCOUNT_SID || process.env.MSG91_AUTH_KEY),
      emailProvider: Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST),
      cloudStorage: Boolean(process.env.CLOUDINARY_URL || process.env.S3_BUCKET),
    },
  });
}
