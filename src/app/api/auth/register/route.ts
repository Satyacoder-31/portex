import { NextResponse } from 'next/server';
import {
  attachSessionCookies,
  createSessionForUser,
  sanitizeUser,
} from '@/lib/server/authService';
import { hashPassword } from '@/lib/server/cryptoUtils';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, syncPlatformDbFromCloud } from '@/lib/server/platformStore';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import type { DeliveryVehicleType, UserRole } from '@/types';
import type {
  BusinessAccountRecord,
  BuyerProfileRecord,
  DriverPartnerRecord,
  KycDocumentRecord,
  PlatformUserRecord,
  SellerPartnerRecord,
} from '@/lib/server/platformTypes';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const role = (body.role || 'BUYER') as UserRole;

    // Security invariant: NEVER allow public Admin registration
    if (role === 'ADMIN') {
      return NextResponse.json(
        { success: false, error: 'Admin accounts cannot be publicly registered.' },
        { status: 403 }
      );
    }

    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const rawPhone = String(body.phone || '').trim();
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const phone = rawPhone.startsWith('+') ? rawPhone : phoneDigits.length === 10 ? `+91 ${phoneDigits}` : rawPhone;
    const password = String(body.password || '');
    const city = String(body.city || 'Lucknow').trim();

    if (!fullName || !email || phoneDigits.length < 10 || password.length < 6) {
      return NextResponse.json(
        { success: false, error: 'Full name, email, valid 10-digit mobile number, and password (min 6 chars) are required.' },
        { status: 400 }
      );
    }

    const existingDb = await syncPlatformDbFromCloud();
    if (existingDb.users.some(u => u.email.toLowerCase() === email)) {
      return NextResponse.json(
        {
          success: false,
          accountExists: true,
          error: 'An account with this email already exists. Please sign in to link Buyer, Seller, or Business (B2B) profiles under your existing PORTEX account.',
        },
        { status: 409 }
      );
    }
    const last10 = phoneDigits.slice(-10);
    if (existingDb.users.some(u => u.phone.replace(/\D/g, '').slice(-10) === last10)) {
      return NextResponse.json(
        {
          success: false,
          accountExists: true,
          error: 'An account with this mobile number already exists. Please sign in to link additional profiles without creating a duplicate account.',
        },
        { status: 409 }
      );
    }

    const defaultAvatar =
      'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=250&q=80';
    const buyerPhoto =
      typeof body.buyerPhotoUrl === 'string' && body.buyerPhotoUrl.trim()
        ? body.buyerPhotoUrl.trim()
        : typeof body.avatarUrl === 'string' && body.avatarUrl.trim()
        ? body.avatarUrl.trim()
        : defaultAvatar;
    const sellerPhoto =
      typeof body.sellerPhotoUrl === 'string' && body.sellerPhotoUrl.trim()
        ? body.sellerPhotoUrl.trim()
        : typeof body.profilePhotoUrl === 'string' && body.profilePhotoUrl.trim()
        ? body.profilePhotoUrl.trim()
        : undefined;
    const shopLogo =
      typeof body.shopLogoUrl === 'string' && body.shopLogoUrl.trim()
        ? body.shopLogoUrl.trim()
        : undefined;
    const businessLogo =
      typeof body.businessLogoUrl === 'string' && body.businessLogoUrl.trim()
        ? body.businessLogoUrl.trim()
        : undefined;

    const nowIso = new Date().toISOString();
    const userId = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newUser: PlatformUserRecord = {
      id: userId,
      email,
      phone,
      fullName,
      passwordHash: hashPassword(password),
      avatarUrl:
        role === 'SELLER'
          ? sellerPhoto || body.avatarUrl || defaultAvatar
          : role === 'ENTERPRISE'
          ? businessLogo || body.avatarUrl || defaultAvatar
          : buyerPhoto,
      role,
      enabledRoles: [role],
      city,
      isVerified: role === 'BUYER',
      phoneVerified: Boolean(body.phoneVerified),
      emailVerified: false,
      tokenVersion: 1,
      twoFactorEnabled: false,
      walletBalance: 0,
      loyaltyPoints: 50,
      referralCode: `PRTX${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      isSuspended: false,
      businessName: body.businessName || body.companyName || undefined,
      gstin: body.gstin ? String(body.gstin).trim().toUpperCase() : undefined,
      notifPrefs: { sms: true, email: true, push: true, whatsapp: false },
      createdAt: nowIso,
    };

    let driverProfile: DriverPartnerRecord | null = null;
    let sellerProfile: SellerPartnerRecord | null = null;
    let buyerProfile: BuyerProfileRecord | null = null;
    let businessProfile: BusinessAccountRecord | null = null;
    const kycDocs: KycDocumentRecord[] = [];

    if (role === 'BUYER' || body.activateBuyerToo === true) {
      newUser.enabledRoles = Array.from(new Set([...(newUser.enabledRoles || [role]), 'BUYER' as UserRole]));
      buyerProfile = {
        id: `byr_${userId}`,
        userId,
        displayName: String(body.buyerName || fullName).trim(),
        profilePhotoUrl: buyerPhoto,
        contactEmail: email,
        contactPhone: phone,
        city,
        state: body.state ? String(body.state).trim() : undefined,
        pincode: body.pincode ? String(body.pincode).trim() : undefined,
        preferredPayment: 'UPI',
        savedProductIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    if (role === 'DRIVER') {
      const vehicleType = (body.vehicleType || 'TATA_ACE_MINI_TRUCK') as DeliveryVehicleType;
      const vehConfig = existingDb.vehicleCategories.find(v => v.type === vehicleType);

      if (!body.drivingLicense || !body.rcNumber || !body.aadhaarNumber || !body.panNumber) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Driver onboarding requires Aadhaar, PAN, Driving Licence, and Vehicle RC numbers.',
          },
          { status: 400 }
        );
      }

      const aadhaarDigits = String(body.aadhaarNumber).replace(/\s+/g, '');
      const aadhaarMasked = `XXXX-XXXX-${aadhaarDigits.slice(-4) || '0000'}`;

      driverProfile = {
        id: `drv_${Date.now()}`,
        userId,
        fullName,
        phone,
        email,
        avatarUrl: newUser.avatarUrl,
        isOnline: false,
        isOnDuty: false,
        currentLat: Number(body.lat) || 26.8467,
        currentLng: Number(body.lng) || 80.9462,
        currentHeading: 0,
        currentSpeedKmph: 0,
        rating: 5.0,
        totalTrips: 0,
        kycStatus: 'PENDING_REVIEW',
        vehicleType,
        vehicleModel: String(body.vehicleModel || vehConfig?.name || 'Commercial Carrier'),
        vehicleRegNumber: String(body.rcNumber).toUpperCase(),
        maxPayloadKg: vehConfig?.maxPayloadKg || 750,
        aadhaarMasked,
        panNumber: String(body.panNumber).toUpperCase(),
        drivingLicense: String(body.drivingLicense).toUpperCase(),
        rcNumber: String(body.rcNumber).toUpperCase(),
        insuranceNumber: String(body.insuranceNumber || 'PENDING-INS'),
        fitnessCertNo: String(body.fitnessCertNo || 'PENDING-FIT'),
        pollutionCertNo: String(body.pollutionCertNo || 'PENDING-PUC'),
        bankAccountNo: String(body.bankAccountNo || ''),
        bankIfsc: String(body.bankIfsc || '').toUpperCase(),
        emergencyContact: String(body.emergencyContact || ''),
        preferredArea: String(body.preferredArea || city),
        totalEarnings: 0,
        incentivesEarned: 0,
        commissionPaid: 0,
        updatedAt: nowIso,
      };

      const docPairs: Array<[string, string, string | undefined]> = [
        ['AADHAAR', aadhaarMasked, body.aadhaarDocUrl],
        ['PAN', driverProfile.panNumber, body.panDocUrl],
        ['DRIVING_LICENCE', driverProfile.drivingLicense, body.licenseDocUrl],
        ['VEHICLE_RC', driverProfile.rcNumber, body.rcDocUrl],
        ['VEHICLE_INSURANCE', driverProfile.insuranceNumber, body.insuranceDocUrl],
        ['FITNESS_CERTIFICATE', driverProfile.fitnessCertNo, body.fitnessDocUrl],
        ['POLLUTION_CERTIFICATE', driverProfile.pollutionCertNo, body.pollutionDocUrl],
      ];

      for (const [docType, docNumber, docUrl] of docPairs) {
        if (!docNumber) continue;
        kycDocs.push({
          id: `kyc_${Date.now()}_${docType}_${Math.random().toString(36).slice(2, 5)}`,
          userId,
          docType,
          docNumber,
          fileUrl:
            docUrl ||
            'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=500&q=80',
          status: 'PENDING_REVIEW',
          createdAt: nowIso,
        });
      }
    }

    if (role === 'SELLER' || body.activateSellerToo === true) {
      newUser.enabledRoles = Array.from(new Set([...(newUser.enabledRoles || [role]), 'SELLER' as UserRole]));
      const sellerType = body.sellerType === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL';
      sellerProfile = {
        id: `sel_${Date.now()}`,
        userId,
        storeName: String(body.storeName || `${fullName}'s Store`).trim(),
        sellerType,
        storeDescription: body.storeDescription ? String(body.storeDescription).trim() : undefined,
        businessCategory: body.businessCategory ? String(body.businessCategory).trim() : undefined,
        badgeType: 'PENDING_KYC_SELLER',
        kycStatus: 'PENDING_REVIEW',
        address: body.address ? String(body.address).trim() : undefined,
        city,
        state: body.state ? String(body.state).trim() : undefined,
        pincode: body.pincode ? String(body.pincode).trim() : undefined,
        businessEmail: body.businessEmail ? String(body.businessEmail).trim().toLowerCase() : email,
        contactPhone: body.contactPhone ? String(body.contactPhone).trim() : phone,
        website: body.website ? String(body.website).trim() : undefined,
        profilePhotoUrl: sellerPhoto || newUser.avatarUrl,
        shopLogoUrl: shopLogo,
        identityDocType: String(body.identityDocType || 'AADHAAR'),
        identityDocNumber: body.identityDocNumber ? String(body.identityDocNumber).trim() : undefined,
        panNumber: String(body.panNumber || 'PENDING').toUpperCase(),
        gstin: body.gstin ? String(body.gstin).toUpperCase() : undefined,
        bankAccountNo: String(body.bankAccountNo || ''),
        bankIfsc: String(body.bankIfsc || '').toUpperCase(),
        upiId: String(body.upiId || ''),
        totalSalesCount: 0,
        totalRevenue: 0,
        responseRate: 100,
        trustScore: 85,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const sellerPan = String(body.panNumber || '').trim().toUpperCase();
      if (sellerPan) {
        kycDocs.push({
          id: `kyc_sel_pan_${Date.now()}`,
          userId,
          docType: 'SELLER_PAN_CARD',
          docNumber: sellerPan,
          fileUrl: body.businessDocUrl ? String(body.businessDocUrl) : '',
          status: 'PENDING_REVIEW',
          createdAt: nowIso,
        });
      }
      if (body.identityDocNumber) {
        kycDocs.push({
          id: `kyc_sel_id_${Date.now() + 1}`,
          userId,
          docType: `SELLER_IDENTITY_${sellerProfile.identityDocType || 'ID'}`,
          docNumber: String(body.identityDocNumber).trim(),
          fileUrl: body.identityDocUrl ? String(body.identityDocUrl) : '',
          status: 'PENDING_REVIEW',
          createdAt: nowIso,
        });
      }
    }

    if (role === 'ENTERPRISE' || body.activateBusinessToo === true) {
      const companyName = String(body.companyName || body.businessName || `${fullName} Enterprises`).trim();
      const gstinUpper = body.gstin ? String(body.gstin).trim().toUpperCase() : 'UNREGISTERED';
      const billingAddress = String(body.billingAddress || body.address || `${city}, Uttar Pradesh`).trim();
      newUser.enabledRoles = Array.from(new Set([...(newUser.enabledRoles || [role]), 'ENTERPRISE' as UserRole]));
      newUser.businessName = companyName;
      if (body.gstin) newUser.gstin = gstinUpper;

      businessProfile = {
        id: `biz_${Date.now()}`,
        ownerUserId: userId,
        companyName,
        businessLogoUrl: businessLogo,
        businessDescription: body.businessDescription ? String(body.businessDescription).trim() : undefined,
        gstin: gstinUpper,
        billingEmail: body.billingEmail ? String(body.billingEmail).trim().toLowerCase() : email,
        contactPhone: body.businessPhone ? String(body.businessPhone).trim() : phone,
        billingAddress,
        city,
        state: body.state ? String(body.state).trim() : undefined,
        pincode: body.pincode ? String(body.pincode).trim() : undefined,
        verificationStatus: 'PENDING_REVIEW',
        bulkPurchasingEnabled: body.bulkPurchasingEnabled !== false,
        bulkSellingEnabled: body.bulkSellingEnabled !== false,
        enquiries: [],
        creditLimit: 50000,
        usedCredit: 0,
        billingCycle: 'MONTHLY',
        docks: [],
        teamMembers: [
          {
            id: `tm_${Date.now()}`,
            name: fullName,
            email,
            role: 'OWNER',
            addedAt: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      kycDocs.push({
        id: `kyc_biz_${Date.now()}`,
        userId,
        docType: 'BUSINESS_GSTIN',
        docNumber: gstinUpper,
        fileUrl: body.businessDocUrl ? String(body.businessDocUrl) : '',
        status: 'PENDING_REVIEW',
        createdAt: nowIso,
      });
    }

    mutatePlatformDb(db => {
      db.users.unshift(newUser);
      if (driverProfile) db.drivers.unshift(driverProfile);
      if (sellerProfile) db.sellers.unshift(sellerProfile);
      if (buyerProfile) db.buyerProfiles.unshift(buyerProfile);
      if (businessProfile) db.businessAccounts.unshift(businessProfile);
      if (kycDocs.length > 0) db.kycDocuments.unshift(...kycDocs);

      db.userSubscriptions.push({
        id: `usub_${Date.now()}`,
        userId,
        planCode: 'FREE',
        planName: 'Standard Free',
        status: 'ACTIVE',
        pricePaid: 0,
        startsAt: nowIso,
        expiresAt: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
        autoRenew: true,
      });
    });

    sendPlatformNotification({
      userId,
      title: `Welcome to PORTEX (${role})`,
      message:
        role === 'DRIVER' || role === 'SELLER' || role === 'ENTERPRISE'
          ? 'Your account and verification documents are under review by Operations Admin.'
          : 'Your account is active. You can book Porter vehicles or shop Verified Marketplace deals.',
      type: 'REGISTRATION',
      actionUrl: role === 'DRIVER' ? '/driver' : role === 'ENTERPRISE' ? '/business' : '/dashboard',
      channels: ['IN_APP', 'EMAIL', 'SMS'],
    });

    const { signedToken } = createSessionForUser(newUser, request);
    const flushed = await flushPlatformDbToCloud();
    if (!flushed) {
      // Roll back isolate-only records so failed cloud writes never leave ghost accounts
      mutatePlatformDb(db => {
        db.users = db.users.filter(u => u.id !== userId);
        db.drivers = db.drivers.filter(d => d.userId !== userId);
        db.sellers = db.sellers.filter(s => s.userId !== userId);
        db.buyerProfiles = db.buyerProfiles.filter(b => b.userId !== userId);
        db.businessAccounts = db.businessAccounts.filter(b => b.ownerUserId !== userId);
        db.kycDocuments = db.kycDocuments.filter(k => k.userId !== userId);
        db.userSubscriptions = db.userSubscriptions.filter(s => s.userId !== userId);
        db.sessions = db.sessions.filter(s => s.userId !== userId);
        db.notifications = db.notifications.filter(n => n.userId !== userId);
      });
      return NextResponse.json(
        {
          success: false,
          error:
            'Could not save your account to cloud database right now. Please try again in a moment (if Supabase shows quota restricted, restore egress quota first).',
        },
        { status: 503 }
      );
    }
    const res = NextResponse.json(
      {
        success: true,
        sessionToken: signedToken,
        user: sanitizeUser(newUser),
        enabledRoles: newUser.enabledRoles,
        buyerProfile,
        driverProfile,
        sellerProfile,
        businessProfile,
        pendingApproval: role === 'DRIVER' || role === 'SELLER' || role === 'ENTERPRISE',
      },
      { status: 201 }
    );
    return attachSessionCookies(res, signedToken, newUser.role);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Registration failed' }, { status: 400 });
  }
}
