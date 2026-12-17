'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  User as UserIcon,
  ShoppingBag,
  Store,
  MapPin,
  Image as ImageIcon,
  Upload,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Plus,
  Edit3,
  Star,
  Heart,
  Package,
  Eye,
  Save,
  X,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

type SectionId = 'personal' | 'buyer' | 'seller' | 'addresses' | 'images';
type ImageKind = 'USER_PROFILE' | 'SELLER_PROFILE' | 'SHOP_LOGO';

interface CommonProfileData {
  userId: string;
  fullName: string;
  profilePicture: string;
  email: string;
  mobile: string;
  gender: string;
  dateOfBirth: string;
  city: string;
  state: string;
  pincode: string;
  address: string;
  isVerified: boolean;
  role: string;
  createdAt: string;
  updatedAt: string;
}

interface BuyerProfileData {
  buyerId: string;
  userId: string;
  displayName: string;
  defaultAddressId: string | null;
  defaultDeliveryAddress: string;
  preferredCity: string;
  createdAt: string;
  updatedAt: string;
}

interface AddressData {
  addressId: string;
  userId: string;
  tag: string;
  recipientName: string;
  mobile: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
  createdAt: string;
}

interface SellerProfileData {
  sellerId: string;
  userId: string;
  sellerName: string;
  shopName: string;
  description: string;
  sellerImage: string;
  shopLogo: string;
  contactNumber: string;
  businessEmail: string;
  businessAddress: string;
  city: string;
  state: string;
  pincode: string;
  verificationStatus: string;
  badgeType: string;
  rating: number;
  trustScore: number;
  totalSalesCount: number;
  totalPublishedListings: number;
  createdAt: string;
  updatedAt: string;
}

interface ProfileBundle {
  commonProfile: CommonProfileData;
  buyerProfile: BuyerProfileData;
  addresses: AddressData[];
  sellerProfile: SellerProfileData | null;
  buyerActivity: {
    savedProducts: Array<{
      id: string;
      title: string;
      price: number;
      category: string;
      image: string;
      city: string;
      status: string;
    }>;
    purchaseHistory: Array<{
      id: string;
      orderNumber: string;
      listingId: string;
      listingTitle: string;
      listingImage: string;
      totalAmount: number;
      fulfillmentMode: string;
      paymentStatus: string;
      escrowStatus: string;
      createdAt: string;
    }>;
    reviewsSummary: {
      averageRating: number;
      totalReviews: number;
      status: string;
    };
  };
}

