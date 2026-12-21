import { NextResponse } from 'next/server';
import { requireUser, userHasRole } from '@/lib/server/authService';
import { generateNumericOtp, sha256 } from '@/lib/server/cryptoUtils';
import { dispatchDeliveryToDrivers } from '@/lib/server/dispatchEngine';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import type { BusinessAccountRecord, PlatformDeliveryRecord, RecurringBookingRecord } from '@/lib/server/platformTypes';
import { calculateDynamicFareQuote } from '@/lib/server/pricingEngine';
import type { DeliveryVehicleType } from '@/types';

export const dynamic = 'force-dynamic';

function ensureBusinessAccountForUser(userId: string): BusinessAccountRecord {
  const db = readPlatformDb();
  const existing = db.businessAccounts.find(b => b.ownerUserId === userId);
  if (existing) return existing;

  return mutatePlatformDb(store => {
    const again = store.businessAccounts.find(b => b.ownerUserId === userId);
    if (again) return again;
    const usr = store.users.find(u => u.id === userId);
    const nowIso = new Date().toISOString();
    const created: BusinessAccountRecord = {
      id: `biz_${Date.now()}`,
      ownerUserId: userId,
      companyName: usr?.businessName || `${usr?.fullName || 'Enterprise'} Logistics Desk`,
      gstin: usr?.gstin || '09UNREGISTERED001',
      billingEmail: usr?.email || 'billing@portexlogistics.in',
      billingAddress: `${usr?.city || 'Lucknow'}, India`,
      creditLimit: 50000,
      usedCredit: 0,
      billingCycle: 'MONTHLY',
      docks: [],
      teamMembers: [
        {
          id: `tm_${Date.now()}`,
          name: usr?.fullName || 'Owner',
          email: usr?.email || '',
          role: 'OWNER',
          addedAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.businessAccounts.unshift(created);
    return created;
  });
}

function toCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = await syncPlatformDbFromCloud();
  if (!userHasRole(auth.user, 'ENTERPRISE', db) && auth.user.role !== 'ADMIN') {
    return NextResponse.json({
      success: true,
      needsActivation: true,
      account: null,
      recurringSchedules: [],
      apiKeys: [],
      deliveries: [],
      invoiceSummary: {
        totalShipments: 0,
        monthSpend: 0,
        totalGstInput: 0,
        creditAvailable: 0,
      },
    });
  }

  const { searchParams } = new URL(request.url);
  const exportMode = searchParams.get('export');

  const account = ensureBusinessAccountForUser(auth.user.id);

  const businessDeliveries = db.deliveries.filter(
    d => d.customerId === auth.user.id || d.businessAccountId === account.id
  );

  if (exportMode === 'csv') {
    const headers = [
      'TrackingNo',
      'Date',
      'PickupCity',
      'PickupAddress',
      'DropAddress',
      'Vehicle',
      'DistanceKm',
      'SubtotalINR',
      'GST_INR',
      'TotalINR',
      'Status',
      'PaymentMethod',
    ];
    const rows = businessDeliveries.map(d => [
      d.trackingNumber,
      d.createdAt,
      d.pickup.city,
      d.pickup.address,
      d.drop.address,
      d.vehicleName,
      d.distanceKm,
      d.pricing.subtotal,
      d.pricing.gstAmount,
      d.pricing.totalAmount,
      d.status,
      d.paymentMethod,
    ]);
    const csv = [headers.map(toCsvCell).join(','), ...rows.map(r => r.map(toCsvCell).join(','))].join('\n');
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="portex_business_expenses_${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const recurringSchedules = db.recurringBookings.filter(
    r => r.userId === auth.user.id || r.businessAccountId === account.id
  );
  const apiKeys = db.enterpriseApiKeys.filter(
    k => k.userId === auth.user.id || k.businessAccountId === account.id
  );

  const monthSpend = businessDeliveries
    .filter(d => d.status !== 'CANCELLED')
    .reduce((acc, d) => acc + d.pricing.totalAmount, 0);
  const totalGstInput = businessDeliveries
    .filter(d => d.status !== 'CANCELLED')
    .reduce((acc, d) => acc + d.pricing.gstAmount, 0);

  return NextResponse.json({
    success: true,
    account,
    recurringSchedules,
    apiKeys,
    deliveries: businessDeliveries.slice(0, 50),
    invoiceSummary: {
      totalShipments: businessDeliveries.length,
      monthSpend: Math.round(monthSpend * 100) / 100,
      totalGstInput: Math.round(totalGstInput * 100) / 100,
      creditAvailable: Math.max(0, Math.round((account.creditLimit - account.usedCredit) * 100) / 100),
    },
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const dbCheck = await syncPlatformDbFromCloud();
  if (!userHasRole(auth.user, 'ENTERPRISE', dbCheck) && auth.user.role !== 'ADMIN') {
    return NextResponse.json(
      { success: false, error: 'Business (B2B) profile is not activated on this account yet.' },
      { status: 403 }
    );
  }

  const response = await (async (): Promise<NextResponse> => {
  try {
    const body = await request.json();
    const action = body.action;
    const account = ensureBusinessAccountForUser(auth.user.id);
    const nowIso = new Date().toISOString();

    if (action === 'saveProfile') {
      const updated = mutatePlatformDb(db => {
        const target = db.businessAccounts.find(b => b.id === account.id);
        if (!target) return null;
        if (typeof body.companyName === 'string' && body.companyName.trim()) target.companyName = body.companyName.trim();
        if (typeof body.gstin === 'string' && body.gstin.trim()) target.gstin = body.gstin.trim().toUpperCase();
        if (typeof body.billingEmail === 'string' && body.billingEmail.trim()) target.billingEmail = body.billingEmail.trim().toLowerCase();
        if (typeof body.billingAddress === 'string' && body.billingAddress.trim()) target.billingAddress = body.billingAddress.trim();
        if (typeof body.businessDescription === 'string') target.businessDescription = body.businessDescription.trim();
        if (typeof body.contactPhone === 'string' && body.contactPhone.trim()) target.contactPhone = body.contactPhone.trim();
        if (typeof body.city === 'string' && body.city.trim()) target.city = body.city.trim();
        if (typeof body.state === 'string') target.state = body.state.trim();
        if (typeof body.pincode === 'string') target.pincode = body.pincode.trim();
        if (body.removeBusinessLogo === true) {
          target.businessLogoUrl = undefined;
        } else if (typeof body.businessLogoUrl === 'string' && body.businessLogoUrl.trim()) {
          target.businessLogoUrl = body.businessLogoUrl.trim();
        }
        if (typeof body.bulkPurchasingEnabled === 'boolean') target.bulkPurchasingEnabled = body.bulkPurchasingEnabled;
        if (typeof body.bulkSellingEnabled === 'boolean') target.bulkSellingEnabled = body.bulkSellingEnabled;
        if (body.billingCycle) target.billingCycle = body.billingCycle;
        target.updatedAt = nowIso;
        return target;
      });
      return NextResponse.json({ success: true, account: updated });
    }

    if (action === 'createEnquiry') {
      const subject = String(body.subject || '').trim();
      const productOrCargo = String(body.productOrCargo || '').trim();
      const quantity = String(body.quantity || '1 Lot').trim();
      if (!subject || !productOrCargo) {
        return NextResponse.json({ success: false, error: 'Enquiry subject and product/cargo details are required.' }, { status: 400 });
      }
      const updated = mutatePlatformDb(db => {
        const target = db.businessAccounts.find(b => b.id === account.id);
        if (!target) return null;
        if (!Array.isArray(target.enquiries)) target.enquiries = [];
        target.enquiries.unshift({
          id: `enq_${Date.now()}`,
          subject,
          productOrCargo,
          quantity,
          status: 'OPEN',
          createdAt: nowIso,
        });
        target.updatedAt = nowIso;
        return target;
      });
      return NextResponse.json({ success: true, account: updated });
    }

    if (action === 'addDock') {
      const updated = mutatePlatformDb(db => {
        const target = db.businessAccounts.find(b => b.id === account.id);
        if (!target) return null;
        target.docks.unshift({
          id: `dock_${Date.now()}`,
          name: String(body.name || 'Warehouse Dock'),
          address: String(body.address || 'Lucknow Hub'),
          city: String(body.city || 'Lucknow'),
          lat: Number(body.lat) || 26.8467,
          lng: Number(body.lng) || 80.9462,
          contactName: String(body.contactName || auth.user.fullName),
          contactPhone: String(body.contactPhone || auth.user.phone),
        });
        target.updatedAt = nowIso;
        return target;
      });
      return NextResponse.json({ success: true, account: updated });
    }

    if (action === 'addTeamMember') {
      const updated = mutatePlatformDb(db => {
        const target = db.businessAccounts.find(b => b.id === account.id);
        if (!target) return null;
        target.teamMembers.push({
          id: `tm_${Date.now()}`,
          name: String(body.name || 'Staff Dispatcher'),
          email: String(body.email || ''),
          role: (body.role || 'DISPATCHER') as 'OWNER' | 'DISPATCHER' | 'ACCOUNTANT' | 'VIEWER',
          addedAt: nowIso,
        });
        target.updatedAt = nowIso;
        return target;
      });
      return NextResponse.json({ success: true, account: updated });
    }

    if (action === 'createApiKey') {
      const rawKey = `prtx_ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const keyRec = mutatePlatformDb(db => {
        const rec = {
          id: `eak_${Date.now()}`,
          userId: auth.user.id,
          businessAccountId: account.id,
          name: String(body.name || 'Logistics API Key'),
          keyHash: sha256(rawKey),
          keyPrefix: `${rawKey.slice(0, 14)}...`,
          rawKeyPreview: rawKey,
          webhookUrl: body.webhookUrl ? String(body.webhookUrl) : undefined,
          isActive: true,
          usageCount: 0,
          rateLimitPerMin: 120,
          createdAt: nowIso,
        };
        db.enterpriseApiKeys.unshift(rec);
        return rec;
      });
      return NextResponse.json({ success: true, apiKey: keyRec, rawKey });
    }

    if (action === 'revokeApiKey' && body.keyId) {
      mutatePlatformDb(db => {
        const k = db.enterpriseApiKeys.find(x => x.id === body.keyId && x.userId === auth.user.id);
        if (k) k.isActive = false;
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'createRecurring') {
      const schedule = mutatePlatformDb(db => {
        const rec: RecurringBookingRecord = {
          id: `rec_${Date.now()}`,
          userId: auth.user.id,
          businessAccountId: account.id,
          title: String(body.title || 'Scheduled Route Dispatch'),
          frequency: (body.frequency || 'WEEKLY') as 'DAILY' | 'WEEKLY' | 'MONTHLY',
          vehicleType: (body.vehicleType || 'TATA_ACE_MINI_TRUCK') as DeliveryVehicleType,
          pickup: {
            address: String(body.pickup?.address || 'Hazratganj Hub, Lucknow'),
            city: String(body.pickup?.city || 'Lucknow'),
            contactName: String(body.pickup?.contactName || auth.user.fullName),
            contactPhone: String(body.pickup?.contactPhone || auth.user.phone),
            lat: Number(body.pickup?.lat) || 26.8467,
            lng: Number(body.pickup?.lng) || 80.9462,
          },
          drop: {
            address: String(body.drop?.address || 'Aliganj Sector-I, Lucknow'),
            city: String(body.drop?.city || 'Lucknow'),
            contactName: String(body.drop?.contactName || 'Receiver'),
            contactPhone: String(body.drop?.contactPhone || '+91 98765 00001'),
            lat: Number(body.drop?.lat) || 26.8854,
            lng: Number(body.drop?.lng) || 80.9452,
          },
          packageType: String(body.packageType || 'Scheduled Commercial Freight'),
          packageCategory: String(body.packageCategory || 'Commercial Goods'),
          packageWeightKg: Math.max(1, Number(body.packageWeightKg) || 50),
          isActive: true,
          nextRunAt: body.nextRunAt ? String(body.nextRunAt) : new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          totalRuns: 0,
          createdAt: nowIso,
        };
        db.recurringBookings.unshift(rec);
        return rec;
      });
      return NextResponse.json({ success: true, schedule });
    }

    if (action === 'toggleRecurring' && body.scheduleId) {
      const schedule = mutatePlatformDb(db => {
        const s = db.recurringBookings.find(x => x.id === body.scheduleId && x.userId === auth.user.id);
        if (!s) return null;
        s.isActive = !s.isActive;
        return s;
      });
      return NextResponse.json({ success: true, schedule });
    }

    if (action === 'bulkCsvBooking') {
      const csvText = String(body.csvText || '').trim();
      if (!csvText) {
        return NextResponse.json({ success: false, error: 'CSV rows are required.' }, { status: 400 });
      }
      const lines = csvText
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);

      const dataLines = lines[0]?.toLowerCase().includes('pickupaddress') ? lines.slice(1) : lines;
      const createdBookings: PlatformDeliveryRecord[] = [];
      const errors: Array<{ row: number; error: string }> = [];

      for (let i = 0; i < Math.min(dataLines.length, 25); i++) {
        const cols = dataLines[i].split(',').map(c => c.trim());
        const [
          pickupAddress,
          pickupLatStr,
          pickupLngStr,
          dropAddress,
          dropLatStr,
          dropLngStr,
          vehicleTypeRaw,
          weightRaw,
          packageType,
          receiverPhone,
        ] = cols;

        if (!pickupAddress || !dropAddress) {
          errors.push({ row: i + 1, error: 'Missing pickupAddress or dropAddress' });
          continue;
        }

        const vehicleType = (vehicleTypeRaw || 'TATA_ACE_MINI_TRUCK') as DeliveryVehicleType;
        const weightKg = Math.max(1, Number(weightRaw) || 25);
        const pickupLat = Number(pickupLatStr) || 26.8467;
        const pickupLng = Number(pickupLngStr) || 80.9462;
        const dropLat = Number(dropLatStr) || 26.8854;
        const dropLng = Number(dropLngStr) || 80.9452;

        const quote = await calculateDynamicFareQuote({
          pickup: { lat: pickupLat, lng: pickupLng, city: 'Lucknow' },
          drop: { lat: dropLat, lng: dropLng, city: 'Lucknow' },
          vehicleType,
          weightKg,
          userId: auth.user.id,
        });
        const chosen = quote.quotes.find(q => q.vehicle.type === vehicleType) || quote.selectedQuote;
        const otpExpiry = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
        const pickupOtp = generateNumericOtp(4);
        const deliveryOtp = generateNumericOtp(4);
        const deliveryId = `del-biz-${Date.now()}-${i}`;
        const trackingNumber = `PRTX-B${Math.floor(1000 + Math.random() * 9000)}-LKO`;

        const booking: PlatformDeliveryRecord = {
          id: deliveryId,
          trackingNumber,
          customerId: auth.user.id,
          customerName: account.companyName,
          customerPhone: auth.user.phone,
          businessAccountId: account.id,
          vehicleType: chosen.vehicle.type,
          vehicleName: chosen.vehicle.name,
          status: 'BOOKING_CREATED',
          pickup: {
            address: pickupAddress,
            city: 'Lucknow',
            contactName: account.companyName,
            contactPhone: auth.user.phone,
            lat: pickupLat,
            lng: pickupLng,
          },
          drop: {
            address: dropAddress,
            city: 'Lucknow',
            contactName: 'Consignee Dock',
            contactPhone: receiverPhone || auth.user.phone,
            lat: dropLat,
            lng: dropLng,
          },
          stops: [
            {
              id: `stp_${deliveryId}_0`,
              stopOrder: 0,
              stopType: 'PICKUP',
              address: pickupAddress,
              lat: pickupLat,
              lng: pickupLng,
            },
            {
              id: `stp_${deliveryId}_1`,
              stopOrder: 1,
              stopType: 'DROP',
              address: dropAddress,
              lat: dropLat,
              lng: dropLng,
            },
          ],
          packageType: packageType || 'Commercial Bulk Manifest',
          packageCategory: 'Commercial Goods',
          packageWeightKg: weightKg,
          packageQuantity: 1,
          dimensions: chosen.vehicle.dimensionsLabel,
          parcelPhotos: [],
          needLoadingHelper: false,
          distanceKm: quote.distanceKm,
          durationMins: chosen.pricing.estimatedEtaMins,
          routeSource: quote.routeSource,
          pricingVersion: quote.pricingVersion,
          pricing: chosen.pricing,
          paymentMethod: 'ENTERPRISE_CREDIT',
          paymentStatus: 'PAID',
          dispatchRadiusKm: 12,
          dispatchAttempts: 0,
          otps: {
            pickup: {
              otpType: 'PICKUP',
              otpHash: sha256(pickupOtp),
              attempts: 0,
              maxAttempts: 5,
              expiresAt: otpExpiry,
              customerPreviewCode: pickupOtp,
            },
            delivery: {
              otpType: 'DELIVERY',
              otpHash: sha256(deliveryOtp),
              attempts: 0,
              maxAttempts: 5,
              expiresAt: otpExpiry,
              customerPreviewCode: deliveryOtp,
            },
          },
          timeline: [
            {
              stage: 'BOOKING_CREATED',
              timestamp: nowIso,
              label: `Enterprise Bulk Dispatch (${account.companyName})`,
              completed: true,
            },
          ],
          locationHistory: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        mutatePlatformDb(db => {
          db.deliveries.unshift(booking);
          const biz = db.businessAccounts.find(b => b.id === account.id);
          if (biz) biz.usedCredit = Math.round((biz.usedCredit + chosen.pricing.totalAmount) * 100) / 100;
        });

        dispatchDeliveryToDrivers(deliveryId);
        createdBookings.push(booking);
      }

      if (createdBookings.length > 0) {
        sendPlatformNotification({
          userId: auth.user.id,
          title: `Bulk CSV Dispatch (${createdBookings.length} Shipments)`,
          message: `Created and broadcasted ${createdBookings.length} shipments under ${account.companyName}.`,
          type: 'DELIVERY',
          actionUrl: '/business',
          channels: ['IN_APP'],
        });
      }

      return NextResponse.json({
        success: true,
        createdCount: createdBookings.length,
        errors,
        bookings: createdBookings.map(b => ({
          id: b.id,
          trackingNumber: b.trackingNumber,
          totalAmount: b.pricing.totalAmount,
          status: b.status,
        })),
      });
    }

    return NextResponse.json({ success: false, error: 'Unsupported business action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
  })();

  if (response.ok) {
    await flushPlatformDbToCloud();
  }
  return response;
}
