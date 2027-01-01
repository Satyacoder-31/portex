'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Package,
  Truck,
  Heart,
  MapPin,
  Clock,
  ShieldCheck,
  PlusCircle,
  Trash2,
  Eye,
  ArrowRight,
  ExternalLink,
  Settings,
  ShoppingBag,
  Banknote,
  FileText,
  CheckCircle2,
  Award,
  Zap,
  Download,
  Printer,
  User as UserIcon,
  MessageSquare,
  AlertCircle,
  Camera,
  Upload,
  LogOut,
  Check,
  Save,
  X,
  Building2,
  Search,
  MoreVertical,
  Phone,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import ListingCard from '@/components/marketplace/ListingCard';
import InvoiceModal from '@/components/common/InvoiceModal';
import AccountHubPanel from '@/components/dashboard/AccountHubPanel';
import { DeliveryBooking, UserRole, DeliveryVehicleType } from '@/types';
import confetti from 'canvas-confetti';
import { compressImageFile } from '@/lib/utils/imageUpload';
import {
  canCustomerCancelDelivery,
  getDeliveryStatusBadgeClasses,
  getDeliveryStatusLabel,
} from '@/lib/utils/deliveryStatus';

const PRESET_AVATARS = [
  { label: 'Professional', url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80' },
  { label: 'Tech Pro', url: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=250&q=80' },
  { label: 'Business Executive', url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80' },
  { label: 'Creative Merchant', url: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=250&q=80' },
  { label: 'Fleet Pilot', url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80' },
  { label: 'Enterprise Lead', url: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=250&q=80' },
];

function DashboardContent() {
  const searchParams = useSearchParams();
  const urlTab = searchParams.get('tab');

  const {
    currentUser,
    userRole,
    enabledRoles,
    buyerProfile,
    sellerProfile: ctxSellerProfile,
    b2bProfile: ctxBusinessProfile,
    setBuyerProfile: setCtxBuyerProfile,
    setSellerProfile: setCtxSellerProfile,
    setB2bProfile: setCtxBusinessProfile,
    refreshAuthContext,
    switchProfileMode,
    listings,
    updateListing,
    deleteListing,
    verifyListing,
    favorites,
    conversations,
    deliveries,
    updateDeliveryStatus,
    openAuthModal,
    driverEarnings,
    isDriverOnline,
    setIsDriverOnline,
    isLoggedIn,
    logoutUser,
    updateUserProfile,
    showToast,
  } = usePortex();

  // Selected tab state
  const [activeTab, setActiveTab] = useState<string>(urlTab || 'profile');
  const [selectedInvoiceBooking, setSelectedInvoiceBooking] = useState<DeliveryBooking | null>(null);
  const [cancellingBookingId, setCancellingBookingId] = useState<string | null>(null);
  const [adsSearchOpen, setAdsSearchOpen] = useState(false);
  const [adsSearchQuery, setAdsSearchQuery] = useState('');
  const [adsStatusFilter, setAdsStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PENDING' | 'SOLD' | 'PAUSED'>('ALL');
  const [openAdMenuId, setOpenAdMenuId] = useState<string | null>(null);
  const [packagesModalListing, setPackagesModalListing] = useState<{ id: string; title: string } | null>(null);
  const [subscriptionPlans, setSubscriptionPlans] = useState<any[]>([]);
  const [activeSubPlan, setActiveSubPlan] = useState<any>(null);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [subscribingCode, setSubscribingCode] = useState<string | null>(null);

  const openPackagesModal = async (listing: { id: string; title: string }) => {
    setPackagesModalListing(listing);
    setLoadingPlans(true);
    try {
      const res = await fetch('/api/subscriptions', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success) {
        setSubscriptionPlans(data.plans || []);
        setActiveSubPlan(data.activeSubscription || null);
      }
    } catch {
      // keep existing state
    } finally {
      setLoadingPlans(false);
    }
  };

  const handleSubscribePlan = async (planCode: string) => {
    setSubscribingCode(planCode);
    try {
      const res = await fetch('/api/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planCode, paymentMethod: 'ONLINE_PAYMENT' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Could not activate package.');
        return;
      }
      setActiveSubPlan(data.subscription || null);
      showToast(`Activated ${data.subscription?.planName || planCode} package!`);
    } catch {
      showToast('Network error activating package.');
    } finally {
      setSubscribingCode(null);
    }
  };

  const handleCancelBookingFromDashboard = async (deliveryId: string) => {
    setCancellingBookingId(deliveryId);
    try {
      const res = await fetch('/api/deliveries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deliveryId, action: 'cancel', reason: 'Cancelled from dashboard' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Cannot cancel ride.');
        return;
      }
      updateDeliveryStatus(deliveryId, 'CANCELLED', true);
      showToast('Ride cancelled successfully.');
    } catch {
      showToast('Network error while cancelling ride.');
    } finally {
      setCancellingBookingId(null);
    }
  };
  const [hasWithdrawn, setHasWithdrawn] = useState(false);
  const [hasAcceptedNegotiation, setHasAcceptedNegotiation] = useState(false);

  // Profile Editor state
  const [name, setName] = useState(currentUser.name || '');
  const [email, setEmail] = useState(currentUser.email || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [city, setCity] = useState(currentUser.city || 'Lucknow');
  const [avatar, setAvatar] = useState(currentUser.avatar || '');
  const [role, setRole] = useState<UserRole>(currentUser.role || userRole);
  const [address, setAddress] = useState(
    currentUser.porterProfile?.defaultPickupAddress ||
    currentUser.marketplaceProfile?.sellerPickupAddress ||
    'Gomti Nagar Extension, Sector 4, Lucknow, UP'
  );
  const [pincode, setPincode] = useState(
    currentUser.porterProfile?.pickupPincode ||
    currentUser.marketplaceProfile?.sellerPickupPincode ||
    '226010'
  );
  const [shopName, setShopName] = useState(
    currentUser.marketplaceProfile?.shopOrDisplayName || `${currentUser.name}'s Verified Deals`
  );
  const [upiId, setUpiId] = useState(
    currentUser.marketplaceProfile?.payoutUpiId || 'user@okhdfcbank'
  );
  const [bankAcc, setBankAcc] = useState(
    currentUser.marketplaceProfile?.bankAccountNumber || '912010045678912'
  );
  const [bankIfsc, setBankIfsc] = useState(
    currentUser.marketplaceProfile?.bankIfsc || 'HDFC0001024'
  );
  const [businessName, setBusinessName] = useState(
    currentUser.porterProfile?.businessName || 'Mango Tech Logistics'
  );
  const [gstin, setGstin] = useState(
    currentUser.porterProfile?.gstin || '09ABRFM9138P1Z3'
  );
  const [vehicle, setVehicle] = useState<DeliveryVehicleType>(
    currentUser.porterProfile?.preferredVehicle || 'TATA_ACE_MINI_TRUCK'
  );

  const [isSaving, setIsSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  // Buyer & Seller independent profile editor state
  const [buyerDisplayName, setBuyerDisplayName] = useState(buyerProfile?.displayName || currentUser.name || '');
  const [buyerPhotoUrl, setBuyerPhotoUrl] = useState(buyerProfile?.profilePhotoUrl ?? currentUser.avatar ?? '');
  const [buyerStateName, setBuyerStateName] = useState(buyerProfile?.state || 'Uttar Pradesh');
  const [buyerPincode, setBuyerPincode] = useState(buyerProfile?.pincode || '226010');
  const [buyerPrefPayment, setBuyerPrefPayment] = useState<'ONLINE' | 'COD'>(
    buyerProfile?.preferredPayment === 'COD' ? 'COD' : 'ONLINE'
  );
  const [savingBuyerProfile, setSavingBuyerProfile] = useState(false);

  const [sellerType, setSellerType] = useState<'INDIVIDUAL' | 'BUSINESS'>(
    ctxSellerProfile?.sellerType || 'INDIVIDUAL'
  );
  const [sellerStoreDesc, setSellerStoreDesc] = useState(ctxSellerProfile?.storeDescription || '');
  const [sellerBizCat, setSellerBizCat] = useState(ctxSellerProfile?.businessCategory || '');
  const [sellerBizEmail, setSellerBizEmail] = useState(ctxSellerProfile?.businessEmail || currentUser.email || '');
  const [sellerContactPhone, setSellerContactPhone] = useState(ctxSellerProfile?.contactPhone || currentUser.phone || '');
  const [sellerStateName, setSellerStateName] = useState(ctxSellerProfile?.state || 'Uttar Pradesh');
  const [sellerWebsite, setSellerWebsite] = useState(ctxSellerProfile?.website || '');
  const [sellerPhotoUrl, setSellerPhotoUrl] = useState(ctxSellerProfile?.profilePhotoUrl || '');
  const [sellerShopLogoUrl, setSellerShopLogoUrl] = useState(ctxSellerProfile?.shopLogoUrl || '');
  const [savingSellerProfile, setSavingSellerProfile] = useState(false);
  const sellerPhotoInputRef = useRef<HTMLInputElement>(null);
  const shopLogoInputRef = useRef<HTMLInputElement>(null);
  const businessLogoInputRef = useRef<HTMLInputElement>(null);

  // Business (B2B) independent profile editor & activation states
  const [bizCompanyName, setBizCompanyName] = useState(
    ctxBusinessProfile?.companyName || currentUser.porterProfile?.businessName || ''
  );
  const [bizLogoUrl, setBizLogoUrl] = useState(ctxBusinessProfile?.businessLogoUrl || '');
  const [bizDescription, setBizDescription] = useState(ctxBusinessProfile?.businessDescription || '');
  const [bizGstin, setBizGstin] = useState(ctxBusinessProfile?.gstin || currentUser.porterProfile?.gstin || '');
  const [bizBillingEmail, setBizBillingEmail] = useState(ctxBusinessProfile?.billingEmail || currentUser.email || '');
  const [bizContactPhone, setBizContactPhone] = useState(ctxBusinessProfile?.contactPhone || currentUser.phone || '');
  const [bizBillingAddress, setBizBillingAddress] = useState(ctxBusinessProfile?.billingAddress || '');
  const [bizCity, setBizCity] = useState(ctxBusinessProfile?.city || currentUser.city || 'Lucknow');
  const [bizStateName, setBizStateName] = useState(ctxBusinessProfile?.state || 'Uttar Pradesh');
  const [bizPincode, setBizPincode] = useState(ctxBusinessProfile?.pincode || '226010');
  const [bizBulkBuy, setBizBulkBuy] = useState(ctxBusinessProfile?.bulkPurchasingEnabled !== false);
  const [bizBulkSell, setBizBulkSell] = useState(ctxBusinessProfile?.bulkSellingEnabled !== false);
  const [savingBusinessProfile, setSavingBusinessProfile] = useState(false);

  const [activatingBusiness, setActivatingBusiness] = useState(false);
  const [activateBusinessForm, setActivateBusinessForm] = useState({
    companyName: '',
    gstin: '',
    businessDescription: '',
    billingAddress: '',
    city: currentUser.city || 'Lucknow',
    state: 'Uttar Pradesh',
    pincode: '226010',
    billingEmail: currentUser.email || '',
    contactPhone: currentUser.phone || '',
    businessLogoUrl: '',
    bulkPurchasingEnabled: true,
    bulkSellingEnabled: true,
    password: '',
  });

  // "Become a Seller" & "Activate Buyer Profile" linking forms
  const [activatingSeller, setActivatingSeller] = useState(false);
  const [activateSellerForm, setActivateSellerForm] = useState({
    sellerType: 'INDIVIDUAL' as 'INDIVIDUAL' | 'BUSINESS',
    storeName: '',
    storeDescription: '',
    businessCategory: '',
    address: '',
    city: currentUser.city || 'Lucknow',
    state: 'Uttar Pradesh',
    pincode: '226010',
    panNumber: '',
    identityDocNumber: '',
    bankAccountNo: '',
    bankIfsc: '',
    upiId: '',
    gstin: '',
    profilePhotoUrl: '',
    shopLogoUrl: '',
    password: '',
  });
  const [activatingBuyer, setActivatingBuyer] = useState(false);
  const [activateBuyerForm, setActivateBuyerForm] = useState({
    displayName: currentUser.name || '',
    profilePhotoUrl: '',
    city: currentUser.city || 'Lucknow',
    state: 'Uttar Pradesh',
    pincode: '226010',
    line1: '',
  });

  // Seller Verification & Incoming Orders Hub state
  const [sellerData, setSellerData] = useState<any>(null);
  const [savedAddresses, setSavedAddresses] = useState<any[]>([]);
  const [sellerKycForm, setSellerKycForm] = useState({
    storeName: '',
    address: '',
    identityDocType: 'AADHAAR',
    identityDocNumber: '',
    panNumber: '',
    gstin: '',
    bankAccountNo: '',
    bankIfsc: '',
    upiId: '',
    identityDocUrl: '',
  });
  const [submittingSellerKyc, setSubmittingSellerKyc] = useState(false);
  const [handoverInputs, setHandoverInputs] = useState<Record<string, string>>({});

  const loadSellerHub = React.useCallback(async () => {
    try {
      const [res, meRes] = await Promise.all([
        fetch('/api/seller', { cache: 'no-store' }),
        fetch('/api/auth/me', { cache: 'no-store' }),
      ]);
      if (meRes.ok) {
        const meJson = await meRes.json();
        if (Array.isArray(meJson?.addresses)) {
          setSavedAddresses(meJson.addresses);
        }
        if (meJson?.businessProfile) {
          const bp = meJson.businessProfile;
          setBizCompanyName(prev => prev || bp.companyName || '');
          setBizLogoUrl(prev => prev || bp.businessLogoUrl || '');
          setBizDescription(prev => prev || bp.businessDescription || '');
          setBizGstin(prev => prev || bp.gstin || '');
          setBizBillingEmail(prev => prev || bp.billingEmail || '');
          setBizContactPhone(prev => prev || bp.contactPhone || '');
          setBizBillingAddress(prev => prev || bp.billingAddress || '');
          setBizCity(prev => prev || bp.city || '');
          setBizStateName(prev => prev || bp.state || '');
          setBizPincode(prev => prev || bp.pincode || '');
        }
      }
      if (res.ok) {
        const d = await res.json();
        if (d.success) {
          setSellerData(d);
          if (d.sellerProfile) {
            setSellerKycForm(prev => ({
              ...prev,
              storeName: prev.storeName || d.sellerProfile.storeName || '',
              address: prev.address || d.sellerProfile.address || '',
              identityDocNumber: prev.identityDocNumber || d.sellerProfile.identityDocNumber || '',
              panNumber: prev.panNumber || d.sellerProfile.panNumber || '',
              gstin: prev.gstin || d.sellerProfile.gstin || '',
              bankAccountNo: prev.bankAccountNo || d.sellerProfile.bankAccountNo || '',
              bankIfsc: prev.bankIfsc || d.sellerProfile.bankIfsc || '',
              upiId: prev.upiId || d.sellerProfile.upiId || '',
            }));
          }
        }
      }
    } catch { }
  }, []);

  useEffect(() => {
    if (isLoggedIn) loadSellerHub();
  }, [isLoggedIn, loadSellerHub]);

  // Sync state when currentUser / independent Buyer & Seller profiles update
  useEffect(() => {
    setName(currentUser.name || '');
    setEmail(currentUser.email || '');
    setPhone(currentUser.phone || '');
    setCity(currentUser.city || 'Lucknow');
    setAvatar(buyerProfile?.profilePhotoUrl ?? currentUser.avatar ?? '');
    setRole(currentUser.role || userRole);
    if (buyerProfile) {
      setBuyerDisplayName(buyerProfile.displayName || currentUser.name || '');
      setBuyerPhotoUrl(buyerProfile.profilePhotoUrl ?? '');
      if (buyerProfile.state) setBuyerStateName(buyerProfile.state);
      if (buyerProfile.pincode) setBuyerPincode(buyerProfile.pincode);
      if (buyerProfile.preferredPayment) {
        setBuyerPrefPayment(buyerProfile.preferredPayment === 'COD' ? 'COD' : 'ONLINE');
      }
    }
    const sp = sellerData?.sellerProfile || ctxSellerProfile;
    if (sp) {
      setShopName(sp.storeName || '');
      if (sp.sellerType) setSellerType(sp.sellerType);
      setSellerStoreDesc(sp.storeDescription || '');
      setSellerBizCat(sp.businessCategory || '');
      setSellerBizEmail(sp.businessEmail || currentUser.email || '');
      setSellerContactPhone(sp.contactPhone || currentUser.phone || '');
      if (sp.address) setAddress(sp.address);
      if (sp.state) setSellerStateName(sp.state);
      if (sp.pincode) setPincode(sp.pincode);
      setSellerWebsite(sp.website || '');
      if (sp.gstin) setGstin(sp.gstin);
      if (sp.upiId) setUpiId(sp.upiId);
      setSellerPhotoUrl(sp.profilePhotoUrl || '');
      setSellerShopLogoUrl(sp.shopLogoUrl || '');
    }
    if (currentUser.porterProfile?.defaultPickupAddress && !sp?.address) {
      setAddress(currentUser.porterProfile.defaultPickupAddress);
    }
    if (currentUser.porterProfile?.pickupPincode && !sp?.pincode) {
      setPincode(currentUser.porterProfile.pickupPincode);
    }
    if (currentUser.porterProfile?.businessName) {
      setBusinessName(currentUser.porterProfile.businessName);
    }
  }, [currentUser, userRole, buyerProfile, ctxSellerProfile, sellerData]);

  // Sync tab with URL
  useEffect(() => {
    if (urlTab) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  // Set default tab on persona change if no URL tab
  useEffect(() => {
    if (!urlTab) {
      if (userRole === 'DRIVER') {
        setActiveTab('earnings');
      } else if (userRole === 'SELLER') {
        setActiveTab('listings');
      } else if (userRole === 'ENTERPRISE') {
        setActiveTab('invoices');
      } else {
        setActiveTab('deliveries');
      }
    }
  }, [userRole, urlTab]);

  // Avatar Upload Handler
  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressImageFile(file, 400, 400, 0.85);
      setAvatar(dataUrl);
      showToast('Profile photo selected! Click Save Changes to commit.');
    } catch {
      showToast('Could not process photo. Please choose another image.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  // Profile Save Handler (persists Buyer profile & common settings to server without touching Seller photo)
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const hasBuyer = enabledRoles.includes('BUYER') || Boolean(buyerProfile);
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: name.trim(),
          phone: phone.trim(),
          city,
          ...(hasBuyer
            ? {
              buyerProfile: {
                displayName: (buyerDisplayName || name).trim(),
                profilePhotoUrl: buyerPhotoUrl,
                removePhoto: !buyerPhotoUrl,
                contactEmail: email.trim(),
                contactPhone: phone.trim(),
                city,
                state: buyerStateName.trim(),
                pincode: buyerPincode.trim(),
                preferredPayment: buyerPrefPayment,
              },
            }
            : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.buyerProfile !== undefined) setCtxBuyerProfile(data.buyerProfile);
        await refreshAuthContext();
      }
      updateUserProfile({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        city,
        avatar: buyerPhotoUrl || avatar,
        role,
        buyerProfile: data?.buyerProfile ?? buyerProfile,
        porterProfile: {
          ...currentUser.porterProfile,
          userType: role === 'ENTERPRISE' ? 'BUSINESS' : 'INDIVIDUAL',
          businessName: businessName || undefined,
          gstin: gstin || undefined,
          defaultPickupAddress: address,
          pickupPincode: pincode,
          preferredVehicle: vehicle,
          needHelper: true,
        },
        marketplaceProfile: {
          ...currentUser.marketplaceProfile,
          canSell: enabledRoles.includes('SELLER'),
          canBuy: enabledRoles.includes('BUYER') || role !== 'SELLER',
          sellerType: sellerType === 'BUSINESS' ? 'VERIFIED_STORE' : 'INDIVIDUAL',
          shopOrDisplayName: shopName || `${name}'s Store`,
          payoutUpiId: upiId || `${name.toLowerCase().replace(/\s+/g, '')}@upi`,
          bankAccountNumber: bankAcc || undefined,
          bankIfsc: bankIfsc || undefined,
          sellerPickupAddress: address,
          sellerPickupPincode: pincode,
          buyerDeliveryAddress: address,
          deliveryPincode: buyerPincode,
          preferredPayment: buyerPrefPayment,
          kycVerified: (sellerData?.sellerProfile?.kycStatus || ctxSellerProfile?.kycStatus) === 'APPROVED',
        },
      });
      confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
    } catch {
      showToast('Network error saving profile.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveBuyerOnly = async () => {
    setSavingBuyerProfile(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerProfile: {
            displayName: (buyerDisplayName || name).trim(),
            profilePhotoUrl: buyerPhotoUrl,
            removePhoto: !buyerPhotoUrl,
            contactEmail: email.trim(),
            contactPhone: phone.trim(),
            city,
            state: buyerStateName.trim(),
            pincode: buyerPincode.trim(),
            preferredPayment: buyerPrefPayment,
          },
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        showToast(d.error || 'Failed to update Buyer profile.');
        return;
      }
      setCtxBuyerProfile(d.buyerProfile);
      await refreshAuthContext();
      showToast('Buyer profile & photo saved independently!');
    } finally {
      setSavingBuyerProfile(false);
    }
  };

  const handleSaveSellerOnly = async () => {
    setSavingSellerProfile(true);
    try {
      const res = await fetch('/api/seller', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName: shopName.trim(),
          sellerType,
          storeDescription: sellerStoreDesc.trim(),
          businessCategory: sellerBizCat.trim(),
          businessEmail: sellerBizEmail.trim(),
          contactPhone: sellerContactPhone.trim(),
          address: address.trim(),
          city,
          state: sellerStateName.trim(),
          pincode: pincode.trim(),
          website: sellerWebsite.trim(),
          gstin: gstin.trim(),
          upiId: upiId.trim(),
          profilePhotoUrl: sellerPhotoUrl,
          removeProfilePhoto: !sellerPhotoUrl,
          shopLogoUrl: sellerShopLogoUrl,
          removeShopLogo: !sellerShopLogoUrl,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        showToast(d.error || 'Failed to update Seller profile.');
        return;
      }
      setCtxSellerProfile(d.sellerProfile);
      await Promise.all([loadSellerHub(), refreshAuthContext()]);
      showToast('Seller profile & store logo updated without altering Buyer profile!');
    } finally {
      setSavingSellerProfile(false);
    }
  };

  const handleActivateSellerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivatingSeller(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'activateSeller',
          ...activateSellerForm,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        showToast(d.error || 'Could not activate Seller profile.');
        return;
      }
      setCtxSellerProfile(d.sellerProfile);
      await Promise.all([loadSellerHub(), refreshAuthContext()]);
      showToast('Seller profile linked to your account & KYC submitted!');
      confetti({ particleCount: 70, spread: 75, origin: { y: 0.6 } });
    } finally {
      setActivatingSeller(false);
    }
  };

  const handleActivateBuyerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivatingBuyer(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'activateBuyer',
          ...activateBuyerForm,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        showToast(d.error || 'Could not activate Buyer profile.');
        return;
      }
      setCtxBuyerProfile(d.buyerProfile);
      await refreshAuthContext();
      showToast('Buyer profile activated on your existing account!');
      confetti({ particleCount: 70, spread: 75, origin: { y: 0.6 } });
    } finally {
      setActivatingBuyer(false);
    }
  };

  const handleSaveBusinessOnly = async () => {
    setSavingBusinessProfile(true);
    try {
      const res = await fetch('/api/business', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'saveProfile',
          companyName: bizCompanyName.trim(),
          gstin: bizGstin.trim(),
          billingEmail: bizBillingEmail.trim(),
          contactPhone: bizContactPhone.trim(),
          billingAddress: bizBillingAddress.trim(),
          businessDescription: bizDescription.trim(),
          city: bizCity.trim(),
          state: bizStateName.trim(),
          pincode: bizPincode.trim(),
          businessLogoUrl: bizLogoUrl || undefined,
          removeBusinessLogo: !bizLogoUrl,
          bulkPurchasingEnabled: bizBulkBuy,
          bulkSellingEnabled: bizBulkSell,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        showToast(d.error || 'Failed to update Business (B2B) profile.');
        return;
      }
      setCtxBusinessProfile(d.account);
      await refreshAuthContext();
      showToast('Business (B2B) profile & logo updated independently!');
    } finally {
      setSavingBusinessProfile(false);
    }
  };

  const handleActivateBusinessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivatingBusiness(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'activateBusiness',
          ...activateBusinessForm,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        showToast(d.error || 'Could not activate Business (B2B) profile.');
        return;
      }
      setCtxBusinessProfile(d.businessProfile);
      await refreshAuthContext();
      showToast('Business (B2B) profile linked to your existing PORTEX account!');
      confetti({ particleCount: 70, spread: 75, origin: { y: 0.6 } });
    } finally {
      setActivatingBusiness(false);
    }
  };

  const myListings = listings.filter(l => l.sellerId === currentUser.id);
  const favoriteListings = listings.filter(l => favorites.includes(l.id));

  // Determine dynamic tabs based on userRole
  const getTabsForRole = (role: UserRole) => {
    switch (role) {
      case 'DRIVER':
        return [
          { id: 'earnings', label: `Pilot Wallet (₹${driverEarnings.today})` },
          { id: 'trips', label: `Assigned Trips (${deliveries.length})` },
          { id: 'vehicle', label: 'Fleet Vehicle & Helper Specs' },
          { id: 'profile', label: 'Driver Credentials & KYC' },
        ];
      case 'SELLER':
      case 'BUYER':
      default: {
        const isSellerActive = enabledRoles.includes('SELLER') || Boolean(sellerData?.sellerProfile || ctxSellerProfile);
        const isSellerApproved = (sellerData?.sellerProfile?.kycStatus || ctxSellerProfile?.kycStatus) === 'APPROVED';
        const tabs = [
          { id: 'listings', label: `My Ads & Store (${myListings.length})` },
          { id: 'deliveries', label: `Orders & Deliveries (${deliveries.length})` },
          { id: 'wishlist', label: `Saved Wishlist (${favoriteListings.length})` },
          { id: 'addresses', label: `Addresses (${savedAddresses.length})` },
          {
            id: 'seller',
            label: isSellerApproved
              ? `Seller Hub & Orders (${sellerData?.incomingOrders?.length || 0})`
              : isSellerActive
                ? 'Seller KYC Status'
                : 'Become Verified Seller (KYC)',
          },
        ];
        if (isSellerActive || myListings.length > 0 || role === 'SELLER') {
          tabs.push(
            { id: 'offers', label: `Buyer Price Offers (${myListings.length > 0 ? 1 : 0})` },
            { id: 'payouts', label: 'Escrow UPI Payouts' }
          );
        }
        tabs.push({ id: 'profile', label: 'Buyer & Seller Profiles' });
        return tabs;
      }
    }
  };

  const dynamicTabs = getTabsForRole(userRole);

  const handleWithdrawEarnings = () => {
    setHasWithdrawn(true);
    confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
    showToast(`₹${driverEarnings.today} withdrawal requested! Transfer initiated to linked UPI.`);
  };

  if (!isLoggedIn) {
    return (
      <div className="max-w-md mx-auto my-16 p-8 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 shadow-xl text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center mx-auto">
          <UserIcon className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-[#172033] dark:text-white">Sign In Required</h2>
        <p className="text-xs text-slate-500">
          You are currently signed out. Please sign in or create an account to view your PORTEX dashboard, manage active ads, or edit your profile.
        </p>
        <div className="pt-2 flex flex-col gap-2">
          <Link
            href="/login"
            className="w-full py-3 bg-[#0755C9] hover:bg-[#0645A5] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-md shadow-[#0755C9]/20"
          >
            <span>Sign In to Your Account</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            href="/login?tab=register"
            className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl flex items-center justify-center"
          >
            Create New Free Account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Role-Adapted Profile Overview Header */}
      <div className="bg-white dark:bg-[#0F1B2D] text-[#172033] dark:text-white rounded-2xl border border-[#E3E8F0] dark:border-[#1E314D] shadow-sm overflow-hidden">
        {/* Top Row: Identity + Account Controls */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="relative shrink-0">
              <img
                src={
                  userRole === 'ENTERPRISE'
                    ? ctxBusinessProfile?.businessLogoUrl || currentUser.avatar
                    : userRole === 'SELLER'
                      ? ctxSellerProfile?.profilePhotoUrl || ctxSellerProfile?.shopLogoUrl || currentUser.avatar
                      : buyerProfile?.profilePhotoUrl || currentUser.avatar
                }
                alt={
                  userRole === 'ENTERPRISE'
                    ? ctxBusinessProfile?.companyName || currentUser.name
                    : userRole === 'SELLER'
                      ? ctxSellerProfile?.storeName || currentUser.name
                      : buyerProfile?.displayName || currentUser.name
                }
                className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 aspect-square rounded-xl object-cover ring-2 ring-[#0755C9]/70"
              />
              <span className="w-3 h-3 rounded-full bg-emerald-500 absolute -bottom-0.5 -right-0.5 ring-2 ring-white dark:ring-[#0F1B2D]" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#172033] dark:text-white truncate max-w-full">
                  {userRole === 'ENTERPRISE'
                    ? ctxBusinessProfile?.companyName || currentUser.name
                    : userRole === 'SELLER'
                      ? ctxSellerProfile?.storeName || currentUser.name
                      : buyerProfile?.displayName || currentUser.name}
                </h1>

                {userRole === 'DRIVER' && (
                  <span className="shrink-0 text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-[#0755C9]/15 text-amber-800 dark:text-[#4C8DF6] border border-amber-200 dark:border-[#0755C9]/30 font-semibold inline-flex items-center gap-1">
                    <Zap className="w-3 h-3" /> Fleet Pilot (4.98)
                  </span>
                )}
                {userRole === 'SELLER' && (
                  <span className="shrink-0 text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-[#0755C9]/15 text-amber-800 dark:text-[#4C8DF6] border border-amber-200 dark:border-[#0755C9]/30 font-semibold inline-flex items-center gap-1">
                    <ShoppingBag className="w-3 h-3" /> Verified Merchant
                  </span>
                )}
                {userRole === 'ENTERPRISE' && (
                  <span className="shrink-0 text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold inline-flex items-center gap-1">
                    <Truck className="w-3 h-3" /> B2B Enterprise
                  </span>
                )}
                {userRole === 'BUYER' && (
                  <span className="shrink-0 text-[11px] px-2.5 py-0.5 rounded-full bg-[#EEF5FF] dark:bg-[#1A2D4D] text-slate-800 dark:text-slate-200 border border-[#E3E8F0] dark:border-[#243957] font-semibold inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-[#0645A5] dark:text-[#4C8DF6]" /> Verified Member
                  </span>
                )}
              </div>

              <p className="text-xs font-medium text-[#526075] dark:text-slate-300 mt-0.5 truncate">
                {currentUser.email} &bull; {currentUser.phone} &bull; {currentUser.city}
              </p>
            </div>
          </div>

          {/* Right Account Controls: Mode Switcher + Edit Profile + Sign Out */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(['BUYER', 'SELLER', 'ENTERPRISE'] as const).filter(r => enabledRoles.includes(r)).length >= 2 && (
              <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-[#EEF5FF] dark:bg-[#172033] border border-[#E3E8F0] dark:border-[#1E314D]">
                {enabledRoles.includes('BUYER') && (
                  <button
                    type="button"
                    onClick={() => void switchProfileMode('BUYER')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${userRole === 'BUYER'
                      ? 'bg-[#0755C9] text-white shadow-xs'
                      : 'text-[#526075] dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                  >
                    Buyer
                  </button>
                )}
                {enabledRoles.includes('SELLER') && (
                  <button
                    type="button"
                    onClick={() => void switchProfileMode('SELLER')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${userRole === 'SELLER'
                      ? 'bg-[#0755C9] text-white shadow-xs'
                      : 'text-[#526075] dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                  >
                    Seller
                  </button>
                )}
                {enabledRoles.includes('ENTERPRISE') && (
                  <button
                    type="button"
                    onClick={() => void switchProfileMode('ENTERPRISE')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${userRole === 'ENTERPRISE'
                      ? 'bg-[#0755C9] text-white shadow-xs'
                      : 'text-[#526075] dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                  >
                    B2B
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${activeTab === 'profile'
                ? 'bg-[#0755C9]/15 text-[#D97706] dark:text-[#4C8DF6] border-[#0755C9]/40'
                : 'bg-white dark:bg-[#16243A] hover:bg-[#F7F9FC] dark:hover:bg-[#1E314D] text-slate-700 dark:text-slate-200 border-[#E3E8F0] dark:border-[#243957]'
                }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>

            <button
              type="button"
              onClick={() => logoutUser()}
              className="h-9 px-3.5 rounded-lg text-xs font-semibold border border-[#E3E8F0] dark:border-[#243957] bg-white dark:bg-transparent hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:border-rose-300 dark:hover:border-rose-500/30 text-[#526075] dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              title="Sign out of PORTEX and return to Login"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Bottom Slim Action Bar: Role-Specific Primary Actions + Meta */}
        <div className="px-5 py-3 sm:px-6 bg-slate-50/80 dark:bg-[#172033]/70 border-t border-[#E3E8F0] dark:border-[#1E314D] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {userRole === 'DRIVER' && (
              <>
                <Link
                  href="/driver"
                  className="h-9 px-4 bg-[#0755C9] hover:bg-[#0645A5] text-white font-semibold rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Open Pilot Cockpit</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setIsDriverOnline(!isDriverOnline);
                    showToast(isDriverOnline ? 'Duty set to OFFLINE' : 'Duty set to ONLINE');
                  }}
                  className={`h-9 px-3.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${isDriverOnline
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                    : 'bg-white dark:bg-[#16243A] text-slate-700 dark:text-slate-300 border-[#E3E8F0] dark:border-[#243957]'
                    }`}
                >
                  <span className={`w-2 h-2 rounded-full ${isDriverOnline ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  Duty: {isDriverOnline ? 'ONLINE' : 'OFFLINE'}
                </button>
              </>
            )}

            {(userRole === 'SELLER' || userRole === 'BUYER') && (
              <>
                <Link
                  href="/sell"
                  className="h-9 px-4 bg-[#0755C9] hover:bg-[#0645A5] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shadow-xs"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Post Ad</span>
                </Link>
                <Link
                  href="/marketplace"
                  className="h-9 px-3.5 bg-white dark:bg-[#16243A] hover:bg-[#EEF5FF] dark:hover:bg-[#1E314D] text-slate-700 dark:text-slate-200 border border-[#E3E8F0] dark:border-[#243957] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-[#0755C9]" />
                  <span>Browse TradeSquare</span>
                </Link>
                <Link
                  href="/deliver"
                  className="h-9 px-3.5 bg-white dark:bg-[#16243A] hover:bg-emerald-50 dark:hover:bg-emerald-500/10 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 border border-[#E3E8F0] dark:border-[#243957] hover:border-emerald-500/35 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Truck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{userRole === 'SELLER' ? 'Dispatch Item' : 'Send Courier'}</span>
                </Link>
              </>
            )}

            {userRole === 'ENTERPRISE' && (
              <>
                <Link
                  href="/deliver"
                  className="h-9 px-4 bg-[#0755C9] hover:bg-[#0645A5] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Book Fleet Dispatch</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setActiveTab('invoices')}
                  className="h-9 px-3.5 bg-white dark:bg-[#16243A] hover:bg-[#EEF5FF] dark:hover:bg-[#1E314D] text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold border border-[#E3E8F0] dark:border-[#243957] whitespace-nowrap cursor-pointer transition-colors"
                >
                  Download B2B Invoices
                </button>
              </>
            )}
          </div>

          {/* Right-aligned subtle account metadata badge */}
          <div className="flex items-center gap-2 text-[11px] font-mono text-[#526075] dark:text-slate-300 min-w-0">
            {userRole === 'ENTERPRISE' && (
              <span className="truncate">
                GSTIN: <strong className="text-[#172033] dark:text-white">09AAECS1429B1Z2</strong> &bull; Transport Nagar Dock 4
              </span>
            )}
            {userRole === 'SELLER' && currentUser.marketplaceProfile?.payoutUpiId && (
              <span className="truncate">
                UPI Payout: <strong className="text-[#172033] dark:text-white">{currentUser.marketplaceProfile.payoutUpiId}</strong>
              </span>
            )}
            {userRole === 'DRIVER' && (
              <span className="truncate">
                <strong className="text-[#172033] dark:text-white">Tata Ace Gold</strong> &bull; UP 32 EN 4920 &bull; Helper Assigned
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. Role-Adapted Tabs Bar */}
      <div className="flex border-b border-[#E3E8F0] dark:border-[#1E314D] gap-1 sm:gap-2 text-[13px] font-semibold overflow-x-auto">
        {dynamicTabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2.5 transition-colors relative whitespace-nowrap cursor-pointer border-b-2 -mb-px ${activeTab === tab.id
              ? 'text-[#172033] dark:text-white border-[#0755C9]'
              : 'text-[#526075] dark:text-slate-400 border-transparent hover:text-slate-800 dark:hover:text-slate-200'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ========================================================
          TAB CONTENT: DRIVER SPECIFIC TABS
         ======================================================== */}
      {userRole === 'DRIVER' && activeTab === 'earnings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-slate-900 dark:to-slate-800 rounded-3xl border border-emerald-500/30">
              <span className="text-xs font-bold uppercase text-slate-500">Available Wallet Balance</span>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                ₹1,840.00
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Ready for instant payout to bank/UPI</p>
              <button
                type="button"
                disabled={hasWithdrawn}
                onClick={handleWithdrawEarnings}
                className="mt-4 w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
              >
                {hasWithdrawn ? '✓ Withdrawal Requested' : 'Withdraw Payout (Instant UPI)'}
              </button>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800">
              <span className="text-xs font-bold uppercase text-slate-500">Weekly Total</span>
              <div className="text-2xl font-black text-[#172033] dark:text-white mt-1">₹9,420.00</div>
              <p className="text-[11px] text-slate-500 mt-1">28 completed dispatches &bull; 0 cancellations</p>
              <div className="mt-4 text-xs font-bold text-blue-600 flex items-center gap-1">
                <span>View Weekly Ledger</span> &rarr;
              </div>
            </div>

            <div className="p-5 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800">
              <span className="text-xs font-bold uppercase text-slate-500">Fuel &amp; Performance Bonus</span>
              <div className="text-2xl font-black text-[#0755C9] mt-1">₹420.00</div>
              <p className="text-[11px] text-slate-500 mt-1">Unlocked: 50km milestone achieved today</p>
              <div className="mt-4 text-xs font-bold text-emerald-600 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Tier 1 Incentive Active</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {userRole === 'DRIVER' && activeTab === 'vehicle' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-4">
          <h3 className="font-bold text-sm text-[#172033] dark:text-white">
            Assigned Commercial Vehicle &amp; Helper Specs
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3 bg-[#F7F9FC] dark:bg-slate-800/60 rounded-xl space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px] block">Vehicle Fleet Type</span>
              <span className="font-bold text-[#172033] dark:text-white">Tata Ace Gold (Chota Hathi)</span>
            </div>
            <div className="p-3 bg-[#F7F9FC] dark:bg-slate-800/60 rounded-xl space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px] block">Registration Number</span>
              <span className="font-bold font-mono text-emerald-600">UP 32 EN 4920</span>
            </div>
            <div className="p-3 bg-[#F7F9FC] dark:bg-slate-800/60 rounded-xl space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px] block">Max Payload</span>
              <span className="font-bold text-[#172033] dark:text-white">750 kg &bull; 7.2 x 4.5 x 4.2 ft bed</span>
            </div>
            <div className="p-3 bg-[#F7F9FC] dark:bg-slate-800/60 rounded-xl space-y-1">
              <span className="text-slate-400 font-bold uppercase text-[10px] block">Loading Helper Crew</span>
              <span className="font-bold text-emerald-600">Enabled (Doorstep Loading &amp; Shifting)</span>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB CONTENT: ENTERPRISE SPECIFIC TABS
         ======================================================== */}
      {userRole === 'ENTERPRISE' && activeTab === 'invoices' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-black text-sm text-[#172033] dark:text-white">
                B2B GST Tax Invoices &amp; 18% Input Tax Credit
              </h3>
              <p className="text-xs text-slate-500">
                Official GST-compliant tax invoices pre-filled with GSTIN: 09AAECS1429B1Z2
              </p>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Total ITC Saved</span>
              <span className="text-sm font-black text-emerald-600">₹14,250.00</span>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {deliveries.map(del => {
              const cgst = Number((del.pricing.gstAmount / 2).toFixed(2));
              const sgst = Number((del.pricing.gstAmount / 2).toFixed(2));
              return (
                <div key={del.id} className="py-3.5 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400 block">
                      INV-{del.trackingNumber}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {del.pickup.address.split(',')[0]} &rarr; {del.drop.address.split(',')[0]}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="font-bold text-[#172033] dark:text-white block">
                      ₹{del.pricing.totalAmount}
                    </span>
                    <span className="text-[10px] text-emerald-600 font-mono">
                      CGST ₹{cgst} + SGST ₹{sgst} (18% ITC)
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedInvoiceBooking(del)}
                    className="py-1.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-blue-600 dark:text-blue-400 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>View / Print PDF</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {userRole === 'ENTERPRISE' && activeTab === 'docks' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-4">
          <h3 className="font-black text-sm text-[#172033] dark:text-white">
            Saved Warehouse Docks &amp; Pickup Hubs
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl border border-emerald-500/40 bg-emerald-50/20 dark:bg-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-[#172033] dark:text-white">Central Warehouse Hub</span>
                <span className="text-[9px] bg-emerald-600 text-white font-bold px-2 py-0.5 rounded">Primary Dock</span>
              </div>
              <p className="text-xs text-[#526075] dark:text-slate-300">
                Warehouse 4, Transport Nagar, Kanpur Road, Lucknow, 226012
              </p>
              <span className="text-[10px] text-slate-500 block">Ground Floor Cargo Bay &bull; Heavy Truck Dock</span>
            </div>

            <div className="p-4 rounded-2xl border border-[#E3E8F0] dark:border-slate-800 bg-white dark:bg-slate-800 space-y-2">
              <span className="font-bold text-xs text-[#172033] dark:text-white">Aliganj Distribution Branch</span>
              <p className="text-xs text-[#526075] dark:text-slate-300">
                E-3/776, Sector-I Aliganj, Lucknow, UP 226024
              </p>
              <span className="text-[10px] text-slate-500 block">Elevator Access &bull; 2-Wheeler / 3-Wheeler Bay</span>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB CONTENT: SELLER SPECIFIC TABS
         ======================================================== */}
      {(userRole === 'SELLER' || enabledRoles.includes('SELLER') || myListings.length > 0) && activeTab === 'offers' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-4">
          <h3 className="font-black text-sm text-[#172033] dark:text-white">
            Buyer Price Negotiations &amp; Offers
          </h3>

          {myListings.length === 0 ? (
            <div className="p-8 text-center bg-[#F7F9FC] dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
              <MessageSquare className="w-10 h-10 mx-auto text-slate-400" />
              <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No buyer price offers yet
              </h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                You currently have no products listed for sale. Post your first product to start receiving buyer inquiries and offers.
              </p>
              <Link
                href="/sell"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer"
              >
                <span>+ Post Your First Product</span>
              </Link>
            </div>
          ) : !hasAcceptedNegotiation ? (
            <div className="p-4 bg-[#F7F9FC] dark:bg-slate-800/60 rounded-2xl border border-[#E3E8F0] dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="font-bold text-xs text-[#172033] dark:text-white line-clamp-1">
                  {myListings[0].title}
                </h4>
                <p className="text-[11px] text-slate-500">
                  Listed Price: ₹{myListings[0].price.toLocaleString('en-IN')} &bull; Offer from: <strong>Rahul Verma</strong>
                </p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                  ₹{Math.round(myListings[0].price * 0.9).toLocaleString('en-IN')} Offered
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setHasAcceptedNegotiation(true);
                    confetti({ particleCount: 60, spread: 60, origin: { y: 0.6 } });
                    showToast('Offer accepted! Deal marked reserved for Rahul Verma.');
                  }}
                  className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  Accept Offer
                </button>
                <Link
                  href="/chat"
                  className="py-1.5 px-3 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold"
                >
                  Counter
                </Link>
              </div>
            </div>
          ) : (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
              <span>Offer accepted! Deal reserved. You can now dispatch it to the buyer.</span>
              <Link href="/deliver" className="font-bold underline">Dispatch via PORTEX Cargo</Link>
            </div>
          )}
        </div>
      )}

      {(userRole === 'SELLER' || enabledRoles.includes('SELLER') || myListings.length > 0) && activeTab === 'payouts' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h3 className="font-black text-sm text-[#172033] dark:text-white">
                Seller Escrow Payouts &amp; Bank Links
              </h3>
              <p className="text-xs text-slate-500">
                100% Escrow Protected: Funds credited automatically upon buyer delivery
              </p>
            </div>
            <span className="text-base font-black text-emerald-600">
              ₹{Number(sellerData?.sellerProfile?.totalRevenue ?? 0).toLocaleString('en-IN')} Total Settled
            </span>
          </div>

          {(sellerData?.settlements || []).length > 0 && (
            <div className="space-y-2 text-xs">
              {(sellerData.settlements || []).map((st: any) => (
                <div key={st.id} className="p-3 rounded-2xl bg-[#F7F9FC] dark:bg-slate-800/50 border border-[#E3E8F0] dark:border-slate-700 flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold text-[#172033] dark:text-white">{st.referenceId}</span>
                    <span className="block text-[11px] text-slate-500">Order {st.orderId} &bull; Net: ₹{st.netAmount} (Fee ₹{st.feeAmount})</span>
                  </div>
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-500">{st.status}</span>
                </div>
              ))}
            </div>
          )}

          <div className="p-4 bg-emerald-50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-500/30 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Banknote className="w-5 h-5 text-emerald-600" />
              <div>
                <span className="text-xs font-bold text-[#172033] dark:text-white block">
                  Primary Payout UPI Destination
                </span>
                <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  {sellerData?.sellerProfile?.upiId || ctxSellerProfile?.upiId || upiId || 'Not configured'}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500 text-white">
              Instant Credit
            </span>
          </div>
        </div>
      )}

      {/* ========================================================
          SELLER KYC VERIFICATION & INCOMING ORDERS (SELF-PICKUP & PORTER)
         ======================================================== */}
      {activeTab === 'seller' && (
        <div className="space-y-6">
          <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-black text-base text-[#172033] dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#0645A5] dark:text-[#4C8DF6]" />
                  <span>Marketplace Seller KYC &amp; Bank Verification</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Only Admin-approved verified sellers may publish public products on PORTEX TradeSquare.
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-black ${sellerData?.sellerProfile?.kycStatus === 'APPROVED'
                  ? 'bg-emerald-500/20 text-emerald-500'
                  : sellerData?.sellerProfile?.kycStatus === 'REJECTED' || sellerData?.sellerProfile?.kycStatus === 'SUSPENDED'
                    ? 'bg-rose-500/20 text-rose-400'
                    : 'bg-amber-500/20 text-amber-500'
                  }`}
              >
                Status: {sellerData?.sellerProfile?.kycStatus || 'NOT_SUBMITTED'}
              </span>
            </div>

            {sellerData?.sellerProfile?.reviewNotes && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-400 font-semibold">
                Admin Review Note: {sellerData.sellerProfile.reviewNotes} — Update details below and resubmit.
              </div>
            )}

            <form
              onSubmit={async e => {
                e.preventDefault();
                setSubmittingSellerKyc(true);
                try {
                  const res = await fetch('/api/seller', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(sellerKycForm),
                  });
                  const d = await res.json();
                  if (!res.ok || !d.success) {
                    showToast(d.error || 'Could not submit Seller KYC.');
                    return;
                  }
                  showToast('Seller KYC documents submitted for Admin verification!');
                  await loadSellerHub();
                } finally {
                  setSubmittingSellerKyc(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs"
            >
              <div>
                <label className="block text-[10px] font-bold mb-1">Store / Legal Name *</label>
                <input
                  type="text"
                  required
                  value={sellerKycForm.storeName}
                  onChange={e => setSellerKycForm(f => ({ ...f, storeName: e.target.value }))}
                  placeholder="e.g. Sharma Electronics"
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-[#E3E8F0] dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold mb-1">Business / Pickup Address *</label>
                <input
                  type="text"
                  required
                  value={sellerKycForm.address}
                  onChange={e => setSellerKycForm(f => ({ ...f, address: e.target.value }))}
                  placeholder="Full street address, City, PIN"
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-[#E3E8F0] dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold mb-1">Identity Doc (Aadhaar / Voter / Passport) *</label>
                <input
                  type="text"
                  required
                  value={sellerKycForm.identityDocNumber}
                  onChange={e => setSellerKycForm(f => ({ ...f, identityDocNumber: e.target.value }))}
                  placeholder="Document Number"
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-[#E3E8F0] dark:border-slate-700 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold mb-1">PAN Card Number *</label>
                <input
                  type="text"
                  required
                  value={sellerKycForm.panNumber}
                  onChange={e => setSellerKycForm(f => ({ ...f, panNumber: e.target.value.toUpperCase() }))}
                  placeholder="ABCDE1234F"
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-[#E3E8F0] dark:border-slate-700 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold mb-1">Bank Account Number *</label>
                <input
                  type="text"
                  required
                  value={sellerKycForm.bankAccountNo}
                  onChange={e => setSellerKycForm(f => ({ ...f, bankAccountNo: e.target.value }))}
                  placeholder="Settlement A/C No"
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-[#E3E8F0] dark:border-slate-700 font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold mb-1">Bank IFSC &amp; UPI ID *</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    required
                    value={sellerKycForm.bankIfsc}
                    onChange={e => setSellerKycForm(f => ({ ...f, bankIfsc: e.target.value.toUpperCase() }))}
                    placeholder="IFSC"
                    className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-[#E3E8F0] dark:border-slate-700 font-mono uppercase"
                  />
                  <input
                    type="text"
                    value={sellerKycForm.upiId}
                    onChange={e => setSellerKycForm(f => ({ ...f, upiId: e.target.value }))}
                    placeholder="seller@upi"
                    className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-[#E3E8F0] dark:border-slate-700"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="px-3.5 py-2 rounded-xl bg-[#EEF5FF] dark:bg-slate-800 border border-dashed border-[#0755C9]/50 dark:border-slate-600 font-bold cursor-pointer">
                  {sellerKycForm.identityDocUrl ? '✓ Identity Doc Attached' : 'Upload Identity Document Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await compressImageFile(f);
                        setSellerKycForm(prev => ({ ...prev, identityDocUrl: url }));
                      }
                    }}
                  />
                </label>
                <button
                  type="submit"
                  disabled={submittingSellerKyc}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white font-black cursor-pointer"
                >
                  {submittingSellerKyc ? 'Submitting...' : 'Submit / Resubmit Seller KYC'}
                </button>
              </div>
            </form>
          </div>

          {/* Incoming Seller Orders (Self-Pickup Handover + Porter Home Delivery) */}
          <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-4">
            <h3 className="font-black text-base text-[#172033] dark:text-white">
              Incoming Marketplace Orders ({sellerData?.incomingOrders?.length || 0})
            </h3>
            {(sellerData?.incomingOrders || []).length === 0 ? (
              <p className="text-xs text-slate-500">No incoming orders received yet.</p>
            ) : (
              <div className="space-y-3">
                {(sellerData.incomingOrders || []).map((ord: any) => (
                  <div
                    key={ord.id}
                    className="p-4 rounded-2xl bg-[#F7F9FC] dark:bg-slate-800/50 border border-[#E3E8F0] dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-[#0645A5] dark:text-[#4C8DF6]">#{ord.orderNumber}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[#0755C9]/15 text-[#0645A5] dark:text-sky-300 font-bold text-[10px]">
                          {ord.fulfillmentMode || 'PORTER_DELIVERY'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-bold text-[10px]">
                          {ord.selfPickupStatus || ord.delivery?.status || ord.escrowStatus}
                        </span>
                      </div>
                      <p className="font-bold text-[#172033] dark:text-white">{ord.listingTitle}</p>
                      <p className="text-slate-500">
                        Buyer: {ord.buyerName} &bull; Amount ₹{ord.productPrice}
                        {ord.delivery?.pickupOtp ? ` • Driver Pickup OTP: ${ord.delivery.pickupOtp}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {ord.fulfillmentMode === 'SELF_PICKUP' && ord.selfPickupStatus === 'AWAITING_SELLER_CONFIRM' && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch('/api/orders', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ orderId: ord.id, action: 'confirmAvailability' }),
                            });
                            if (res.ok) {
                              showToast('Confirmed availability! Buyer notified.');
                              loadSellerHub();
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#0755C9] text-white font-bold cursor-pointer"
                        >
                          Confirm Availability
                        </button>
                      )}
                      {ord.fulfillmentMode === 'SELF_PICKUP' && ord.selfPickupStatus === 'READY_FOR_PICKUP' && (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={4}
                            placeholder="Handover Code"
                            value={handoverInputs[ord.id] || ''}
                            onChange={e => setHandoverInputs(p => ({ ...p, [ord.id]: e.target.value }))}
                            className="w-28 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch('/api/orders', {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  orderId: ord.id,
                                  action: 'completeSelfPickup',
                                  handoverCode: handoverInputs[ord.id] || '',
                                }),
                              });
                              const d = await res.json();
                              if (!res.ok || !d.success) {
                                showToast(d.error || 'Invalid handover code');
                                return;
                              }
                              showToast('Self-pickup handover completed & escrow settled!');
                              loadSellerHub();
                            }}
                            className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black font-black cursor-pointer"
                          >
                            Complete Handover
                          </button>
                        </div>
                      )}
                      {ord.deliveryId && (
                        <Link
                          href={`/tracking/${ord.deliveryId}`}
                          className="px-3.5 py-1.5 rounded-xl bg-[#0755C9] text-white font-bold"
                        >
                          Track Driver &rarr;
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          COMMON / BUYER SPECIFIC TABS
         ======================================================== */}
      {activeTab === 'listings' && (() => {
        const formatAdDate = (isoStr?: string) => {
          const d = isoStr ? new Date(isoStr) : new Date();
          if (Number.isNaN(d.getTime())) return '18 DEC 2026';
          return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
        };

        const filteredMyListings = myListings.filter(item => {
          const verif = item.verificationStatus || 'APPROVED';
          const matchesQuery =
            !adsSearchQuery.trim() ||
            item.title.toLowerCase().includes(adsSearchQuery.trim().toLowerCase()) ||
            item.category.toLowerCase().includes(adsSearchQuery.trim().toLowerCase());
          if (!matchesQuery) return false;
          if (adsStatusFilter === 'ALL') return true;
          if (adsStatusFilter === 'PENDING') return verif === 'PENDING' && item.status !== 'SOLD';
          if (adsStatusFilter === 'SOLD') return item.status === 'SOLD';
          if (adsStatusFilter === 'PAUSED') return item.status === 'PAUSED' || verif === 'REJECTED';
          if (adsStatusFilter === 'ACTIVE') return verif === 'APPROVED' && item.status === 'ACTIVE';
          return true;
        });

        return (
          <div className="space-y-4">
            {/* OLX-Style My Ads Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#E3E8F0] dark:border-zinc-800">
              <div className="flex items-center gap-2.5">
                <h3 className="font-extrabold text-lg sm:text-xl text-[#172033] dark:text-white tracking-tight">
                  My Ads
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-[#EEF5FF] dark:bg-zinc-800 text-[#526075] dark:text-slate-300 text-xs font-bold">
                  {myListings.length}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {(sellerData?.sellerProfile?.kycStatus || ctxSellerProfile?.kycStatus) !== 'APPROVED' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab(enabledRoles.includes('SELLER') ? 'seller' : 'profile')}
                    className="py-1.5 px-3 bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Complete Seller KYC to Publish
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAdsSearchOpen(prev => !prev)}
                  className="p-2 rounded-xl border border-[#E3E8F0] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-zinc-800 cursor-pointer"
                  title="Search My Ads"
                >
                  <Search className="w-4 h-4" />
                </button>
                <Link
                  href="/sell"
                  className="py-2 px-3.5 bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-extrabold rounded-xl flex items-center gap-1.5 shadow-sm"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Post Ad</span>
                </Link>
              </div>
            </div>

            {/* Search & Status Filter Strip */}
            {(adsSearchOpen || adsSearchQuery) && (
              <div className="relative animate-in fade-in">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={adsSearchQuery}
                  onChange={e => setAdsSearchQuery(e.target.value)}
                  placeholder="Search your ads by title or category..."
                  className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-[#172033] dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
                {adsSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setAdsSearchQuery('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              {([
                { id: 'ALL', label: `All (${myListings.length})` },
                { id: 'ACTIVE', label: 'Active' },
                { id: 'PENDING', label: 'Pending' },
                { id: 'PAUSED', label: 'Paused / Rejected' },
                { id: 'SOLD', label: 'Sold' },
              ] as const).map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAdsStatusFilter(f.id)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${adsStatusFilter === f.id
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                    : 'bg-white dark:bg-zinc-900 text-[#526075] dark:text-slate-300 border-[#E3E8F0] dark:border-zinc-700 hover:bg-[#F7F9FC] dark:hover:bg-zinc-800'
                    }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredMyListings.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredMyListings.map(item => {
                  const verif = item.verificationStatus || 'APPROVED';
                  const isSold = item.status === 'SOLD';
                  const isPaused = item.status === 'PAUSED' || item.status === 'DRAFT';
                  const isRejected = verif === 'REJECTED';
                  const isPending = verif === 'PENDING' && !isSold && !isRejected;
                  const isLive = verif === 'APPROVED' && item.status === 'ACTIVE';

                  const createdTs = item.createdAt ? new Date(item.createdAt).getTime() : Date.now();
                  const expiryIso =
                    item.expiresAt ||
                    new Date((Number.isNaN(createdTs) ? Date.now() : createdTs) + 30 * 86400 * 1000).toISOString();

                  const statusBadge = isSold
                    ? { label: 'SOLD', cls: 'bg-slate-200 dark:bg-zinc-700 text-slate-700 dark:text-zinc-200', note: 'This item has been marked as sold' }
                    : isRejected
                      ? { label: 'REJECTED', cls: 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300', note: 'Rejected during moderation review — check details' }
                      : isPending
                        ? { label: 'PENDING', cls: 'bg-slate-200/90 dark:bg-zinc-700/80 text-slate-700 dark:text-slate-200', note: 'This ad is being processed and it will be live soon' }
                        : isPaused
                          ? { label: 'PAUSED', cls: 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300', note: 'This ad is paused and hidden from TradeSquare buyers' }
                          : { label: 'ACTIVE', cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300', note: 'This ad is active and visible on TradeSquare' };

                  const imgSrc =
                    item.images[0] ||
                    'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=600&q=80';
                  const listingChatsCount = conversations.filter(c => c.listingId === item.id).length;

                  return (
                    <div
                      key={item.id}
                      className="bg-white dark:bg-[#12213A] rounded-2xl border border-[#E3E8F0] dark:border-zinc-800 overflow-visible shadow-sm hover:shadow-md transition-all flex flex-col justify-between relative"
                    >
                      {/* Top Blurred-Backdrop Image Hero + Date Validity Banner */}
                      <div className="relative h-44 bg-zinc-900 rounded-t-2xl overflow-hidden">
                        <img
                          src={imgSrc}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-45"
                        />
                        <img
                          src={imgSrc}
                          alt={item.title}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src =
                              'https://images.unsplash.com/photo-1589384267710-7a170981ca78?auto=format&fit=crop&w=600&q=80';
                          }}
                          className="relative z-10 w-full h-full object-contain"
                        />
                        <div className="absolute top-0 inset-x-0 z-20 bg-black/55 backdrop-blur-xs py-1 px-3 text-center text-[11px] font-bold tracking-wide text-white uppercase">
                          FROM: {formatAdDate(item.createdAt)} - TO: {formatAdDate(expiryIso)}
                        </div>
                      </div>

                      {/* Card Body */}
                      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                        <div className="space-y-2.5">
                          {/* Status Pill + Three-Dot Menu */}
                          <div className="flex items-center justify-between gap-2 relative">
                            <span className={`px-3 py-0.5 rounded-full text-[11px] font-extrabold tracking-wide uppercase ${statusBadge.cls}`}>
                              {statusBadge.label}
                            </span>

                            <div className="relative">
                              <button
                                type="button"
                                onClick={() => setOpenAdMenuId(prev => (prev === item.id ? null : item.id))}
                                className="p-1.5 rounded-full text-[#526075] dark:text-slate-300 hover:bg-[#EEF5FF] dark:hover:bg-zinc-800 cursor-pointer"
                                aria-label="Ad options"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {openAdMenuId === item.id && (
                                <div className="absolute right-0 top-8 z-30 w-44 rounded-xl bg-white dark:bg-zinc-900 border border-[#E3E8F0] dark:border-zinc-700 shadow-xl py-1 text-xs font-semibold">
                                  <Link
                                    href={`/listings/${item.id}`}
                                    onClick={() => setOpenAdMenuId(null)}
                                    className="block px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-[#EEF5FF] dark:hover:bg-zinc-800"
                                  >
                                    View Ad Details
                                  </Link>
                                  {!isSold && verif === 'APPROVED' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateListing(item.id, { status: isPaused ? 'ACTIVE' : 'PAUSED' });
                                        setOpenAdMenuId(null);
                                        showToast(isPaused ? 'Ad activated on TradeSquare.' : 'Ad paused.');
                                      }}
                                      className="w-full text-left px-3 py-2 text-slate-700 dark:text-slate-200 hover:bg-[#EEF5FF] dark:hover:bg-zinc-800 cursor-pointer"
                                    >
                                      {isPaused ? 'Activate Ad' : 'Pause Ad'}
                                    </button>
                                  )}
                                  {!isSold && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateListing(item.id, { status: 'SOLD' });
                                        setOpenAdMenuId(null);
                                        showToast('Marked ad as Sold!');
                                      }}
                                      className="w-full text-left px-3 py-2 text-emerald-700 dark:text-emerald-400 hover:bg-[#EEF5FF] dark:hover:bg-zinc-800 cursor-pointer"
                                    >
                                      Mark as Sold
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenAdMenuId(null);
                                      deleteListing(item.id);
                                      showToast('Listing removed from My Ads');
                                    }}
                                    className="w-full text-left px-3 py-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                  >
                                    Delete Ad
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Vertical Bar Status Note */}
                          <div className="border-l-2 border-slate-300 dark:border-zinc-700 pl-2.5 text-xs text-[#526075] dark:text-slate-300">
                            {statusBadge.note}
                          </div>

                          {/* Price & Title */}
                          <div>
                            <div className="text-lg font-extrabold text-[#172033] dark:text-white tracking-tight">
                              ₹ {item.price.toLocaleString('en-IN')}
                            </div>
                            <h4 className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
                              {item.title}
                            </h4>
                          </div>
                        </div>

                        <div className="space-y-3 pt-1">
                          {/* 4-Column OLX Stats Bar */}
                          <div className="grid grid-cols-4 bg-[#EEF5FF] dark:bg-zinc-800/75 rounded-xl py-2.5 px-1 text-center">
                            <div className="space-y-0.5">
                              <div className="text-sm font-bold text-[#172033] dark:text-white">{item.views ?? 0}</div>
                              <div className="flex items-center justify-center gap-1 text-[11px] text-[#526075] dark:text-slate-400">
                                <Eye className="w-3 h-3" />
                                <span>Views</span>
                              </div>
                            </div>
                            <div className="space-y-0.5">
                              <div className="text-sm font-bold text-[#172033] dark:text-white">{listingChatsCount}</div>
                              <div className="flex items-center justify-center gap-1 text-[11px] text-[#526075] dark:text-slate-400">
                                <MessageSquare className="w-3 h-3" />
                                <span>Chats</span>
                              </div>
                            </div>
                            <div className="space-y-0.5">
                              <div className="text-sm font-bold text-rose-700 dark:text-rose-400">0</div>
                              <div className="flex items-center justify-center gap-1 text-[11px] text-rose-700/80 dark:text-rose-400/90">
                                <Phone className="w-3 h-3" />
                                <span>Calls</span>
                              </div>
                            </div>
                            <div className="space-y-0.5">
                              <div className="text-sm font-bold text-[#172033] dark:text-white">{item.likes ?? 0}</div>
                              <div className="flex items-center justify-center gap-1 text-[11px] text-[#526075] dark:text-slate-400">
                                <Heart className="w-3 h-3" />
                                <span>Wishlist</span>
                              </div>
                            </div>
                          </div>

                          {/* View all packages button */}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => openPackagesModal({ id: item.id, title: item.title })}
                              className="flex-1 py-2.5 px-3 rounded-xl border-2 border-blue-800/80 dark:border-sky-400/70 text-blue-900 dark:text-sky-300 font-extrabold text-xs hover:bg-blue-50 dark:hover:bg-sky-950/30 transition-colors cursor-pointer"
                            >
                              View all packages
                            </button>
                            {isLive && (
                              <Link
                                href={`/listings/${item.id}`}
                                className="py-2.5 px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs flex items-center justify-center"
                                title="Open live listing"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-8 text-center bg-[#F7F9FC] dark:bg-slate-800/40 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-2">
                <p className="text-xs text-slate-500">
                  {myListings.length === 0 ? 'No ads posted yet.' : 'No ads match your current search or filter.'}
                </p>
                <Link href="/sell" className="inline-block py-2 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl">
                  + Post Your First Ad
                </Link>
              </div>
            )}

            {/* Boost & Packages Modal */}
            {packagesModalListing && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
                <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 border border-[#E3E8F0] dark:border-zinc-800 shadow-2xl space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-[#172033] dark:text-white">
                        Seller Ad Packages &amp; Boost Plans
                      </h4>
                      <p className="text-xs text-[#526075] dark:text-slate-400">
                        For ad: <strong className="text-slate-800 dark:text-slate-200">{packagesModalListing.title}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPackagesModalListing(null)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#526075] dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {activeSubPlan && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 font-bold">
                      Current Plan: {activeSubPlan.planName} (Active)
                    </div>
                  )}

                  {loadingPlans ? (
                    <div className="py-6 text-center text-xs text-slate-500">Loading available packages...</div>
                  ) : subscriptionPlans.length > 0 ? (
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {subscriptionPlans.map((plan: any) => {
                        const isCurrent = activeSubPlan?.planCode === plan.code;
                        return (
                          <div
                            key={plan.code}
                            className="p-3.5 rounded-2xl border border-[#E3E8F0] dark:border-zinc-700 bg-[#F7F9FC] dark:bg-zinc-800/50 flex items-center justify-between gap-3"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-sm text-[#172033] dark:text-white">{plan.name}</span>
                                {plan.discountPercent > 0 && (
                                  <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-600 dark:text-teal-300 text-[10px] font-bold">
                                    {plan.discountPercent}% Delivery Savings
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#526075] dark:text-slate-400">
                                {plan.description || `${plan.durationDays} days validity`}
                              </p>
                            </div>

                            <div className="text-right shrink-0 space-y-1">
                              <div className="text-sm font-black text-[#172033] dark:text-white">
                                ₹{Number(plan.priceMonthly || 0).toLocaleString('en-IN')}
                              </div>
                              <button
                                type="button"
                                disabled={isCurrent || subscribingCode === plan.code}
                                onClick={() => handleSubscribePlan(plan.code)}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${isCurrent
                                  ? 'bg-emerald-600/20 text-emerald-500 cursor-default'
                                  : 'bg-[#0755C9] hover:bg-[#0645A5] text-white'
                                  }`}
                              >
                                {isCurrent ? 'Active' : subscribingCode === plan.code ? 'Activating...' : 'Select Plan'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-zinc-800 text-xs text-slate-500">
                      Standard 30-day free ad validity is currently active for all PORTEX listings.
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setPackagesModalListing(null)}
                      className="px-4 py-2 rounded-xl bg-[#EEF5FF] dark:bg-zinc-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {(activeTab === 'deliveries' || activeTab === 'trips') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-[#172033] dark:text-white">
                {userRole === 'DRIVER'
                  ? 'Assigned Driver Trips'
                  : userRole === 'SELLER'
                    ? 'Dispatched & Sold Goods Fulfillment Records'
                    : 'My Orders & Delivery History'}{' '}
                ({deliveries.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Permanent records of all order deliveries, logistics OTPs, and escrow settlements
              </p>
            </div>
            {userRole !== 'DRIVER' && (
              <Link
                href="/deliver"
                className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1 shadow-sm"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>+ Book Trip</span>
              </Link>
            )}
          </div>

          <div className="space-y-3">
            {deliveries.length === 0 ? (
              <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-[#E3E8F0] dark:border-slate-700 text-center space-y-2 text-xs">
                <Truck className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="font-bold text-[#172033] dark:text-white">No deliveries found for your account</p>
                <p className="text-slate-500">Your cargo bookings and marketplace deliveries will appear here automatically.</p>
              </div>
            ) : deliveries.map(del => {
              const isDelivered = del.status === 'DELIVERED';
              const isCancelled = del.status === 'CANCELLED';
              const canCancel = canCustomerCancelDelivery(del.status);
              return (
                <div
                  key={del.id}
                  className="p-4 sm:p-5 bg-white dark:bg-slate-900 rounded-2xl border border-[#E3E8F0] dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{del.trackingNumber}</span>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase ${getDeliveryStatusBadgeClasses(del.status)}`}
                      >
                        {isDelivered ? 'COMPLETED' : getDeliveryStatusLabel(del.status)}
                      </span>
                    </div>
                    <h4 className="font-bold text-[#172033] dark:text-white text-xs">
                      {del.packageType}
                    </h4>
                    <div className="text-[#526075] dark:text-slate-400 text-[11px]">
                      {del.pickup.address.split(',')[0]} &rarr; {del.drop.address.split(',')[0]}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Vehicle: {del.vehicleType.replace(/_/g, ' ')} &bull; Weight: {del.packageWeightKg} kg &bull;{' '}
                      {isDelivered ? 'POD Verified' : `Pickup OTP: ${del.pickup.otp}`}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0 flex-wrap">
                    <div className="text-right mr-2">
                      <span className="font-black text-sm text-[#172033] dark:text-white block">
                        ₹{del.pricing.totalAmount}
                      </span>
                      <span className="text-[10px] text-emerald-500 font-medium">
                        {isCancelled ? 'Refund Initiated' : isDelivered ? 'Escrow Released' : 'Held in Escrow'}
                      </span>
                    </div>

                    {canCancel && (
                      <button
                        type="button"
                        disabled={cancellingBookingId === del.id}
                        onClick={() => handleCancelBookingFromDashboard(del.id)}
                        className="py-1.5 px-3 bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 border border-rose-500/30 font-black text-xs rounded-xl cursor-pointer disabled:opacity-60"
                      >
                        {cancellingBookingId === del.id ? 'Cancelling...' : 'Cancel Ride'}
                      </button>
                    )}

                    <Link
                      href={`/tracking/${del.id}`}
                      className="py-1.5 px-3 bg-[#0755C9] hover:bg-[#0645A5] text-white font-bold text-xs rounded-xl shadow-sm"
                    >
                      {isDelivered ? 'View POD' : 'Track Live \u2192'}
                    </Link>
                    <button
                      type="button"
                      onClick={() => setSelectedInvoiceBooking(del)}
                      className="py-1.5 px-3 bg-[#EEF5FF] dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      Invoice
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'wishlist' && (
        <div className="space-y-4">
          <h3 className="font-bold text-sm text-[#172033] dark:text-white">
            Saved Wishlist Items ({favoriteListings.length})
          </h3>
          {favoriteListings.length > 0 ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {favoriteListings.map(item => (
                <ListingCard key={item.id} listing={item} />
              ))}
            </div>
          ) : (
            <div className="p-8 text-center bg-[#F7F9FC] dark:bg-slate-800/40 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-2">
              <p className="text-xs text-slate-500">Your wishlist is empty.</p>
              <Link href="/marketplace" className="inline-block py-2 px-4 bg-[#0755C9] text-white text-xs font-bold rounded-xl">
                Explore Marketplace
              </Link>
            </div>
          )}
        </div>
      )}

      {activeTab === 'addresses' && (
        <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-[#172033] dark:text-white">
              Saved Delivery &amp; Pickup Addresses ({savedAddresses.length})
            </h3>
            <span className="text-[11px] text-slate-500">Manage below in Account Hub</span>
          </div>
          {savedAddresses.length === 0 ? (
            <p className="text-xs text-slate-500">No saved delivery addresses yet. Add one in the Account Hub panel below.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {savedAddresses.map(addr => (
                <div
                  key={addr.id}
                  className={`p-4 rounded-2xl border space-y-1 ${addr.isDefault
                    ? 'border-blue-500/40 bg-blue-50/20 dark:bg-slate-800'
                    : 'border-[#E3E8F0] dark:border-slate-700 bg-white dark:bg-slate-800'
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#172033] dark:text-white">{addr.tag || 'Saved Address'}</span>
                    {addr.isDefault && (
                      <span className="text-[9px] bg-[#0755C9] text-white font-bold px-1.5 py-0.2 rounded">Default</span>
                    )}
                  </div>
                  <p className="text-[#526075] dark:text-slate-300">
                    {addr.line1}, {addr.city}{addr.state ? `, ${addr.state}` : ''} {addr.pincode}
                  </p>
                  <span className="text-[10px] text-slate-400">
                    {addr.contactName} &bull; {addr.contactPhone}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'profile' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-8 animate-in fade-in">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-100 dark:border-slate-800 gap-4">
            <div>
              <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
                <Settings className="w-5 h-5 text-[#0645A5]" />
                <span>Account Profile &amp; Preferences</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Update your personal identity, contact details, operating persona, and UPI payout configurations.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => logoutUser()}
                className="px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl border border-rose-200 dark:border-rose-900/50 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-8">
            {/* 1. Independent Buyer & Seller Profile Photo & Store Management */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Buyer Independent Profile */}
              <div className="p-5 bg-[#F7F9FC] dark:bg-slate-800/50 rounded-2xl border border-[#E3E8F0] dark:border-slate-700/60 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-blue-600 dark:text-sky-400">
                      Buyer Profile &amp; Photo
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Stored independently from your Seller store photo &amp; logo.
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-sky-300">
                    {enabledRoles.includes('BUYER') || buyerProfile ? 'Active' : 'Not Activated'}
                  </span>
                </div>

                {enabledRoles.includes('BUYER') || buyerProfile ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-4">
                      <img
                        src={buyerPhotoUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80'}
                        alt="Buyer profile"
                        className="w-16 h-16 rounded-2xl object-cover border-2 border-blue-500"
                      />
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="file"
                          ref={avatarFileRef}
                          onChange={async e => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setUploadingAvatar(true);
                            try {
                              const url = await compressImageFile(file, 400, 400, 0.85);
                              setBuyerPhotoUrl(url);
                              setAvatar(url);
                              showToast('Buyer photo ready — click Save Buyer Profile.');
                            } finally {
                              setUploadingAvatar(false);
                            }
                          }}
                          accept="image/*"
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => avatarFileRef.current?.click()}
                          className="px-3 py-1.5 bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-bold rounded-xl cursor-pointer"
                        >
                          {uploadingAvatar ? 'Compressing...' : buyerPhotoUrl ? 'Change Buyer Photo' : 'Upload Buyer Photo'}
                        </button>
                        {buyerPhotoUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setBuyerPhotoUrl('');
                              showToast('Buyer photo cleared — click Save Buyer Profile to apply.');
                            }}
                            className="px-2.5 py-1.5 text-rose-500 border border-rose-300 dark:border-rose-800 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <label className="block text-[10px] font-bold mb-1">Buyer Display Name</label>
                        <input
                          type="text"
                          value={buyerDisplayName}
                          onChange={e => setBuyerDisplayName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold mb-1">Buyer PIN Code</label>
                        <input
                          type="text"
                          value={buyerPincode}
                          onChange={e => setBuyerPincode(e.target.value)}
                          maxLength={6}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingBuyerProfile}
                      onClick={handleSaveBuyerOnly}
                      className="px-4 py-2 bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      {savingBuyerProfile ? 'Saving Buyer...' : 'Save Buyer Profile'}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Activate Buyer Profile below to shop on TradeSquare &amp; save favorites under your existing account.
                  </p>
                )}
              </div>

              {/* Seller Independent Profile & Store Logo */}
              <div className="p-5 bg-[#F7F9FC] dark:bg-slate-800/50 rounded-2xl border border-[#E3E8F0] dark:border-slate-700/60 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0645A5] dark:text-[#4C8DF6]">
                      Seller Store Profile &amp; Logo
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Stored independently from your Buyer personal photo.
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0755C9]/15 text-[#0645A5] dark:text-[#4C8DF6]">
                    {sellerData?.sellerProfile?.kycStatus || ctxSellerProfile?.kycStatus || 'Not Activated'}
                  </span>
                </div>

                {enabledRoles.includes('SELLER') || sellerData?.sellerProfile || ctxSellerProfile ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-4">
                      <img
                        src={sellerPhotoUrl || sellerShopLogoUrl || 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=250&q=80'}
                        alt="Seller store photo"
                        className="w-16 h-16 rounded-2xl object-cover border-2 border-[#0755C9]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="file"
                          ref={sellerPhotoInputRef}
                          accept="image/*"
                          className="hidden"
                          onChange={async e => {
                            const f = e.target.files?.[0];
                            if (f) {
                              setSellerPhotoUrl(await compressImageFile(f, 400, 400, 0.85));
                              showToast('Seller photo updated — click Save Seller Profile.');
                            }
                          }}
                        />
                        <input
                          type="file"
                          ref={shopLogoInputRef}
                          accept="image/*"
                          className="hidden"
                          onChange={async e => {
                            const f = e.target.files?.[0];
                            if (f) {
                              setSellerShopLogoUrl(await compressImageFile(f, 400, 400, 0.85));
                              showToast('Business logo updated — click Save Seller Profile.');
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => sellerPhotoInputRef.current?.click()}
                          className="px-3 py-1.5 bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-bold rounded-xl cursor-pointer"
                        >
                          {sellerPhotoUrl ? 'Change Seller Photo' : 'Upload Seller Photo'}
                        </button>
                        <button
                          type="button"
                          onClick={() => shopLogoInputRef.current?.click()}
                          className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-[#0755C9]/40 text-[#0645A5] dark:text-[#4C8DF6] text-xs font-bold rounded-xl cursor-pointer"
                        >
                          {sellerShopLogoUrl ? 'Change Business Logo' : 'Upload Business Logo'}
                        </button>
                        {sellerPhotoUrl && (
                          <button
                            type="button"
                            onClick={() => setSellerPhotoUrl('')}
                            className="px-2.5 py-1.5 text-rose-500 border border-rose-300 dark:border-rose-800 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            Remove Photo
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <label className="block text-[10px] font-bold mb-1">Seller Type</label>
                        <select
                          value={sellerType}
                          onChange={e => setSellerType(e.target.value as 'INDIVIDUAL' | 'BUSINESS')}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                        >
                          <option value="INDIVIDUAL">Individual Seller</option>
                          <option value="BUSINESS">Business Seller</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold mb-1">Store Description</label>
                        <input
                          type="text"
                          value={sellerStoreDesc}
                          onChange={e => setSellerStoreDesc(e.target.value)}
                          placeholder="Verified electronics & home goods"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingSellerProfile}
                      onClick={handleSaveSellerOnly}
                      className="px-4 py-2 bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      {savingSellerProfile ? 'Saving Seller...' : 'Save Seller Profile'}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    No Seller profile yet. Use &ldquo;Become a Seller&rdquo; below to link a Seller store to this account.
                  </p>
                )}
              </div>
            </div>

            {/* 1B. Business (B2B) Independent Profile & Logo */}
            <div className="p-5 bg-[#F7F9FC] dark:bg-slate-800/50 rounded-2xl border border-[#E3E8F0] dark:border-slate-700/60 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Business (B2B) Profile, GSTIN &amp; Logo
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Stored independently from your Buyer personal photo and Seller store logo.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    {ctxBusinessProfile?.verificationStatus || (enabledRoles.includes('ENTERPRISE') ? 'ACTIVE' : 'Not Activated')}
                  </span>
                  {enabledRoles.includes('ENTERPRISE') && (
                    <Link href="/business" className="text-[11px] font-bold text-[#0645A5] hover:underline">
                      Open B2B Portal &rarr;
                    </Link>
                  )}
                </div>
              </div>

              {enabledRoles.includes('ENTERPRISE') || ctxBusinessProfile ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <img
                      src={bizLogoUrl || 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=250&q=80'}
                      alt="Business B2B logo"
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-emerald-500"
                    />
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="file"
                        ref={businessLogoInputRef}
                        accept="image/*"
                        className="hidden"
                        onChange={async e => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setBizLogoUrl(await compressImageFile(f, 400, 400, 0.85));
                            showToast('Business logo updated — click Save Business Profile.');
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => businessLogoInputRef.current?.click()}
                        className="px-3 py-1.5 bg-[#172033] hover:bg-[#1A2D4D] text-white text-xs font-bold rounded-xl cursor-pointer"
                      >
                        {bizLogoUrl ? 'Change Business Logo' : 'Upload Business Logo'}
                      </button>
                      {bizLogoUrl && (
                        <button
                          type="button"
                          onClick={() => setBizLogoUrl('')}
                          className="px-2.5 py-1.5 text-rose-500 border border-rose-300 dark:border-rose-800 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          Remove Logo
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <input
                      type="text"
                      value={bizCompanyName}
                      onChange={e => setBizCompanyName(e.target.value)}
                      placeholder="Company Legal Name *"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      value={bizGstin}
                      onChange={e => setBizGstin(e.target.value.toUpperCase())}
                      placeholder="GSTIN"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono uppercase"
                    />
                    <input
                      type="email"
                      value={bizBillingEmail}
                      onChange={e => setBizBillingEmail(e.target.value)}
                      placeholder="Business Billing Email"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      value={bizContactPhone}
                      onChange={e => setBizContactPhone(e.target.value)}
                      placeholder="Business Contact Number"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      value={bizBillingAddress}
                      onChange={e => setBizBillingAddress(e.target.value)}
                      placeholder="Business Address"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={bizCity}
                      onChange={e => setBizCity(e.target.value)}
                      placeholder="City"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      value={bizStateName}
                      onChange={e => setBizStateName(e.target.value)}
                      placeholder="State"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      value={bizPincode}
                      onChange={e => setBizPincode(e.target.value)}
                      placeholder="PIN Code"
                      maxLength={6}
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      value={bizDescription}
                      onChange={e => setBizDescription(e.target.value)}
                      placeholder="Business Description & Wholesale Specialization"
                      className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 sm:col-span-3"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input type="checkbox" checked={bizBulkBuy} onChange={e => setBizBulkBuy(e.target.checked)} />
                        <span>Bulk Purchasing</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input type="checkbox" checked={bizBulkSell} onChange={e => setBizBulkSell(e.target.checked)} />
                        <span>Bulk Selling</span>
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={savingBusinessProfile}
                      onClick={handleSaveBusinessOnly}
                      className="px-4 py-2 bg-[#0755C9] hover:bg-[#0645A5] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      {savingBusinessProfile ? 'Saving Business...' : 'Save Business (B2B) Profile'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No Business (B2B) profile linked yet. Use &ldquo;Activate Business (B2B) Profile&rdquo; below to add B2B billing, GSTIN, and bulk shipping under this User ID.
                </p>
              )}
            </div>

            {/* 2. Personal Information Grid */}
            <div className="space-y-4">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#526075] dark:text-slate-400">
                Personal Identity &amp; Contact
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Mobile Number (+91) *
                  </label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    City / Operational Hub *
                  </label>
                  <select
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  >
                    <option value="Lucknow">Lucknow (Central Hub)</option>
                    <option value="Kanpur">Kanpur</option>
                    <option value="Delhi NCR">Delhi NCR</option>
                    <option value="Varanasi">Varanasi</option>
                    <option value="Bengaluru">Bengaluru</option>
                    <option value="Mumbai">Mumbai</option>
                    <option value="Pune">Pune</option>
                    <option value="Kolkata">Kolkata</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 3. Account Mode / Role Switcher */}
            <div className="space-y-3">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-[#526075] dark:text-slate-400">
                Primary Account Persona &amp; Operating Mode
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => setRole('BUYER')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${role === 'BUYER'
                    ? 'border-[#0755C9] bg-blue-50/70 dark:bg-blue-950/40 ring-2 ring-blue-600/40 shadow-sm'
                    : 'border-[#E3E8F0] dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <ShoppingBag className="w-4 h-4 text-blue-600" />
                    {role === 'BUYER' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                  </div>
                  <div className="font-extrabold text-xs text-[#172033] dark:text-white">Buyer</div>
                  <div className="text-[10px] text-slate-500">Shop marketplace &amp; book couriers</div>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('SELLER')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${role === 'SELLER'
                    ? 'border-[#0755C9]/40 bg-[#EEF5FF] dark:bg-[#1A2D4D]/40 ring-2 ring-[#0755C9]/30 shadow-sm'
                    : 'border-[#E3E8F0] dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <Banknote className="w-4 h-4 text-[#0645A5]" />
                    {role === 'SELLER' && <CheckCircle2 className="w-4 h-4 text-[#0645A5]" />}
                  </div>
                  <div className="font-extrabold text-xs text-[#172033] dark:text-white">Seller</div>
                  <div className="text-[10px] text-slate-500">Publish products &amp; UPI payouts</div>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('ENTERPRISE')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${role === 'ENTERPRISE'
                    ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 ring-2 ring-emerald-600/40 shadow-sm'
                    : 'border-[#E3E8F0] dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <Truck className="w-4 h-4 text-emerald-600" />
                    {role === 'ENTERPRISE' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                  </div>
                  <div className="font-extrabold text-xs text-[#172033] dark:text-white">PORTEX Services</div>
                  <div className="text-[10px] text-slate-500">Bulk freight, B2B &amp; 18% GST invoices</div>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('DRIVER')}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${role === 'DRIVER'
                    ? 'border-[#0755C9] bg-[#EEF5FF] dark:bg-[#1A2D4D]/40 ring-2 ring-[#0755C9]/40 shadow-sm'
                    : 'border-[#E3E8F0] dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <Zap className="w-4 h-4 text-[#0755C9]" />
                    {role === 'DRIVER' && <CheckCircle2 className="w-4 h-4 text-[#0755C9]" />}
                  </div>
                  <div className="font-extrabold text-xs text-[#172033] dark:text-white">Driver Partner</div>
                  <div className="text-[10px] text-slate-500">Accept delivery runs &amp; earn</div>
                </button>
              </div>
            </div>

            {/* 4. Pickup & Delivery Logistics Address */}
            <div className="space-y-4">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#526075] dark:text-slate-400">
                Default Logistics &amp; Shipping Location
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Street Address / Locality
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    placeholder="House/Plot, Street, Area name"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Pincode
                  </label>
                  <input
                    type="text"
                    value={pincode}
                    onChange={e => setPincode(e.target.value)}
                    placeholder="226010"
                    maxLength={6}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  />
                </div>
              </div>
            </div>

            {/* 5. Seller Payout Details (UPI & Store) */}
            <div className="p-5 bg-gradient-to-br from-[#EEF5FF] to-[#F7F9FC] dark:from-slate-800/60 dark:to-slate-800/40 rounded-2xl border border-[#E3E8F0] dark:border-slate-700 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#172033] dark:text-[#4C8DF6]">
                    Seller Store &amp; Instant Payout Settings
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Buyers pay into escrow. When delivered, funds transfer automatically to this UPI ID.
                  </p>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  Zero Commission P2P
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Store / Shop Display Name
                  </label>
                  <input
                    type="text"
                    value={shopName}
                    onChange={e => setShopName(e.target.value)}
                    placeholder="e.g. Ramesh Electronics &amp; Curated Tech"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Payout UPI ID (Instant Escrow Release) *
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={e => setUpiId(e.target.value)}
                    placeholder="e.g. ramesh@okhdfcbank"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-mono font-bold text-blue-600 dark:text-blue-400 focus:outline-none focus:ring-2 focus:ring-[#0755C9]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Bank Account Number (Backup)
                  </label>
                  <input
                    type="text"
                    value={bankAcc}
                    onChange={e => setBankAcc(e.target.value)}
                    placeholder="912010045678912"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Bank IFSC Code
                  </label>
                  <input
                    type="text"
                    value={bankIfsc}
                    onChange={e => setBankIfsc(e.target.value)}
                    placeholder="HDFC0001024"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-mono uppercase"
                  />
                </div>
              </div>
            </div>

            {/* 6. Dynamic Enterprise or Driver Sections */}
            {role === 'ENTERPRISE' && (
              <div className="p-4 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-500/30 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Company Legal Name *
                  </label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={e => setBusinessName(e.target.value)}
                    placeholder="e.g. Sharma Distribution Pvt Ltd"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    GSTIN Number (18% ITC Tax Credit)
                  </label>
                  <input
                    type="text"
                    value={gstin}
                    onChange={e => setGstin(e.target.value)}
                    placeholder="09AAECS1429B1Z2"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-mono uppercase"
                  />
                </div>
              </div>
            )}

            {role === 'DRIVER' && (
              <div className="p-4 bg-[#EEF5FF] dark:bg-[#1A2D4D]/20 rounded-2xl border border-[#0755C9]/30 text-xs space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Vehicle You Operate
                </label>
                <select
                  value={vehicle}
                  onChange={e => setVehicle(e.target.value as DeliveryVehicleType)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#172033] dark:text-white font-medium"
                >
                  <option value="TATA_ACE_MINI_TRUCK">Tata Ace Mini Truck (Chota Hathi - 750kg)</option>
                  <option value="TWO_WHEELER">2-Wheeler (Express Courier Bike)</option>
                  <option value="THREE_WHEELER_AUTO">3-Wheeler Auto (500kg)</option>
                  <option value="PICKUP_8FT">8ft Pickup Truck (1200kg)</option>
                  <option value="TEMPO_CLOSED">Closed Container Tempo (1500kg)</option>
                </select>
              </div>
            )}

            {/* Bottom Actions Row */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-6 py-3 bg-gradient-to-r from-[#0755C9] to-[#0645A5] hover:from-[#0645A5] hover:to-[#053887] text-white font-extrabold text-xs rounded-xl shadow-lg shadow-[#0755C9]/25 flex items-center gap-2 transition-all hover:scale-[1.02] cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? 'Saving Changes...' : 'Save Profile Changes'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setName(currentUser.name);
                    setEmail(currentUser.email);
                    setPhone(currentUser.phone);
                    showToast('Profile reset to saved values');
                  }}
                  className="px-4 py-3 bg-[#EEF5FF] dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <button
                type="button"
                onClick={() => logoutUser()}
                className="px-4 py-2.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-bold text-xs rounded-xl border border-rose-200 dark:border-rose-900/50 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out of Account</span>
              </button>
            </div>
          </form>

          {/* Account Linking: "Become a Seller" (for Buyers) & "Activate Buyer Profile" (for Sellers) */}
          {!enabledRoles.includes('SELLER') && !sellerData?.sellerProfile && !ctxSellerProfile && (
            <form
              id="become-seller"
              onSubmit={handleActivateSellerSubmit}
              className="p-5 bg-gradient-to-br from-[#0755C9]/10 to-[#EEF5FF] dark:from-[#172033] dark:to-slate-900 rounded-2xl border border-[#0755C9]/40 dark:border-[#1A2D4D] space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-black text-sm text-[#172033] dark:text-[#4C8DF6]">
                    Become a Seller (Link to Existing Account)
                  </h3>
                  <p className="text-[11px] text-[#526075] dark:text-slate-400">
                    Keep your Buyer profile, wishlist, and order history intact while activating Seller store &amp; KYC under the same User ID.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {(['INDIVIDUAL', 'BUSINESS'] as const).map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setActivateSellerForm(f => ({ ...f, sellerType: t }))}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${activateSellerForm.sellerType === t
                        ? 'bg-[#0755C9] text-white'
                        : 'bg-white dark:bg-slate-800 text-[#526075] dark:text-slate-300'
                        }`}
                    >
                      {t === 'INDIVIDUAL' ? 'Individual Seller' : 'Business Seller'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Store / Display Name *"
                  value={activateSellerForm.storeName}
                  onChange={e => setActivateSellerForm(f => ({ ...f, storeName: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="text"
                  required
                  placeholder="Pickup / Business Address *"
                  value={activateSellerForm.address}
                  onChange={e => setActivateSellerForm(f => ({ ...f, address: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="text"
                  required
                  placeholder="PAN Card Number *"
                  value={activateSellerForm.panNumber}
                  onChange={e => setActivateSellerForm(f => ({ ...f, panNumber: e.target.value.toUpperCase() }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono uppercase"
                />
                <input
                  type="text"
                  required
                  placeholder="Identity Doc No (Aadhaar / Voter) *"
                  value={activateSellerForm.identityDocNumber}
                  onChange={e => setActivateSellerForm(f => ({ ...f, identityDocNumber: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                />
                <input
                  type="text"
                  required
                  placeholder="Bank Account Number *"
                  value={activateSellerForm.bankAccountNo}
                  onChange={e => setActivateSellerForm(f => ({ ...f, bankAccountNo: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                />
                <input
                  type="text"
                  placeholder="Bank IFSC / UPI ID"
                  value={activateSellerForm.upiId}
                  onChange={e => setActivateSellerForm(f => ({ ...f, upiId: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="text"
                  placeholder="About Store / Business Description"
                  value={activateSellerForm.storeDescription}
                  onChange={e => setActivateSellerForm(f => ({ ...f, storeDescription: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 sm:col-span-2"
                />
                <input
                  type="password"
                  placeholder="Confirm Account Password (Optional)"
                  value={activateSellerForm.password}
                  onChange={e => setActivateSellerForm(f => ({ ...f, password: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <label className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#0755C9]/40 text-[#0645A5] dark:text-[#4C8DF6] font-bold cursor-pointer">
                    {activateSellerForm.profilePhotoUrl ? '✓ Seller Photo Attached' : 'Upload Independent Seller Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async e => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const url = await compressImageFile(f, 400, 400, 0.85);
                          setActivateSellerForm(p => ({ ...p, profilePhotoUrl: url }));
                        }
                      }}
                    />
                  </label>
                  {activateSellerForm.sellerType === 'BUSINESS' && (
                    <label className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#0755C9]/40 text-[#0645A5] dark:text-[#4C8DF6] font-bold cursor-pointer">
                      {activateSellerForm.shopLogoUrl ? '✓ Business Logo Attached' : 'Upload Business Logo'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async e => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const url = await compressImageFile(f, 400, 400, 0.85);
                            setActivateSellerForm(p => ({ ...p, shopLogoUrl: url }));
                          }
                        }}
                      />
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={activatingSeller}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] hover:from-[#0645A5] hover:to-[#053887] text-white font-black cursor-pointer"
                >
                  {activatingSeller ? 'Activating Seller...' : 'Become a Seller & Submit KYC'}
                </button>
              </div>
            </form>
          )}

          {!enabledRoles.includes('BUYER') && !buyerProfile && (
            <form
              id="activate-buyer"
              onSubmit={handleActivateBuyerSubmit}
              className="p-5 bg-gradient-to-br from-blue-50/60 to-sky-50/50 dark:from-blue-950/20 dark:to-slate-900 rounded-2xl border border-blue-300 dark:border-blue-800/60 space-y-4 text-xs"
            >
              <div>
                <h3 className="font-black text-sm text-blue-900 dark:text-sky-200">
                  Activate Buyer Profile (Link to Existing Seller Account)
                </h3>
                <p className="text-[11px] text-[#526075] dark:text-slate-400">
                  Add Buyer shopping &amp; saved addresses under your existing User ID without altering your Seller store, listings, or KYC.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Buyer Display Name *"
                  value={activateBuyerForm.displayName}
                  onChange={e => setActivateBuyerForm(f => ({ ...f, displayName: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="text"
                  placeholder="City"
                  value={activateBuyerForm.city}
                  onChange={e => setActivateBuyerForm(f => ({ ...f, city: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="text"
                  placeholder="PIN Code"
                  maxLength={6}
                  value={activateBuyerForm.pincode}
                  onChange={e => setActivateBuyerForm(f => ({ ...f, pincode: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="text"
                  placeholder="Default Delivery Address (Optional)"
                  value={activateBuyerForm.line1}
                  onChange={e => setActivateBuyerForm(f => ({ ...f, line1: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-400 text-blue-700 dark:text-sky-300 font-bold cursor-pointer">
                  {activateBuyerForm.profilePhotoUrl ? '✓ Buyer Photo Attached' : 'Upload Independent Buyer Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await compressImageFile(f, 400, 400, 0.85);
                        setActivateBuyerForm(p => ({ ...p, profilePhotoUrl: url }));
                      }
                    }}
                  />
                </label>

                <button
                  type="submit"
                  disabled={activatingBuyer}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-[#0755C9] text-white font-black cursor-pointer"
                >
                  {activatingBuyer ? 'Activating Buyer...' : 'Activate Buyer Profile'}
                </button>
              </div>
            </form>
          )}

          {!enabledRoles.includes('ENTERPRISE') && !ctxBusinessProfile && (
            <form
              id="activate-business"
              onSubmit={handleActivateBusinessSubmit}
              className="p-5 bg-gradient-to-br from-emerald-50/60 to-[#EEF5FF] dark:from-[#172033] dark:to-slate-900 rounded-2xl border border-emerald-500/35 space-y-4 text-xs"
            >
              <div>
                <h3 className="font-black text-sm text-emerald-900 dark:text-[#4C8DF6]">
                  Activate Business (B2B) Profile (Link to Existing Account)
                </h3>
                <p className="text-[11px] text-[#526075] dark:text-slate-400">
                  Keep your Buyer &amp; Seller profiles intact while unlocking corporate GSTIN billing, bulk orders, and B2B credit under the same User ID.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Company / Business Name *"
                  value={activateBusinessForm.companyName}
                  onChange={e => setActivateBusinessForm(f => ({ ...f, companyName: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="text"
                  placeholder="GSTIN (Optional)"
                  value={activateBusinessForm.gstin}
                  onChange={e => setActivateBusinessForm(f => ({ ...f, gstin: e.target.value.toUpperCase() }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono uppercase"
                />
                <input
                  type="text"
                  required
                  placeholder="Business Billing Address *"
                  value={activateBusinessForm.billingAddress}
                  onChange={e => setActivateBusinessForm(f => ({ ...f, billingAddress: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="email"
                  placeholder="Business Email"
                  value={activateBusinessForm.billingEmail}
                  onChange={e => setActivateBusinessForm(f => ({ ...f, billingEmail: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="text"
                  placeholder="Business Description"
                  value={activateBusinessForm.businessDescription}
                  onChange={e => setActivateBusinessForm(f => ({ ...f, businessDescription: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
                <input
                  type="password"
                  placeholder="Confirm Password (Optional)"
                  value={activateBusinessForm.password}
                  onChange={e => setActivateBusinessForm(f => ({ ...f, password: e.target.value }))}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer">
                  {activateBusinessForm.businessLogoUrl ? '✓ Independent B2B Logo Set' : 'Upload Independent Business Logo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async e => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await compressImageFile(f, 400, 400, 0.85);
                        setActivateBusinessForm(p => ({ ...p, businessLogoUrl: url }));
                      }
                    }}
                  />
                </label>

                <button
                  type="submit"
                  disabled={activatingBusiness}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0755C9] to-[#0645A5] text-white font-black cursor-pointer"
                >
                  {activatingBusiness ? 'Activating B2B...' : 'Activate Business (B2B) Profile'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Real Backend Account Hub: Escrow Orders, Saved Addresses, Payment Methods, Notifications, Memberships & Support */}
      <AccountHubPanel />

      {/* Invoice Modal Preview if requested */}
      {selectedInvoiceBooking && (
        <InvoiceModal
          booking={selectedInvoiceBooking}
          onClose={() => setSelectedInvoiceBooking(null)}
        />
      )}

    </div>
  );
}

export default function UserDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="text-xs font-bold text-slate-400 animate-pulse">
            Loading PORTEX Dashboard...
          </div>
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