function formatDateLabel(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

interface ImageSlotCardProps {
  title: string;
  subtitle: string;
  imageKind: ImageKind;
  currentUrl: string;
  disabled?: boolean;
  disabledReason?: string;
  busyKind: ImageKind | null;
  onUpload: (kind: ImageKind, file: File) => void;
  onRequestRemove: (kind: ImageKind, label: string) => void;
}

function ImageSlotCard({
  title,
  subtitle,
  imageKind,
  currentUrl,
  disabled,
  disabledReason,
  busyKind,
  onUpload,
  onRequestRemove,
}: ImageSlotCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewErr, setPreviewErr] = useState(false);
  const isBusy = busyKind === imageKind;

  useEffect(() => {
    setPreviewErr(false);
  }, [currentUrl]);

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-[#141724] border border-indigo-100 dark:border-zinc-800 space-y-4 flex flex-col justify-between">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-slate-900 dark:text-white">{title}</h4>
            <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-0.5">{subtitle}</p>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-sky-300 border border-indigo-500/20 shrink-0">
            {currentUrl ? 'Uploaded' : 'Empty'}
          </span>
        </div>

        <div className="w-28 h-28 rounded-2xl overflow-hidden bg-white dark:bg-zinc-950 border border-indigo-200 dark:border-zinc-800 flex items-center justify-center mx-auto sm:mx-0">
          {currentUrl && !previewErr ? (
            <img
              src={currentUrl}
              alt={title}
              onError={() => setPreviewErr(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="text-center p-2 text-slate-400 dark:text-zinc-500">
              <ImageIcon className="w-7 h-7 mx-auto mb-1 opacity-70" />
              <span className="text-[10px] font-semibold block">No Image</span>
            </div>
          )}
        </div>
      </div>

      {disabled ? (
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
          {disabledReason}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) onUpload(imageKind, file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isBusy}
            onClick={() => inputRef.current?.click()}
            className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{currentUrl ? 'Replace Image' : 'Upload Image'}</span>
          </button>

          {currentUrl && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onRequestRemove(imageKind, title)}
              className="py-2 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProfileManagementView() {
  const { currentUser, setCurrentUser, showToast } = usePortex();

  const [activeSection, setActiveSection] = useState<SectionId>('personal');
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [bundle, setBundle] = useState<ProfileBundle | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // 1. Personal Information Form
  const [personalForm, setPersonalForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    gender: '',
    dateOfBirth: '',
    city: '',
    state: '',
    pincode: '',
    address: '',
  });
  const [savingPersonal, setSavingPersonal] = useState(false);

  // 2. Buyer Information Form
  const [buyerForm, setBuyerForm] = useState({
    displayName: '',
    preferredCity: '',
    defaultAddressId: '',
  });
  const [savingBuyer, setSavingBuyer] = useState(false);

  // 3. Seller Information Form
  const [sellerForm, setSellerForm] = useState({
    sellerName: '',
    shopName: '',
    description: '',
    contactNumber: '',
    businessEmail: '',
    businessAddress: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [savingSeller, setSavingSeller] = useState(false);
  const [activatingSeller, setActivatingSeller] = useState(false);
  const [publicSellerPreview, setPublicSellerPreview] = useState<any>(null);

  // 4. Delivery Address Form
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addressForm, setAddressForm] = useState({
    tag: 'Home',
    recipientName: '',
    mobile: '',
    addressLine: '',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    pincode: '226010',
    isDefault: false,
  });
  const [savingAddress, setSavingAddress] = useState(false);

  // 5. Image Management & Confirm Dialog
  const [busyImageKind, setBusyImageKind] = useState<ImageKind | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const hydrateFromBundle = useCallback((data: ProfileBundle) => {
    setBundle(data);
    setPersonalForm({
      fullName: data.commonProfile.fullName || '',
      email: data.commonProfile.email || '',
      mobile: data.commonProfile.mobile || '',
      gender: data.commonProfile.gender || '',
      dateOfBirth: data.commonProfile.dateOfBirth || '',
      city: data.commonProfile.city || 'Lucknow',
      state: data.commonProfile.state || 'Uttar Pradesh',
      pincode: data.commonProfile.pincode || '226010',
      address: data.commonProfile.address || '',
    });
    setBuyerForm({
      displayName: data.buyerProfile.displayName || data.commonProfile.fullName || '',
      preferredCity: data.buyerProfile.preferredCity || data.commonProfile.city || 'Lucknow',
      defaultAddressId: data.buyerProfile.defaultAddressId || '',
    });
    if (data.sellerProfile) {
      setSellerForm({
        sellerName: data.sellerProfile.sellerName || '',
        shopName: data.sellerProfile.shopName || '',
        description: data.sellerProfile.description || '',
        contactNumber: data.sellerProfile.contactNumber || data.commonProfile.mobile || '',
        businessEmail: data.sellerProfile.businessEmail || '',
        businessAddress: data.sellerProfile.businessAddress || '',
        city: data.sellerProfile.city || data.commonProfile.city || 'Lucknow',
        state: data.sellerProfile.state || data.commonProfile.state || 'Uttar Pradesh',
        pincode: data.sellerProfile.pincode || data.commonProfile.pincode || '226010',
      });
    } else {
      setSellerForm(prev => ({
        ...prev,
        sellerName: prev.sellerName || data.commonProfile.fullName,
        contactNumber: prev.contactNumber || data.commonProfile.mobile,
        city: prev.city || data.commonProfile.city || 'Lucknow',
        state: prev.state || data.commonProfile.state || 'Uttar Pradesh',
        pincode: prev.pincode || data.commonProfile.pincode || '226010',
      }));
    }
    setAddressForm(prev => ({
      ...prev,
      recipientName: prev.recipientName || data.commonProfile.fullName,
      mobile: prev.mobile || data.commonProfile.mobile,
      city: prev.city || data.commonProfile.city || 'Lucknow',
      state: prev.state || data.commonProfile.state || 'Uttar Pradesh',
    }));

    setCurrentUser({
      ...currentUser,
      id: data.commonProfile.userId,
      name: data.commonProfile.fullName,
      email: data.commonProfile.email,
      phone: data.commonProfile.mobile,
      city: data.commonProfile.city,
      avatar: data.commonProfile.profilePicture,
    });
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/profile', { cache: 'no-store' });
      if (res.status === 401) {
        setAuthenticated(false);
        setBundle(null);
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not load profile.');
        return;
      }
      setAuthenticated(true);
      hydrateFromBundle(data);
    } catch {
      setErrorMsg('Network error loading profile data.');
    } finally {
      setLoading(false);
    }
  }, [hydrateFromBundle]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const clearBanners = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    setSavingPersonal(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: 'common', ...personalForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not update personal information.');
        return;
      }
      hydrateFromBundle(data);
      setSuccessMsg('Personal information updated successfully.');
      showToast('Personal profile saved!');
    } catch {
      setErrorMsg('Network error updating personal information.');
    } finally {
      setSavingPersonal(false);
    }
  };

  const handleSaveBuyer = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    setSavingBuyer(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section: 'buyer', ...buyerForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not update buyer profile.');
        return;
      }
      hydrateFromBundle(data);
      setSuccessMsg('Buyer profile settings updated successfully.');
      showToast('Buyer profile saved!');
    } catch {
      setErrorMsg('Network error updating buyer profile.');
    } finally {
      setSavingBuyer(false);
    }
  };

  const handleActivateSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    setActivatingSeller(true);
    try {
      const res = await fetch('/api/profile/seller', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sellerForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not activate seller profile.');
        return;
      }
      hydrateFromBundle(data);
      setSuccessMsg('Seller profile activated on your existing account!');
      showToast('Seller functionality activated!');
    } catch {
      setErrorMsg('Network error activating seller profile.');
    } finally {
      setActivatingSeller(false);
    }
  };

  const handleSaveSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    setSavingSeller(true);
    try {
      const res = await fetch('/api/profile/seller', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sellerForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not update seller profile.');
        return;
      }
      hydrateFromBundle(data);
      setSuccessMsg('Seller profile updated successfully.');
      showToast('Seller profile saved!');
    } catch {
      setErrorMsg('Network error updating seller profile.');
    } finally {
      setSavingSeller(false);
    }
  };

  const handlePreviewPublicSeller = async () => {
    if (!bundle?.sellerProfile?.sellerId) return;
    clearBanners();
    try {
      const res = await fetch(
        `/api/profile/seller?sellerId=${encodeURIComponent(bundle.sellerProfile.sellerId)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (res.ok && data.success) {
        setPublicSellerPreview(data.publicSellerProfile);
      } else {
        setErrorMsg(data.error || 'Could not load public seller profile.');
      }
    } catch {
      setErrorMsg('Network error loading public seller profile.');
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    setSavingAddress(true);
    try {
      const method = editingAddressId ? 'PATCH' : 'POST';
      const payload = editingAddressId
        ? { addressId: editingAddressId, ...addressForm }
        : addressForm;
      const res = await fetch('/api/profile/addresses', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not save delivery address.');
        return;
      }
      hydrateFromBundle(data);
      setEditingAddressId(null);
      setAddressForm({
        tag: 'Home',
        recipientName: bundle?.commonProfile.fullName || '',
        mobile: bundle?.commonProfile.mobile || '',
        addressLine: '',
        city: bundle?.commonProfile.city || 'Lucknow',
        state: bundle?.commonProfile.state || 'Uttar Pradesh',
        pincode: '226010',
        isDefault: false,
      });
      setSuccessMsg(editingAddressId ? 'Delivery address updated.' : 'Delivery address added.');
      showToast('Delivery addresses updated!');
    } catch {
      setErrorMsg('Network error saving address.');
    } finally {
      setSavingAddress(false);
    }
  };

  const handleSetDefaultAddress = async (addressId: string) => {
    clearBanners();
    try {
      const res = await fetch('/api/profile/addresses', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setDefault', addressId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Could not set default address.');
        return;
      }
      hydrateFromBundle(data);
      setSuccessMsg('Default delivery address updated.');
    } catch {
      setErrorMsg('Network error updating default address.');
    }
  };

  const handleUploadImage = async (kind: ImageKind, file: File) => {
    clearBanners();
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      setErrorMsg('Invalid image file type. Only JPG, JPEG, PNG, and WEBP are allowed.');
      return;
    }

    setBusyImageKind(kind);
    try {
      const formData = new FormData();
      formData.append('imageKind', kind);
      formData.append('file', file);

      const res = await fetch('/api/profile/images', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Failed to upload image.');
        return;
      }
      await loadProfile();
      setSuccessMsg(`Image updated and stored in ${data.storagePath}.`);
      showToast('Profile image uploaded!');
    } catch {
      setErrorMsg('Network error uploading image.');
    } finally {
      setBusyImageKind(null);
    }
  };

  const handleRemoveImageConfirmed = async (kind: ImageKind) => {
    clearBanners();
    setBusyImageKind(kind);
    try {
      const res = await fetch(`/api/profile/images?imageKind=${encodeURIComponent(kind)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'Failed to remove image.');
        return;
      }
      await loadProfile();
      setSuccessMsg('Image removed without affecting your account or other profile photos.');
    } catch {
      setErrorMsg('Network error removing image.');
    } finally {
      setBusyImageKind(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center space-y-3">
        <Loader2 className="w-8 h-8 animate-spin mx-auto text-indigo-600" />
        <p className="text-xs font-semibold text-slate-500">Loading your unified Buyer &amp; Seller profile...</p>
      </div>
    );
  }

  if (!authenticated || !bundle) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="p-7 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 text-center space-y-4 shadow-xl">
          <ShieldCheck className="w-10 h-10 mx-auto text-indigo-600 dark:text-sky-400" />
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Sign in to Manage Your Profile</h1>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            Your unified account lets you manage personal details, buyer delivery addresses, seller store info, and profile images securely.
          </p>
          <Link
            href="/login?next=/profile"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
          >
            Go to Sign In
          </Link>
        </div>
      </div>
    );
  }

  const sections: Array<{ id: SectionId; label: string; Icon: React.ElementType }> = [
    { id: 'personal', label: '1. Personal Information', Icon: UserIcon },
    { id: 'buyer', label: '2. Buyer Information', Icon: ShoppingBag },
    { id: 'seller', label: '3. Seller Information', Icon: Store },
    { id: 'addresses', label: `4. Delivery Addresses (${bundle.addresses.length})`, Icon: MapPin },
    { id: 'images', label: '5. Profile Image Management', Icon: ImageIcon },
  ];

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Unified Account Summary Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-100 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
            {bundle.commonProfile.profilePicture ? (
              <img
                src={bundle.commonProfile.profilePicture}
                alt={bundle.commonProfile.fullName}
                className="w-full h-full object-cover"
              />
            ) : (
              <UserIcon className="w-7 h-7 text-slate-400" />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                {bundle.commonProfile.fullName}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/15 text-indigo-700 dark:text-sky-300 border border-indigo-500/30">
                Buyer Active
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                  bundle.sellerProfile
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-500/10 text-slate-600 dark:text-zinc-400 border-slate-500/20'
                }`}
              >
                {bundle.sellerProfile ? 'Seller Activated' : 'Seller Inactive'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Account ID: <span className="font-mono">{bundle.commonProfile.userId}</span> &bull; Joined{' '}
              {formatDateLabel(bundle.commonProfile.createdAt)} &bull; Last Updated{' '}
              {formatDateLabel(bundle.commonProfile.updatedAt)}
            </p>
          </div>
        </div>
      </div>

      {/* Section Navigation */}
      <div className="flex flex-wrap gap-2">
        {sections.map(sec => (
          <button
            key={sec.id}
            type="button"
            onClick={() => {
              clearBanners();
              setActiveSection(sec.id);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeSection === sec.id
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                : 'bg-white dark:bg-[#121522] text-slate-700 dark:text-zinc-300 border-indigo-100 dark:border-zinc-800 hover:border-indigo-400'
            }`}
          >
            <sec.Icon className="w-3.5 h-3.5" />
            <span>{sec.label}</span>
          </button>
        ))}
      </div>

      {/* Status Alerts */}
      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/40 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* SECTION 1: PERSONAL INFORMATION (Common User Profile) */}
      {activeSection === 'personal' && (
        <form
          onSubmit={handleSavePersonal}
          className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-5 shadow-sm"
        >
          <div className="border-b border-indigo-100 dark:border-zinc-800 pb-3">
            <h2 className="text-base font-black text-slate-900 dark:text-white">Personal Information</h2>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Common profile shared across your single Portex account.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={personalForm.fullName}
                onChange={e => setPersonalForm(p => ({ ...p, fullName: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Email Address *</label>
              <input
                type="email"
                required
                value={personalForm.email}
                onChange={e => setPersonalForm(p => ({ ...p, email: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Mobile Number *</label>
              <input
                type="text"
                required
                value={personalForm.mobile}
                onChange={e => setPersonalForm(p => ({ ...p, mobile: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Gender (Optional)</label>
              <select
                value={personalForm.gender}
                onChange={e => setPersonalForm(p => ({ ...p, gender: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              >
                <option value="">Not specified</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
                <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Date of Birth (Optional)</label>
              <input
                type="date"
                value={personalForm.dateOfBirth}
                onChange={e => setPersonalForm(p => ({ ...p, dateOfBirth: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">PIN Code</label>
              <input
                type="text"
                maxLength={6}
                value={personalForm.pincode}
                onChange={e => setPersonalForm(p => ({ ...p, pincode: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">City *</label>
              <input
                type="text"
                required
                value={personalForm.city}
                onChange={e => setPersonalForm(p => ({ ...p, city: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">State *</label>
              <input
                type="text"
                required
                value={personalForm.state}
                onChange={e => setPersonalForm(p => ({ ...p, state: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Residential Address</label>
              <input
                type="text"
                value={personalForm.address}
                onChange={e => setPersonalForm(p => ({ ...p, address: e.target.value }))}
                placeholder="House / Street / Locality"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingPersonal}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {savingPersonal ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Personal Information</span>
            </button>
          </div>
        </form>
      )}

      {/* SECTION 2: BUYER INFORMATION */}
      {activeSection === 'buyer' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveBuyer}
            className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-5 shadow-sm"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-100 dark:border-zinc-800 pb-3">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white">Buyer Profile</h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Buyer ID: <span className="font-mono">{bundle.buyerProfile.buyerId}</span> &bull; Active since{' '}
                  {formatDateLabel(bundle.buyerProfile.createdAt)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Buyer Display Name *</label>
                <input
                  type="text"
                  required
                  value={buyerForm.displayName}
                  onChange={e => setBuyerForm(b => ({ ...b, displayName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Preferred City *</label>
                <input
                  type="text"
                  required
                  value={buyerForm.preferredCity}
                  onChange={e => setBuyerForm(b => ({ ...b, preferredCity: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Default Delivery Address</label>
                <select
                  value={buyerForm.defaultAddressId}
                  onChange={e => setBuyerForm(b => ({ ...b, defaultAddressId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                >
                  <option value="">No default address selected</option>
                  {bundle.addresses.map(addr => (
                    <option key={addr.addressId} value={addr.addressId}>
                      [{addr.tag}] {addr.recipientName} — {addr.addressLine}, {addr.city} ({addr.pincode})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingBuyer}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {savingBuyer ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Buyer Preferences</span>
              </button>
            </div>
          </form>

          {/* Buyer Saved Products, Purchase History & Reviews Integration */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="p-5 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Heart className="w-4 h-4 text-rose-500" /> Saved Products ({bundle.buyerActivity.savedProducts.length})
                </h3>
              </div>
              {bundle.buyerActivity.savedProducts.length === 0 ? (
                <p className="text-xs text-slate-500">No saved favourite products yet.</p>
              ) : (
                <div className="space-y-2">
                  {bundle.buyerActivity.savedProducts.slice(0, 4).map(item => (
                    <Link
                      key={item.id}
                      href={`/listings/${item.id}`}
                      className="block p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-100 dark:border-zinc-800 text-xs hover:border-indigo-400"
                    >
                      <div className="font-bold text-slate-900 dark:text-white truncate">{item.title}</div>
                      <div className="text-[11px] text-indigo-600 dark:text-sky-400 font-bold">
                        ₹{item.price.toLocaleString('en-IN')} &bull; {item.city}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-indigo-500" /> Purchase History ({bundle.buyerActivity.purchaseHistory.length})
              </h3>
              {bundle.buyerActivity.purchaseHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No completed marketplace orders yet.</p>
              ) : (
                <div className="space-y-2">
                  {bundle.buyerActivity.purchaseHistory.slice(0, 4).map(ord => (
                    <div
                      key={ord.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-100 dark:border-zinc-800 text-xs"
                    >
                      <div className="font-bold text-slate-900 dark:text-white truncate">{ord.listingTitle}</div>
                      <div className="text-[11px] text-slate-500">
                        #{ord.orderNumber} &bull; ₹{ord.totalAmount.toLocaleString('en-IN')} &bull; {ord.escrowStatus}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                <Star className="w-4 h-4 text-amber-500" /> Reviews &amp; Feedback
              </h3>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-100 dark:border-zinc-800 text-xs space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">
                  Buyer Trust Rating: {bundle.buyerActivity.reviewsSummary.averageRating.toFixed(1)} / 5.0
                </div>
                <p className="text-[11px] text-slate-500">
                  {bundle.buyerActivity.reviewsSummary.totalReviews} verified reviews ({bundle.buyerActivity.reviewsSummary.status}).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: SELLER INFORMATION */}
      {activeSection === 'seller' && (
        <div className="space-y-5">
          {!bundle.sellerProfile ? (
            <form
              onSubmit={handleActivateSeller}
              className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-4 shadow-sm"
            >
              <div className="space-y-1">
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  Activate Seller Functionality
                </h2>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Activate your Seller Profile using your existing Portex account ({bundle.commonProfile.userId}). No duplicate account is created, and your buyer profile remains active.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Seller Display Name *</label>
                  <input
                    type="text"
                    required
                    value={sellerForm.sellerName}
                    onChange={e => setSellerForm(s => ({ ...s, sellerName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Shop / Business Name (Optional)</label>
                  <input
                    type="text"
                    value={sellerForm.shopName}
                    onChange={e => setSellerForm(s => ({ ...s, shopName: e.target.value }))}
                    placeholder="e.g. Patel Curated Store"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Seller Description</label>
                  <textarea
                    rows={3}
                    value={sellerForm.description}
                    onChange={e => setSellerForm(s => ({ ...s, description: e.target.value }))}
                    placeholder="Tell buyers what you sell and your dispatch reliability..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={activatingSeller}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white text-xs font-black flex items-center gap-2 cursor-pointer"
              >
                {activatingSeller ? <Loader2 className="w-4 h-4 animate-spin" /> : <Store className="w-4 h-4" />}
                <span>Activate Seller Profile</span>
              </button>
            </form>
          ) : (
            <form
              onSubmit={handleSaveSeller}
              className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-5 shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-indigo-100 dark:border-zinc-800 pb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-black text-slate-900 dark:text-white">Seller Information</h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/15 text-indigo-700 dark:text-sky-300 border border-indigo-500/30">
                      Verification: {bundle.sellerProfile.verificationStatus}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                    Seller ID: <span className="font-mono">{bundle.sellerProfile.sellerId}</span> &bull; Rating:{' '}
                    <strong>{bundle.sellerProfile.rating.toFixed(1)}</strong> &bull; Published Listings:{' '}
                    <strong>{bundle.sellerProfile.totalPublishedListings}</strong> &bull; Created{' '}
                    {formatDateLabel(bundle.sellerProfile.createdAt)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handlePreviewPublicSeller}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-xs font-bold text-indigo-700 dark:text-sky-300 flex items-center gap-1.5 cursor-pointer self-start"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview Public Seller Card</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Seller Display Name *</label>
                  <input
                    type="text"
                    required
                    value={sellerForm.sellerName}
                    onChange={e => setSellerForm(s => ({ ...s, sellerName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Shop / Business Name (Optional)</label>
                  <input
                    type="text"
                    value={sellerForm.shopName}
                    onChange={e => setSellerForm(s => ({ ...s, shopName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Seller Contact Number *</label>
                  <input
                    type="text"
                    required
                    value={sellerForm.contactNumber}
                    onChange={e => setSellerForm(s => ({ ...s, contactNumber: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Business Email (Optional)</label>
                  <input
                    type="email"
                    value={sellerForm.businessEmail}
                    onChange={e => setSellerForm(s => ({ ...s, businessEmail: e.target.value }))}
                    placeholder="store@business.in"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={sellerForm.city}
                    onChange={e => setSellerForm(s => ({ ...s, city: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">State *</label>
                  <input
                    type="text"
                    required
                    value={sellerForm.state}
                    onChange={e => setSellerForm(s => ({ ...s, state: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">PIN Code</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={sellerForm.pincode}
                    onChange={e => setSellerForm(s => ({ ...s, pincode: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Business Address (Optional)</label>
                  <input
                    type="text"
                    value={sellerForm.businessAddress}
                    onChange={e => setSellerForm(s => ({ ...s, businessAddress: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-zinc-300 mb-1">Seller Profile Description</label>
                  <textarea
                    rows={3}
                    value={sellerForm.description}
                    onChange={e => setSellerForm(s => ({ ...s, description: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSeller}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {savingSeller ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Save Seller Profile</span>
                </button>
              </div>
            </form>
          )}

          {publicSellerPreview && (
            <div className="p-5 rounded-3xl bg-slate-50 dark:bg-[#141724] border border-indigo-200 dark:border-zinc-700 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <strong className="text-indigo-700 dark:text-sky-300 uppercase tracking-wider text-[11px]">
                  Public Seller View (Private Personal Email &amp; Home Address Redacted)
                </strong>
                <button
                  type="button"
                  onClick={() => setPublicSellerPreview(null)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                {publicSellerPreview.sellerName} &bull; {publicSellerPreview.shopName}
              </div>
              <p className="text-slate-600 dark:text-zinc-400">
                {publicSellerPreview.description || 'Verified marketplace seller.'}
              </p>
              <div className="text-slate-500">
                Location: {publicSellerPreview.city}, {publicSellerPreview.state} &bull; Published Listings:{' '}
                {publicSellerPreview.totalPublishedListings} &bull; Status: {publicSellerPreview.verificationStatus}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: DELIVERY ADDRESSES */}
      {activeSection === 'addresses' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-4 shadow-sm">
            <h2 className="text-base font-black text-slate-900 dark:text-white">Saved Delivery Addresses</h2>

            {bundle.addresses.length === 0 ? (
              <p className="text-xs text-slate-500">No saved delivery addresses yet. Add your first delivery address.</p>
            ) : (
              <div className="space-y-3">
                {bundle.addresses.map(addr => (
                  <div
                    key={addr.addressId}
                    className={`p-4 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      addr.isDefault
                        ? 'bg-indigo-500/10 border-indigo-400/50'
                        : 'bg-slate-50 dark:bg-zinc-900 border-indigo-100 dark:border-zinc-800'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-slate-900 dark:text-white">{addr.recipientName}</span>
                        <span className="px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-[10px] font-bold">
                          {addr.tag}
                        </span>
                        {addr.isDefault && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                            Default
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600 dark:text-zinc-300">
                        {addr.addressLine}, {addr.city}, {addr.state} - {addr.pincode}
                      </p>
                      <p className="text-[11px] text-slate-500">Mobile: {addr.mobile}</p>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {!addr.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultAddress(addr.addressId)}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-sky-300 font-bold cursor-pointer"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAddressId(addr.addressId);
                          setAddressForm({
                            tag: addr.tag,
                            recipientName: addr.recipientName,
                            mobile: addr.mobile,
                            addressLine: addr.addressLine,
                            city: addr.city,
                            state: addr.state,
                            pincode: addr.pincode,
                            isDefault: addr.isDefault,
                          });
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            title: 'Delete Delivery Address',
                            message: `Remove "${addr.tag} — ${addr.addressLine}" from your saved delivery addresses?`,
                            onConfirm: async () => {
                              const res = await fetch(
                                `/api/profile/addresses?id=${encodeURIComponent(addr.addressId)}`,
                                { method: 'DELETE' }
                              );
                              const data = await res.json();
                              if (!res.ok || !data.success) {
                                setErrorMsg(data.error || 'Could not delete address.');
                                return;
                              }
                              hydrateFromBundle(data);
                              setSuccessMsg('Delivery address deleted.');
                            },
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSaveAddress}
            className="lg:col-span-2 p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-3.5 text-xs shadow-sm h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                {editingAddressId ? 'Edit Delivery Address' : 'Add Delivery Address'}
              </h3>
              {editingAddressId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingAddressId(null);
                    setAddressForm(p => ({ ...p, addressLine: '', isDefault: false }));
                  }}
                  className="text-xs text-slate-500 hover:underline cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="block font-bold mb-1">Label (Home / Office)</label>
              <input
                type="text"
                value={addressForm.tag}
                onChange={e => setAddressForm(a => ({ ...a, tag: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Recipient Name *</label>
              <input
                type="text"
                required
                value={addressForm.recipientName}
                onChange={e => setAddressForm(a => ({ ...a, recipientName: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Mobile Number *</label>
              <input
                type="text"
                required
                value={addressForm.mobile}
                onChange={e => setAddressForm(a => ({ ...a, mobile: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Address Line *</label>
              <input
                type="text"
                required
                value={addressForm.addressLine}
                onChange={e => setAddressForm(a => ({ ...a, addressLine: e.target.value }))}
                placeholder="House/Flat, Street, Landmark"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold mb-1">City *</label>
                <input
                  type="text"
                  required
                  value={addressForm.city}
                  onChange={e => setAddressForm(a => ({ ...a, city: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">State *</label>
                <input
                  type="text"
                  required
                  value={addressForm.state}
                  onChange={e => setAddressForm(a => ({ ...a, state: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
                />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">PIN Code *</label>
              <input
                type="text"
                required
                maxLength={6}
                value={addressForm.pincode}
                onChange={e => setAddressForm(a => ({ ...a, pincode: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-indigo-200 dark:border-zinc-700"
              />
            </div>
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={addressForm.isDefault}
                onChange={e => setAddressForm(a => ({ ...a, isDefault: e.target.checked }))}
              />
              <span>Set as default delivery address</span>
            </label>

            <button
              type="submit"
              disabled={savingAddress}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {savingAddress ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{editingAddressId ? 'Update Address' : 'Add Delivery Address'}</span>
            </button>
          </form>
        </div>
      )}

      {/* SECTION 5: PROFILE IMAGE MANAGEMENT */}
      {activeSection === 'images' && (
        <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121522] border border-indigo-100 dark:border-zinc-800 space-y-5 shadow-sm">
          <div className="border-b border-indigo-100 dark:border-zinc-800 pb-3">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              Independent Profile Image Management
            </h2>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Allowed formats: JPG, JPEG, PNG, WEBP (max 2 MB). User Profile Image, Seller Profile Image, Shop Logo, and Product Images are stored and managed separately—updating or removing one never alters the others or your account.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <ImageSlotCard
              title="User Profile Image"
              subtitle="Personal avatar stored in uploads/profiles/"
              imageKind="USER_PROFILE"
              currentUrl={bundle.commonProfile.profilePicture}
              busyKind={busyImageKind}
              onUpload={handleUploadImage}
              onRequestRemove={(kind, label) =>
                setConfirmAction({
                  title: `Remove ${label}`,
                  message: 'Remove your User Profile Image? Your account, Seller image, and Shop logo will remain intact.',
                  onConfirm: () => handleRemoveImageConfirmed(kind),
                })
              }
            />

            <ImageSlotCard
              title="Seller Profile Image"
              subtitle="Separate merchant photo in uploads/sellers/"
              imageKind="SELLER_PROFILE"
              currentUrl={bundle.sellerProfile?.sellerImage || ''}
              disabled={!bundle.sellerProfile}
              disabledReason="Activate Seller Functionality in Section 3 first to upload a separate Seller Profile Image."
              busyKind={busyImageKind}
              onUpload={handleUploadImage}
              onRequestRemove={(kind, label) =>
                setConfirmAction({
                  title: `Remove ${label}`,
                  message: 'Remove your Seller Profile Image? Your User Profile Image and Shop Logo will not be changed.',
                  onConfirm: () => handleRemoveImageConfirmed(kind),
                })
              }
            />

            <ImageSlotCard
              title="Shop Logo"
              subtitle="Optional business logo in uploads/shop_logos/"
              imageKind="SHOP_LOGO"
              currentUrl={bundle.sellerProfile?.shopLogo || ''}
              disabled={!bundle.sellerProfile}
              disabledReason="Activate Seller Functionality in Section 3 first to upload an optional Shop Logo."
              busyKind={busyImageKind}
              onUpload={handleUploadImage}
              onRequestRemove={(kind, label) =>
                setConfirmAction({
                  title: `Remove ${label}`,
                  message: 'Remove your Shop Logo? Your User and Seller profile images will remain intact.',
                  onConfirm: () => handleRemoveImageConfirmed(kind),
                })
              }
            />
          </div>
        </div>
      )}

      {/* Confirmation Modal for Destructive Actions */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md p-6 rounded-3xl bg-white dark:bg-[#121522] border border-rose-500/40 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900 dark:text-white">{confirmAction.title}</h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400">{confirmAction.message}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-xs font-bold text-slate-700 dark:text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  await fn();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
