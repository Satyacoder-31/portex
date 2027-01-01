import { NextResponse } from 'next/server';
import {
  attachSessionCookies,
  clearSessionCookies,
  createSessionForUser,
  getAuthContext,
  getEffectiveRoles,
  requireUser,
  sanitizeUser,
} from '@/lib/server/authService';
import { sendPlatformNotification } from '@/lib/server/notificationService';
import { flushPlatformDbToCloud, mutatePlatformDb, readPlatformDb, reconcilePartnerProfiles, syncPlatformDbFromCloud, writePlatformDb } from '@/lib/server/platformStore';
import { hashPassword, verifyPassword } from '@/lib/server/cryptoUtils';
import type { BusinessAccountRecord, BuyerProfileRecord, KycDocumentRecord, SellerPartnerRecord } from '@/lib/server/platformTypes';
import type { UserRole } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const ctx = await getAuthContext(request);
  if (!ctx) {
    return NextResponse.json({ success: true, authenticated: false, user: null });
  }

  const db = readPlatformDb();
  // Legacy/Google sign-ups may lack a partner profile; create the pending KYC row on the fly
  const repair = reconcilePartnerProfiles(db);
  if (repair.createdDrivers || repair.createdSellers || repair.createdDocs || repair.updatedDocs) {
    writePlatformDb(db);
    await flushPlatformDbToCloud(db);
  }
  const driverProfile = db.drivers.find(d => d.userId === ctx.user.id) || null;
  const sellerProfile = db.sellers.find(s => s.userId === ctx.user.id) || null;
  const buyerProfile = db.buyerProfiles.find(b => b.userId === ctx.user.id) || null;
  const businessProfile = db.businessAccounts.find(b => b.ownerUserId === ctx.user.id) || null;
  const enabledRoles = getEffectiveRoles(ctx.user, db);
  const addresses = db.addresses.filter(a => a.userId === ctx.user.id);
  const paymentMethods = db.paymentMethods.filter(p => p.userId === ctx.user.id);
  const subscription =
    db.userSubscriptions.find(s => s.userId === ctx.user.id && s.status === 'ACTIVE') || null;
  const unreadNotifications = db.notifications.filter(
    n => n.userId === ctx.user.id && !n.isRead
  ).length;
  const activeSessions = db.sessions.filter(s => s.userId === ctx.user.id && !s.revokedAt).length;
  const referralTransactions = db.referralTransactions.filter(r => r.referrerUserId === ctx.user.id);
  const favorites = db.favorites?.[ctx.user.id] || [];
  const buyerOrders = db.orders.filter(o => o.buyerId === ctx.user.id);
  const sellerListingsCount = db.listings.filter(l => l.sellerId === ctx.user.id).length;

  return NextResponse.json({
    success: true,
    authenticated: true,
    user: sanitizeUser(ctx.user, db),
    enabledRoles,
    buyerProfile,
    driverProfile,
    sellerProfile,
    businessProfile,
    addresses,
    paymentMethods,
    favorites,
    buyerOrdersCount: buyerOrders.length,
    sellerListingsCount,
    subscription,
    unreadNotifications,
    activeSessions,
    referralTransactions,
    pricingVersion: db.settings.pricingVersion,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const nowIso = new Date().toISOString();
    const result = mutatePlatformDb<{ user: any; buyerProfile: BuyerProfileRecord | null; enabledRoles: UserRole[] } | null>(db => {
      const user = db.users.find(u => u.id === auth.user.id);
      if (!user) return null;

      if (typeof body.fullName === 'string' && body.fullName.trim()) {
        user.fullName = body.fullName.trim();
      }
      if (typeof body.phone === 'string' && body.phone.trim()) {
        user.phone = body.phone.trim();
      }
      if (typeof body.city === 'string' && body.city.trim()) {
        user.city = body.city.trim();
      }
      if (typeof body.avatarUrl === 'string' && body.avatarUrl.trim() && !body.buyerProfile) {
        user.avatarUrl = body.avatarUrl.trim();
      }
      if (typeof body.businessName === 'string') {
        user.businessName = body.businessName.trim();
      }
      if (typeof body.gstin === 'string') {
        user.gstin = body.gstin.trim().toUpperCase();
      }
      if (body.notifPrefs && typeof body.notifPrefs === 'object') {
        user.notifPrefs = {
          sms: Boolean(body.notifPrefs.sms),
          email: Boolean(body.notifPrefs.email),
          push: Boolean(body.notifPrefs.push),
          whatsapp: Boolean(body.notifPrefs.whatsapp),
        };
      }
      if (typeof body.newPassword === 'string' && body.newPassword.length >= 6) {
        if (typeof body.currentPassword === 'string' && !verifyPassword(body.currentPassword, user.passwordHash)) {
          throw new Error('Current password is incorrect.');
        }
        user.passwordHash = hashPassword(body.newPassword);
      }

      // Independent Buyer Profile update (never modifies Seller profile photo or shop logo)
      let buyerProfile = db.buyerProfiles.find(b => b.userId === auth.user.id) || null;
      if (body.buyerProfile && typeof body.buyerProfile === 'object') {
        const bp = body.buyerProfile;
        if (!buyerProfile) {
          if (!getEffectiveRoles(user, db).includes('BUYER')) {
            throw new Error('Buyer profile is not activated on this account yet.');
          }
          buyerProfile = {
            id: `byr_${user.id}`,
            userId: user.id,
            displayName: String(bp.displayName || user.fullName).trim(),
            profilePhotoUrl: bp.removePhoto ? '' : String(bp.profilePhotoUrl || user.avatarUrl || ''),
            contactEmail: bp.contactEmail ? String(bp.contactEmail).trim().toLowerCase() : user.email,
            contactPhone: bp.contactPhone ? String(bp.contactPhone).trim() : user.phone,
            city: bp.city ? String(bp.city).trim() : user.city,
            state: bp.state ? String(bp.state).trim() : undefined,
            pincode: bp.pincode ? String(bp.pincode).trim() : undefined,
            preferredPayment: bp.preferredPayment || 'UPI',
            savedProductIds: Array.isArray(bp.savedProductIds) ? bp.savedProductIds : (db.favorites?.[user.id] || []),
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          db.buyerProfiles.unshift(buyerProfile);
        } else {
          if (typeof bp.displayName === 'string' && bp.displayName.trim()) {
            buyerProfile.displayName = bp.displayName.trim();
          }
          if (bp.removePhoto === true) {
            buyerProfile.profilePhotoUrl = '';
          } else if (typeof bp.profilePhotoUrl === 'string') {
            buyerProfile.profilePhotoUrl = bp.profilePhotoUrl.trim();
          }
          if (typeof bp.contactEmail === 'string' && bp.contactEmail.trim()) {
            buyerProfile.contactEmail = bp.contactEmail.trim().toLowerCase();
          }
          if (typeof bp.contactPhone === 'string' && bp.contactPhone.trim()) {
            buyerProfile.contactPhone = bp.contactPhone.trim();
          }
          if (typeof bp.city === 'string' && bp.city.trim()) {
            buyerProfile.city = bp.city.trim();
          }
          if (typeof bp.state === 'string') {
            buyerProfile.state = bp.state.trim();
          }
          if (typeof bp.pincode === 'string') {
            buyerProfile.pincode = bp.pincode.trim();
          }
          if (bp.preferredPayment) {
            buyerProfile.preferredPayment = bp.preferredPayment;
          }
          if (Array.isArray(bp.savedProductIds)) {
            buyerProfile.savedProductIds = bp.savedProductIds;
            db.favorites = db.favorites || {};
            db.favorites[user.id] = bp.savedProductIds;
          }
          buyerProfile.updatedAt = nowIso;
        }
      }

      const enabledRoles = getEffectiveRoles(user, db);
      return { user: sanitizeUser(user, db), buyerProfile, enabledRoles };
    });

    if (!result) {
      return NextResponse.json({ success: false, error: 'User not found.' }, { status: 404 });
    }

    await flushPlatformDbToCloud();
    return NextResponse.json({
      success: true,
      user: result.user,
      buyerProfile: result.buyerProfile,
      enabledRoles: result.enabledRoles,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Update failed' }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    await syncPlatformDbFromCloud();
    const body = await request.json();
    const action = body.action;
    const nowIso = new Date().toISOString();

    if (action === 'addAddress') {
      const address = mutatePlatformDb(db => {
        if (body.isDefault) {
          db.addresses.forEach(a => {
            if (a.userId === auth.user.id) a.isDefault = false;
          });
        }
        const rec = {
          id: `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: auth.user.id,
          tag: String(body.tag || 'Home'),
          line1: String(body.line1 || '').trim(),
          city: String(body.city || 'Lucknow').trim(),
          state: String(body.state || 'Uttar Pradesh').trim(),
          pincode: String(body.pincode || '226001').trim(),
          lat: Number(body.lat) || 26.8467,
          lng: Number(body.lng) || 80.9462,
          contactName: String(body.contactName || auth.user.fullName),
          contactPhone: String(body.contactPhone || auth.user.phone),
          isDefault: Boolean(body.isDefault),
        };
        db.addresses.unshift(rec);
        return rec;
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, address });
    }

    if (action === 'deleteAddress' && body.addressId) {
      mutatePlatformDb(db => {
        db.addresses = db.addresses.filter(
          a => !(a.id === body.addressId && a.userId === auth.user.id)
        );
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true });
    }

    if (action === 'updateAddress' && body.addressId) {
      const updatedAddr = mutatePlatformDb(db => {
        const target = db.addresses.find(a => a.id === body.addressId && a.userId === auth.user.id);
        if (!target) return null;
        if (body.isDefault) {
          db.addresses.forEach(a => {
            if (a.userId === auth.user.id) a.isDefault = false;
          });
          target.isDefault = true;
        }
        if (typeof body.tag === 'string' && body.tag.trim()) target.tag = body.tag.trim();
        if (typeof body.line1 === 'string' && body.line1.trim()) target.line1 = body.line1.trim();
        if (typeof body.city === 'string' && body.city.trim()) target.city = body.city.trim();
        if (typeof body.state === 'string' && body.state.trim()) target.state = body.state.trim();
        if (typeof body.pincode === 'string' && body.pincode.trim()) target.pincode = body.pincode.trim();
        if (typeof body.contactName === 'string' && body.contactName.trim()) target.contactName = body.contactName.trim();
        if (typeof body.contactPhone === 'string' && body.contactPhone.trim()) target.contactPhone = body.contactPhone.trim();
        return target;
      });
      if (!updatedAddr) {
        return NextResponse.json({ success: false, error: 'Address not found.' }, { status: 404 });
      }
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, address: updatedAddr });
    }

    if (action === 'setDefaultAddress' && body.addressId) {
      const updatedAddr = mutatePlatformDb(db => {
        const target = db.addresses.find(a => a.id === body.addressId && a.userId === auth.user.id);
        if (!target) return null;
        db.addresses.forEach(a => {
          if (a.userId === auth.user.id) a.isDefault = a.id === target.id;
        });
        return target;
      });
      if (!updatedAddr) {
        return NextResponse.json({ success: false, error: 'Address not found.' }, { status: 404 });
      }
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, address: updatedAddr });
    }

    if (action === 'activateSeller') {
      if (typeof body.password === 'string' && body.password.length > 0 && auth.user.passwordHash) {
        if (!verifyPassword(body.password, auth.user.passwordHash)) {
          return NextResponse.json({ success: false, error: 'Incorrect account password.' }, { status: 401 });
        }
      }

      const storeName = String(body.storeName || `${auth.user.fullName}'s Store`).trim();
      const address = String(body.address || '').trim();
      const panNumber = String(body.panNumber || '').trim().toUpperCase();
      const identityDocNumber = String(body.identityDocNumber || '').trim();
      const bankAccountNo = String(body.bankAccountNo || '').trim();
      const bankIfsc = String(body.bankIfsc || '').trim().toUpperCase();

      if (!storeName || !address || !panNumber || !identityDocNumber || !bankAccountNo) {
        return NextResponse.json(
          {
            success: false,
            error: 'Store name, business/pickup address, PAN, identity ID number, and bank account are required to activate your Seller profile.',
          },
          { status: 400 }
        );
      }

      const linked = mutatePlatformDb<{
        user: any;
        sellerProfile: SellerPartnerRecord;
        buyerProfile: BuyerProfileRecord | null;
        businessProfile: BusinessAccountRecord | null;
        enabledRoles: UserRole[];
        rawUser: any;
      } | null>(db => {
        const user = db.users.find(u => u.id === auth.user.id);
        if (!user) return null;

        // Preserve existing Buyer profile untouched; link Seller profile strictly via existing auth.user.id
        const roles = new Set<UserRole>(getEffectiveRoles(user, db));
        roles.add('SELLER');
        user.enabledRoles = Array.from(roles);
        if (body.switchToSeller) {
          user.role = 'SELLER';
        }

        const sellerType = body.sellerType === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL';
        let seller = db.sellers.find(s => s.userId === auth.user.id);
        if (!seller) {
          seller = {
            id: `sel_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            userId: auth.user.id,
            storeName,
            sellerType,
            storeDescription: body.storeDescription ? String(body.storeDescription).trim() : undefined,
            businessCategory: body.businessCategory ? String(body.businessCategory).trim() : undefined,
            badgeType: 'PENDING_KYC_SELLER',
            kycStatus: 'PENDING_REVIEW',
            address,
            city: body.city ? String(body.city).trim() : user.city,
            state: body.state ? String(body.state).trim() : undefined,
            pincode: body.pincode ? String(body.pincode).trim() : undefined,
            businessEmail: body.businessEmail ? String(body.businessEmail).trim().toLowerCase() : user.email,
            contactPhone: body.contactPhone ? String(body.contactPhone).trim() : user.phone,
            website: body.website ? String(body.website).trim() : undefined,
            profilePhotoUrl: typeof body.profilePhotoUrl === 'string' && body.profilePhotoUrl.trim()
              ? body.profilePhotoUrl.trim()
              : '',
            shopLogoUrl: typeof body.shopLogoUrl === 'string' && body.shopLogoUrl.trim()
              ? body.shopLogoUrl.trim()
              : '',
            identityDocType: String(body.identityDocType || 'AADHAAR'),
            identityDocNumber,
            identityDocUrl: body.identityDocUrl ? String(body.identityDocUrl) : undefined,
            businessDocUrl: body.businessDocUrl ? String(body.businessDocUrl) : undefined,
            panNumber,
            gstin: body.gstin ? String(body.gstin).toUpperCase() : undefined,
            bankAccountNo,
            bankIfsc,
            upiId: String(body.upiId || ''),
            totalSalesCount: 0,
            totalRevenue: 0,
            responseRate: 100,
            trustScore: 88,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          db.sellers.unshift(seller);
        } else {
          seller.storeName = storeName;
          seller.sellerType = sellerType;
          seller.storeDescription = body.storeDescription ? String(body.storeDescription).trim() : seller.storeDescription;
          seller.businessCategory = body.businessCategory ? String(body.businessCategory).trim() : seller.businessCategory;
          seller.address = address;
          seller.city = body.city ? String(body.city).trim() : seller.city;
          seller.state = body.state ? String(body.state).trim() : seller.state;
          seller.pincode = body.pincode ? String(body.pincode).trim() : seller.pincode;
          seller.businessEmail = body.businessEmail ? String(body.businessEmail).trim().toLowerCase() : seller.businessEmail;
          seller.contactPhone = body.contactPhone ? String(body.contactPhone).trim() : seller.contactPhone;
          seller.website = body.website ? String(body.website).trim() : seller.website;
          if (typeof body.profilePhotoUrl === 'string' && body.profilePhotoUrl.trim()) {
            seller.profilePhotoUrl = body.profilePhotoUrl.trim();
          }
          if (typeof body.shopLogoUrl === 'string' && body.shopLogoUrl.trim()) {
            seller.shopLogoUrl = body.shopLogoUrl.trim();
          }
          seller.identityDocType = String(body.identityDocType || seller.identityDocType || 'AADHAAR');
          seller.identityDocNumber = identityDocNumber;
          seller.panNumber = panNumber;
          seller.gstin = body.gstin ? String(body.gstin).toUpperCase() : seller.gstin;
          seller.bankAccountNo = bankAccountNo;
          seller.bankIfsc = bankIfsc;
          seller.upiId = String(body.upiId || seller.upiId || '');
          if (seller.kycStatus !== 'APPROVED') {
            seller.kycStatus = 'PENDING_REVIEW';
          }
          seller.updatedAt = nowIso;
        }

        const docs: KycDocumentRecord[] = [
          {
            id: `kyc_sel_id_${Date.now()}`,
            userId: auth.user.id,
            docType: `SELLER_IDENTITY_${seller.identityDocType || 'ID'}`,
            docNumber: identityDocNumber,
            fileUrl: seller.identityDocUrl || '',
            status: seller.kycStatus === 'APPROVED' ? 'APPROVED' : 'PENDING_REVIEW',
            createdAt: nowIso,
          },
          {
            id: `kyc_sel_pan_${Date.now() + 1}`,
            userId: auth.user.id,
            docType: 'SELLER_PAN_CARD',
            docNumber: panNumber,
            fileUrl: seller.businessDocUrl || '',
            status: seller.kycStatus === 'APPROVED' ? 'APPROVED' : 'PENDING_REVIEW',
            createdAt: nowIso,
          },
        ];
        db.kycDocuments.unshift(...docs);

        const buyerProfile = db.buyerProfiles.find(b => b.userId === auth.user.id) || null;
        const businessProfile = db.businessAccounts.find(b => b.ownerUserId === auth.user.id) || null;
        return {
          user: sanitizeUser(user, db),
          sellerProfile: seller,
          buyerProfile,
          businessProfile,
          enabledRoles: getEffectiveRoles(user, db),
          rawUser: user,
        };
      });

      if (!linked) {
        return NextResponse.json({ success: false, error: 'User not found.' }, { status: 404 });
      }

      sendPlatformNotification({
        userId: 'usr_admin_01',
        title: `New Seller Profile Activated: ${storeName}`,
        message: `${auth.user.fullName} linked a Seller profile and submitted KYC for Admin verification.`,
        type: 'KYC',
        actionUrl: '/admin?tab=marketplace',
        channels: ['IN_APP'],
      });

      const { signedToken } = createSessionForUser(linked.rawUser, request);
      await flushPlatformDbToCloud();
      const res = NextResponse.json({
        success: true,
        sessionToken: signedToken,
        user: linked.user,
        enabledRoles: linked.enabledRoles,
        buyerProfile: linked.buyerProfile,
        sellerProfile: linked.sellerProfile,
        businessProfile: linked.businessProfile,
      });
      return attachSessionCookies(res, signedToken, linked.rawUser.role);
    }

    if (action === 'activateBuyer') {
      const displayName = String(body.displayName || auth.user.fullName).trim();
      const linked = mutatePlatformDb<{
        user: any;
        buyerProfile: BuyerProfileRecord;
        sellerProfile: SellerPartnerRecord | null;
        businessProfile: BusinessAccountRecord | null;
        enabledRoles: UserRole[];
        rawUser: any;
      } | null>(db => {
        const user = db.users.find(u => u.id === auth.user.id);
        if (!user) return null;

        const roles = new Set<UserRole>(getEffectiveRoles(user, db));
        roles.add('BUYER');
        user.enabledRoles = Array.from(roles);
        if (body.switchToBuyer) {
          user.role = 'BUYER';
        }

        let buyer = db.buyerProfiles.find(b => b.userId === auth.user.id);
        if (!buyer) {
          buyer = {
            id: `byr_${user.id}`,
            userId: user.id,
            displayName,
            profilePhotoUrl: typeof body.profilePhotoUrl === 'string' && body.profilePhotoUrl.trim()
              ? body.profilePhotoUrl.trim()
              : '',
            contactEmail: body.contactEmail ? String(body.contactEmail).trim().toLowerCase() : user.email,
            contactPhone: body.contactPhone ? String(body.contactPhone).trim() : user.phone,
            city: body.city ? String(body.city).trim() : user.city,
            state: body.state ? String(body.state).trim() : undefined,
            pincode: body.pincode ? String(body.pincode).trim() : undefined,
            preferredPayment: body.preferredPayment || 'UPI',
            savedProductIds: Array.isArray(db.favorites?.[user.id]) ? db.favorites[user.id] : [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          db.buyerProfiles.unshift(buyer);
        } else {
          buyer.displayName = displayName;
          if (typeof body.profilePhotoUrl === 'string' && body.profilePhotoUrl.trim()) {
            buyer.profilePhotoUrl = body.profilePhotoUrl.trim();
          }
          if (body.contactEmail) buyer.contactEmail = String(body.contactEmail).trim().toLowerCase();
          if (body.contactPhone) buyer.contactPhone = String(body.contactPhone).trim();
          if (body.city) buyer.city = String(body.city).trim();
          if (body.state) buyer.state = String(body.state).trim();
          if (body.pincode) buyer.pincode = String(body.pincode).trim();
          buyer.updatedAt = nowIso;
        }

        if (typeof body.line1 === 'string' && body.line1.trim()) {
          db.addresses.unshift({
            id: `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            userId: user.id,
            tag: 'Home',
            line1: body.line1.trim(),
            city: buyer.city || user.city || 'Lucknow',
            state: buyer.state || 'Uttar Pradesh',
            pincode: buyer.pincode || '226010',
            lat: 26.8467,
            lng: 80.9462,
            contactName: buyer.displayName,
            contactPhone: buyer.contactPhone || user.phone,
            isDefault: !db.addresses.some(a => a.userId === user.id && a.isDefault),
          });
        }

        const sellerProfile = db.sellers.find(s => s.userId === user.id) || null;
        const businessProfile = db.businessAccounts.find(b => b.ownerUserId === user.id) || null;
        return {
          user: sanitizeUser(user, db),
          buyerProfile: buyer,
          sellerProfile,
          businessProfile,
          enabledRoles: getEffectiveRoles(user, db),
          rawUser: user,
        };
      });

      if (!linked) {
        return NextResponse.json({ success: false, error: 'User not found.' }, { status: 404 });
      }

      const { signedToken } = createSessionForUser(linked.rawUser, request);
      await flushPlatformDbToCloud();
      const res = NextResponse.json({
        success: true,
        sessionToken: signedToken,
        user: linked.user,
        enabledRoles: linked.enabledRoles,
        buyerProfile: linked.buyerProfile,
        sellerProfile: linked.sellerProfile,
        businessProfile: linked.businessProfile,
      });
      return attachSessionCookies(res, signedToken, linked.rawUser.role);
    }

    if (action === 'activateBusiness') {
      if (typeof body.password === 'string' && body.password.length > 0 && auth.user.passwordHash) {
        if (!verifyPassword(body.password, auth.user.passwordHash)) {
          return NextResponse.json({ success: false, error: 'Incorrect account password.' }, { status: 401 });
        }
      }

      const companyName = String(body.companyName || body.businessName || '').trim();
      const billingAddress = String(body.billingAddress || body.address || '').trim();
      const gstinUpper = body.gstin ? String(body.gstin).trim().toUpperCase() : 'UNREGISTERED';
      if (!companyName || !billingAddress) {
        return NextResponse.json(
          { success: false, error: 'Company/business name and billing address are required to activate B2B profile.' },
          { status: 400 }
        );
      }

      const linked = mutatePlatformDb<{
        user: any;
        businessProfile: BusinessAccountRecord;
        buyerProfile: BuyerProfileRecord | null;
        sellerProfile: SellerPartnerRecord | null;
        enabledRoles: UserRole[];
        rawUser: any;
      } | null>(db => {
        const user = db.users.find(u => u.id === auth.user.id);
        if (!user) return null;

        user.enabledRoles = Array.from(new Set([...getEffectiveRoles(user, db), 'ENTERPRISE' as UserRole]));
        user.businessName = companyName;
        if (body.gstin) user.gstin = gstinUpper;
        if (body.switchToBusiness !== false) {
          user.role = 'ENTERPRISE';
        }

        let biz = db.businessAccounts.find(b => b.ownerUserId === user.id) || null;
        const logoUrl =
          typeof body.businessLogoUrl === 'string' && body.businessLogoUrl.trim()
            ? body.businessLogoUrl.trim()
            : undefined;

        if (!biz) {
          biz = {
            id: `biz_${Date.now()}`,
            ownerUserId: user.id,
            companyName,
            businessLogoUrl: logoUrl,
            businessDescription: body.businessDescription ? String(body.businessDescription).trim() : undefined,
            gstin: gstinUpper,
            billingEmail: body.billingEmail ? String(body.billingEmail).trim().toLowerCase() : user.email,
            contactPhone: body.contactPhone ? String(body.contactPhone).trim() : user.phone,
            billingAddress,
            city: body.city ? String(body.city).trim() : user.city,
            state: body.state ? String(body.state).trim() : undefined,
            pincode: body.pincode ? String(body.pincode).trim() : undefined,
            verificationStatus: 'PENDING_REVIEW',
            bulkPurchasingEnabled: body.bulkPurchasingEnabled !== false,
            bulkSellingEnabled: body.bulkSellingEnabled !== false,
            enquiries: [],
            creditLimit: 50000,
            usedCredit: 0,
            billingCycle: body.billingCycle === 'WEEKLY' ? 'WEEKLY' : 'MONTHLY',
            docks: [],
            teamMembers: [
              {
                id: `tm_${Date.now()}`,
                name: user.fullName,
                email: user.email,
                role: 'OWNER',
                addedAt: nowIso,
              },
            ],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          db.businessAccounts.unshift(biz);
        } else {
          biz.companyName = companyName;
          biz.billingAddress = billingAddress;
          biz.gstin = gstinUpper;
          if (logoUrl) biz.businessLogoUrl = logoUrl;
          if (body.businessDescription) biz.businessDescription = String(body.businessDescription).trim();
          biz.updatedAt = nowIso;
        }

        if (!db.kycDocuments.some(d => d.userId === user.id && d.docType === 'BUSINESS_GSTIN')) {
          db.kycDocuments.unshift({
            id: `kyc_biz_${Date.now()}`,
            userId: user.id,
            docType: 'BUSINESS_GSTIN',
            docNumber: gstinUpper,
            fileUrl: body.businessDocUrl ? String(body.businessDocUrl) : '',
            status: 'PENDING_REVIEW',
            createdAt: nowIso,
          });
        }

        return {
          user: sanitizeUser(user, db),
          businessProfile: biz,
          buyerProfile: db.buyerProfiles.find(b => b.userId === user.id) || null,
          sellerProfile: db.sellers.find(s => s.userId === user.id) || null,
          enabledRoles: getEffectiveRoles(user, db),
          rawUser: user,
        };
      });

      if (!linked) {
        return NextResponse.json({ success: false, error: 'User not found.' }, { status: 404 });
      }

      sendPlatformNotification({
        userId: 'usr_admin_01',
        title: `B2B Profile Linked: ${companyName}`,
        message: `${auth.user.fullName} activated a Business (B2B) profile (${gstinUpper}) pending review.`,
        type: 'KYC',
        actionUrl: '/admin',
        channels: ['IN_APP'],
      });

      const { signedToken } = createSessionForUser(linked.rawUser, request);
      await flushPlatformDbToCloud();
      const res = NextResponse.json({
        success: true,
        sessionToken: signedToken,
        user: linked.user,
        enabledRoles: linked.enabledRoles,
        buyerProfile: linked.buyerProfile,
        sellerProfile: linked.sellerProfile,
        businessProfile: linked.businessProfile,
      });
      return attachSessionCookies(res, signedToken, linked.rawUser.role);
    }

    if (action === 'switchRole') {
      const targetRole = String(body.targetRole || body.role || '').trim() as UserRole;
      const switched = mutatePlatformDb<{
        ok: boolean;
        error?: string;
        status?: number;
        user?: any;
        enabledRoles?: UserRole[];
        buyerProfile?: BuyerProfileRecord | null;
        sellerProfile?: SellerPartnerRecord | null;
        businessProfile?: BusinessAccountRecord | null;
        rawUser?: any;
      }>(db => {
        const user = db.users.find(u => u.id === auth.user.id);
        if (!user) return { ok: false, error: 'User not found.', status: 404 };
        const effectiveRoles = getEffectiveRoles(user, db);
        if (!effectiveRoles.includes(targetRole)) {
          return {
            ok: false,
            error: `Role '${targetRole}' is not activated on this account yet.`,
            status: 403,
          };
        }
        user.role = targetRole;
        return {
          ok: true,
          user: sanitizeUser(user, db),
          enabledRoles: effectiveRoles,
          buyerProfile: db.buyerProfiles.find(b => b.userId === user.id) || null,
          sellerProfile: db.sellers.find(s => s.userId === user.id) || null,
          businessProfile: db.businessAccounts.find(b => b.ownerUserId === user.id) || null,
          rawUser: user,
        };
      });

      if (!switched.ok) {
        return NextResponse.json({ success: false, error: switched.error }, { status: switched.status || 400 });
      }

      const { signedToken } = createSessionForUser(switched.rawUser, request);
      await flushPlatformDbToCloud();
      const res = NextResponse.json({
        success: true,
        sessionToken: signedToken,
        user: switched.user,
        enabledRoles: switched.enabledRoles,
        buyerProfile: switched.buyerProfile,
        sellerProfile: switched.sellerProfile,
        businessProfile: switched.businessProfile,
      });
      return attachSessionCookies(res, signedToken, switched.rawUser.role);
    }

    if (action === 'addPaymentMethod') {
      const pm = mutatePlatformDb(db => {
        const rec = {
          id: `pm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: auth.user.id,
          type: (body.type || 'ONLINE') as 'ONLINE' | 'UPI' | 'CARD' | 'NETBANKING',
          label: String(body.label || 'Saved Method'),
          maskedValue: String(body.maskedValue || '****'),
          providerTokenRef: `tok_${Date.now()}`,
          isDefault: Boolean(body.isDefault),
        };
        db.paymentMethods.unshift(rec);
        return rec;
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true, paymentMethod: pm });
    }

    if (action === 'deletePaymentMethod' && body.paymentMethodId) {
      mutatePlatformDb(db => {
        db.paymentMethods = db.paymentMethods.filter(
          p => !(p.id === body.paymentMethodId && p.userId === auth.user.id)
        );
      });
      await flushPlatformDbToCloud();
      return NextResponse.json({ success: true });
    }

    if (action === 'refreshSession') {
      const { session, signedToken } = createSessionForUser(auth.user, request);
      const res = NextResponse.json({ success: true, sessionToken: signedToken, sessionId: session.id, user: sanitizeUser(auth.user) });
      return attachSessionCookies(res, signedToken, auth.user.role);
    }

    return NextResponse.json({ success: false, error: 'Unsupported action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  const db = readPlatformDb();
  const hasActiveTrip = db.deliveries.some(
    d =>
      (d.customerId === auth.user.id || d.driverId === auth.user.id) &&
      ['DRIVER_ASSIGNED', 'DRIVER_ARRIVING_PICKUP', 'DRIVER_ARRIVED_PICKUP', 'ITEM_PICKED_UP', 'IN_TRANSIT'].includes(d.status)
  );
  if (hasActiveTrip) {
    return NextResponse.json(
      { success: false, error: 'Complete or cancel active trips before deleting your account.' },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  mutatePlatformDb(store => {
    const target = store.users.find(u => u.id === auth.user.id);
    if (target) {
      target.deletedAt = nowIso;
      target.isSuspended = true;
      target.fullName = `Deleted User (${target.id.slice(-4)})`;
      target.email = `deleted_${target.id}@anonymized.portex.local`;
      target.phone = `DELETED_${target.id.slice(-6)}`;
      target.tokenVersion += 1;
    }
    store.sessions.forEach(s => {
      if (s.userId === auth.user.id) s.revokedAt = nowIso;
    });
  });

  await flushPlatformDbToCloud();
  const res = NextResponse.json({
    success: true,
    message: 'Account anonymized and all active sessions revoked.',
  });
  return clearSessionCookies(res);
}
