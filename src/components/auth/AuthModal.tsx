'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Truck,
  ShoppingBag,
  Zap,
  CheckCircle2,
  ShieldCheck,
  Building2,
  MapPin,
  CreditCard,
  Phone,
  Mail,
  User as UserIcon,
  ArrowRight,
  Sparkles,
  Info,
  Check,
  ChevronRight,
  Package,
  Layers,
  Banknote,
  Briefcase,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { User, UserIntent, DeliveryVehicleType, UserRole } from '@/types';
import { DEMO_USERS } from '@/lib/data/mockData';
import { GoogleLogo } from '@/components/auth/GoogleAccountChooserModal';
import confetti from 'canvas-confetti';

interface AuthModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  defaultTab?: 'login' | 'register';
  defaultIntent?: UserIntent;
}

export default function AuthModal({
  isOpen,
  onClose,
  defaultTab,
  defaultIntent,
}: AuthModalProps) {
  const {
    isAuthModalOpen,
    closeAuthModal,
    authModalTab,
    setAuthModalTab,
    authInitialIntent,
    loginUser,
    registerUser,
    currentUser,
    openGoogleChooser,
    googleAccounts,
    showToast,
  } = usePortex();

  const showModal = isOpen !== undefined ? isOpen : isAuthModalOpen;
  const handleClose = onClose || closeAuthModal;

  const [activeTab, setActiveTab] = useState<'login' | 'register'>(
    defaultTab || authModalTab || 'login'
  );
  const [selectedIntent, setSelectedIntent] = useState<UserIntent>(
    defaultIntent || authInitialIntent || 'ALL_IN_ONE'
  );

  // Sync when prop or store changes
  useEffect(() => {
    if (authModalTab) setActiveTab(authModalTab);
  }, [authModalTab]);

  useEffect(() => {
    if (authInitialIntent) setSelectedIntent(authInitialIntent);
  }, [authInitialIntent]);

  // Login Form State
  const [loginPhoneOrEmail, setLoginPhoneOrEmail] = useState('krishna.verma@example.com');
  const [loginPassword, setLoginPassword] = useState('password123');
  const [loginMode, setLoginMode] = useState<'password' | 'otp'>('password');
  const [otpSent, setOtpSent] = useState(false);
  const [enteredOtp, setEnteredOtp] = useState('');
  const [sandboxOtpPreview, setSandboxOtpPreview] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Register Form State - Common
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [city, setCity] = useState('Lucknow');

  // Register Form State - Porter Parcel Details
  const [porterUserType, setPorterUserType] = useState<'INDIVIDUAL' | 'BUSINESS'>('INDIVIDUAL');
  const [businessName, setBusinessName] = useState('');
  const [gstin, setGstin] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupPincode, setPickupPincode] = useState('226010');
  const [pickupFloor, setPickupFloor] = useState('Ground Floor');
  const [hasLift, setHasLift] = useState(true);
  const [frequentCargoType, setFrequentCargoType] = useState('Carton Boxes & Electronics');
  const [preferredVehicle, setPreferredVehicle] = useState<DeliveryVehicleType>('TATA_ACE_MINI_TRUCK');
  const [needHelper, setNeedHelper] = useState(true);
  const [alternatePhone, setAlternatePhone] = useState('');

  // Register Form State - Marketplace Details
  const [sellerDisplayName, setSellerDisplayName] = useState('');
  const [sellerPickupAddress, setSellerPickupAddress] = useState('');
  const [sellerPickupPincode, setSellerPickupPincode] = useState('226010');
  const [payoutUpiId, setPayoutUpiId] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [buyerDeliveryAddress, setBuyerDeliveryAddress] = useState('');
  const [deliveryPincode, setDeliveryPincode] = useState('226010');
  const [preferredPayment, setPreferredPayment] = useState<'UPI' | 'COD' | 'CARD' | 'NETBANKING'>('UPI');
  const [kycVerified, setKycVerified] = useState(true);

  if (!showModal) return null;

  const mapServerUser = (su: any, fallbackRole?: UserRole): User => ({
    id: su.id,
    name: su.fullName || su.name || 'Portex Member',
    email: su.email,
    phone: su.phone || '+91 98000 00000',
    role: su.role || fallbackRole || 'BUYER',
    avatar:
      su.avatarUrl ||
      'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=250&q=80',
    city: su.city || 'Lucknow',
    isVerified: Boolean(su.isVerified),
    rating: 4.9,
    totalDeals: 10,
    userIntent: su.role === 'DRIVER' || su.role === 'ENTERPRISE' ? 'PORTER_PARCEL' : 'ALL_IN_ONE',
  });

  // Handle Quick Demo Login against real server API
  const handleQuickLogin = async (demoKey: 'PORTER_PARCEL' | 'MARKETPLACE_SELLER' | 'ALL_IN_ONE') => {
    const demoUser = DEMO_USERS[demoKey];
    if (!demoUser) return;
    setModalError(null);
    setLoginLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'password',
          identifier: demoUser.email,
          password: 'password123',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setModalError(data.error || 'Demo sign in failed.');
        return;
      }
      loginUser(mapServerUser(data.user), data.sessionToken);
      confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
      handleClose();
    } catch {
      setModalError('Network error during sign in.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSendOtp = async () => {
    setModalError(null);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', identifier: loginPhoneOrEmail.trim(), purpose: 'LOGIN' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setModalError(data.error || 'Failed to send OTP.');
        return;
      }
      setOtpSent(true);
      if (data.sandboxOtpPreview) {
        setSandboxOtpPreview(data.sandboxOtpPreview);
        showToast(`Sandbox OTP: ${data.sandboxOtpPreview}`);
      } else {
        showToast(`OTP dispatched to ${loginPhoneOrEmail}`);
      }
    } catch {
      setModalError('Failed to send OTP.');
    }
  };

  // Handle Real Login Submit (Password or OTP)
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setLoginLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          loginMode === 'otp'
            ? { method: 'otp', identifier: loginPhoneOrEmail.trim(), otp: enteredOtp.trim() }
            : { method: 'password', identifier: loginPhoneOrEmail.trim(), password: loginPassword }
        ),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setModalError(data.error || 'Sign in failed. Check your credentials.');
        return;
      }
      loginUser(mapServerUser(data.user), data.sessionToken);
      confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
      handleClose();
    } catch {
      setModalError('Network error signing in.');
    } finally {
      setLoginLoading(false);
    }
  };

  // Handle Real Account Creation + Auto-Login
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (regPassword.length < 6) {
      setModalError('Password must be at least 6 characters.');
      return;
    }

    let computedRole: UserRole = 'BUYER';
    if (selectedIntent === 'PORTER_PARCEL') {
      computedRole = porterUserType === 'BUSINESS' ? 'ENTERPRISE' : 'BUYER';
    } else if (selectedIntent === 'MARKETPLACE') {
      computedRole = 'SELLER';
    } else {
      computedRole = porterUserType === 'BUSINESS' ? 'ENTERPRISE' : 'BUYER';
    }

    setLoginLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: computedRole,
          activateBuyerToo: computedRole === 'SELLER' ? true : undefined,
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim().toLowerCase(),
          password: regPassword,
          city: city || 'Lucknow',
          businessName: businessName || undefined,
          gstin: gstin || undefined,
          storeName: sellerDisplayName || undefined,
          upiId: payoutUpiId || undefined,
          panNumber: undefined,
          bankAccountNo: bankAccount || undefined,
          bankIfsc: bankIfsc || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setModalError(data.error || 'Could not create account.');
        return;
      }
      const mapped = mapServerUser(data.user, computedRole);
      registerUser({
        ...mapped,
        userIntent: selectedIntent,
        porterProfile: {
          userType: porterUserType,
          businessName: businessName || undefined,
          gstin: gstin || undefined,
          defaultPickupAddress: pickupAddress || `${city}, Uttar Pradesh`,
          pickupPincode,
          pickupFloor,
          hasLift,
          frequentCargoType,
          preferredVehicle,
          needHelper,
          alternatePhone: alternatePhone || undefined,
        },
        marketplaceProfile: {
          canSell: selectedIntent !== 'PORTER_PARCEL',
          canBuy: true,
          sellerType: porterUserType === 'BUSINESS' ? 'VERIFIED_STORE' : 'INDIVIDUAL',
          shopOrDisplayName: sellerDisplayName || `${fullName}'s Store`,
          payoutUpiId: payoutUpiId || `${fullName.toLowerCase().replace(/\s+/g, '')}@upi`,
          bankAccountNumber: bankAccount || undefined,
          bankIfsc: bankIfsc || undefined,
          sellerPickupAddress: sellerPickupAddress || pickupAddress || `${city}, UP`,
          sellerPickupPincode: sellerPickupPincode || pickupPincode,
          buyerDeliveryAddress: buyerDeliveryAddress || pickupAddress || `${city}, UP`,
          deliveryPincode,
          preferredPayment,
          kycVerified,
        },
      }, data.sessionToken);
      confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
      handleClose();
    } catch {
      setModalError('Network error creating account.');
    } finally {
      setLoginLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200/90 dark:border-slate-800 my-8 overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Top Header Banner */}
        <div className="relative bg-gradient-to-r from-[#0B1424] via-[#101D32] to-[#17263B] text-white p-5 sm:p-6">
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-xl bg-white text-blue-700 font-black flex items-center justify-center text-base shadow-md">
              P
            </div>
            <span className="font-extrabold tracking-wider text-sm text-blue-200 uppercase">
              PORTEX ACCESS PORTAL
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black">
            {activeTab === 'login' ? 'Sign In to Your Account' : 'Create Your PORTEX Account'}
          </h2>
          <p className="text-xs text-blue-100/90 mt-1 max-w-lg">
            Book on-demand mini trucks &amp; couriers like <strong>Porter</strong>, and buy or sell goods with instant UPI payouts like <strong>OLX</strong>.
          </p>

          {/* Tab Switcher */}
          <div className="mt-4 flex p-1 bg-blue-950/50 rounded-2xl max-w-xs border border-white/10">
            <button
              onClick={() => setActiveTab('login')}
              className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'login'
                  ? 'bg-white text-blue-900 shadow-md'
                  : 'text-blue-100 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => setActiveTab('register')}
              className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'register'
                  ? 'bg-white text-blue-900 shadow-md'
                  : 'text-blue-100 hover:text-white'
              }`}
            >
              Register / New User
            </button>
          </div>
        </div>

        {/* Modal Body Container */}
        <div className="p-5 sm:p-6 max-h-[75vh] overflow-y-auto space-y-6">

          {/* TAB 1: LOGIN FLOW */}
          {activeTab === 'login' && (
            <div className="space-y-4">
              {/* Google Sign In Button */}
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  openGoogleChooser();
                }}
                className="w-full py-3 px-4 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-800 dark:text-white font-bold text-xs rounded-2xl border-2 border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 shadow-sm flex items-center justify-between transition-all hover:scale-[1.01] cursor-pointer group"
              >
                <div className="flex items-center gap-3">
                  <GoogleLogo className="w-5 h-5" />
                  <div className="text-left">
                    <span className="block font-black text-xs">Continue with Google</span>
                    <span className="block text-[10px] text-slate-400 font-normal">
                      1-click free login &bull; {googleAccounts.length} saved accounts
                    </span>
                  </div>
                </div>
                <div className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center group-hover:translate-x-0.5 transition-transform">
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </button>

              <div className="relative flex items-center justify-center py-1">
                <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
                <span className="bg-white dark:bg-slate-900 px-3 text-[10px] font-black uppercase tracking-wider text-slate-400 absolute">
                  or with credentials / otp
                </span>
              </div>

              {modalError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-400 font-semibold">
                  {modalError}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setLoginMode('password'); setModalError(null); }}
                  className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                    loginMode === 'password'
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  Password Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginMode('otp'); setModalError(null); }}
                  className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                    loginMode === 'otp'
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  Mobile OTP Sign In
                </button>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Mobile Number or Email
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={loginPhoneOrEmail}
                    onChange={e => setLoginPhoneOrEmail(e.target.value)}
                    placeholder="krishna.verma@example.com or +91 98765 43210"
                    className="w-full pl-9 pr-24 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                  />
                  {loginMode === 'otp' && (
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      className="absolute right-1.5 top-1.5 px-3 py-1 bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] text-[11px] font-bold rounded-lg shadow-sm cursor-pointer"
                    >
                      {otpSent ? 'Resend OTP' : 'Send OTP'}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  One unified OLX-style login for Marketplace Buyers &amp; Sellers, Porter parcel shippers, and fleet drivers.
                </p>
              </div>

              {loginMode === 'password' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={e => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                  />
                </div>
              )}

              {loginMode === 'otp' && otpSent && (
                <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-500/30 animate-in fade-in duration-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      OTP Sent to {loginPhoneOrEmail}
                    </span>
                    {sandboxOtpPreview && (
                      <button
                        type="button"
                        onClick={() => setEnteredOtp(sandboxOtpPreview)}
                        className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 underline cursor-pointer"
                      >
                        Auto-fill: {sandboxOtpPreview}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={4}
                    required
                    value={enteredOtp}
                    onChange={e => setEnteredOtp(e.target.value)}
                    placeholder="Enter 4-digit code"
                    className="w-full px-3 py-2 text-center text-sm font-mono tracking-widest font-bold rounded-xl bg-white dark:bg-slate-900 border border-emerald-400 dark:border-emerald-600 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-extrabold text-xs rounded-xl shadow-lg shadow-[#FF9800]/25 flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                {loginLoading ? (
                  <span>Authenticating...</span>
                ) : (
                  <>
                    <span>Sign In to PORTEX</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="text-center pt-2">
                <span className="text-xs text-slate-500">Don&apos;t have an account yet? </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('register')}
                  className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Create an account with CargoMove / TradeSquare details &rarr;
                </button>
              </div>
            </form>
          </div>
        )}

          {/* TAB 2: REGISTRATION / ONBOARDING FLOW */}
          {activeTab === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-6">

              {/* Step A: Choose Your Primary Role / Intent */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                  Select What You Want To Do On PORTEX:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* Option 1: Porter Parcel */}
                  <div
                    onClick={() => setSelectedIntent('PORTER_PARCEL')}
                    className={`p-3 rounded-2xl border-2 cursor-pointer transition-all ${
                      selectedIntent === 'PORTER_PARCEL'
                        ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/20 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="w-7 h-7 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                        <Truck className="w-4 h-4" />
                      </div>
                      {selectedIntent === 'PORTER_PARCEL' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      )}
                    </div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      CargoMove Parceling
                    </h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      Send parcels, courier, house shifting &amp; mini trucks.
                    </p>
                  </div>

                  {/* Option 2: Marketplace Buy & Sell */}
                  <div
                    onClick={() => setSelectedIntent('MARKETPLACE')}
                    className={`p-3 rounded-2xl border-2 cursor-pointer transition-all ${
                      selectedIntent === 'MARKETPLACE'
                        ? 'border-[#FF9800] bg-blue-50/50 dark:bg-blue-950/20 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="w-7 h-7 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center">
                        <ShoppingBag className="w-4 h-4" />
                      </div>
                      {selectedIntent === 'MARKETPLACE' && (
                        <CheckCircle2 className="w-4 h-4 text-blue-600" />
                      )}
                    </div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Buy &amp; Sell Items
                    </h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      Sell pre-owned goods with UPI payout &amp; buy items.
                    </p>
                  </div>

                  {/* Option 3: All-in-One */}
                  <div
                    onClick={() => setSelectedIntent('ALL_IN_ONE')}
                    className={`p-3 rounded-2xl border-2 cursor-pointer transition-all ${
                      selectedIntent === 'ALL_IN_ONE'
                        ? 'border-[#FF9800]/40 bg-[#EEF2F7] dark:bg-[#17263B]/20 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="w-7 h-7 rounded-xl bg-[#FF9800]/10 text-[#F57C00] flex items-center justify-center">
                        <Zap className="w-4 h-4" />
                      </div>
                      {selectedIntent === 'ALL_IN_ONE' && (
                        <CheckCircle2 className="w-4 h-4 text-[#F57C00]" />
                      )}
                    </div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      All-in-One (Both)
                    </h4>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      Full access to CargoMove delivery fleet &amp; TradeSquare.
                    </p>
                  </div>
                </div>
              </div>

              {/* Section 1: Basic Identity & Contact Details */}
              <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-700/60 pb-2">
                  <UserIcon className="w-4 h-4 text-blue-600" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Step 1: Basic Account &amp; Contact Info
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ramesh Chandra"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#FF9800]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Mobile Number (+91) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="+91 98765 43210"
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#FF9800]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="ramesh@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#FF9800]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Account Password * (Min 6 chars)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Minimum 6 characters"
                      value={regPassword}
                      onChange={e => setRegPassword(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#FF9800]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      City / Operational Hub *
                    </label>
                    <select
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#FF9800]"
                    >
                      <option value="Lucknow">Lucknow (Central Hub)</option>
                      <option value="Delhi NCR">Delhi NCR (Noida / Gurugram)</option>
                      <option value="Kanpur">Kanpur</option>
                      <option value="Varanasi">Varanasi</option>
                      <option value="Bengaluru">Bengaluru</option>
                      <option value="Mumbai">Mumbai</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: PORTER SPECIFIC DETAILS (Shown if Porter or All-In-One selected) */}
              {(selectedIntent === 'PORTER_PARCEL' || selectedIntent === 'ALL_IN_ONE') && (
                <div className="space-y-3 p-4 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-500/30">
                  <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-emerald-600" />
                      <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
                        Step 2: Porter Logistics &amp; Parcel Dispatch Details
                      </span>
                    </div>
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold px-2 py-0.5 rounded-full">
                      Necessary for Shippers
                    </span>
                  </div>

                  {/* Shipper Category: Individual vs Business */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPorterUserType('INDIVIDUAL')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border text-center transition-all ${
                        porterUserType === 'INDIVIDUAL'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Personal / House Parcel
                    </button>
                    <button
                      type="button"
                      onClick={() => setPorterUserType('BUSINESS')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border text-center transition-all ${
                        porterUserType === 'BUSINESS'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Business / GST Enterprise
                    </button>
                  </div>

                  {/* Business fields if business selected */}
                  {porterUserType === 'BUSINESS' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 animate-in fade-in">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Company / Shop Name *
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Sharma Traders &amp; Supplies"
                          value={businessName}
                          onChange={e => setBusinessName(e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                          <span>GSTIN Number</span>
                          <span className="text-[10px] text-emerald-600 font-semibold">18% ITC Claim</span>
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 09AAECS1429B1Z2"
                          value={gstin}
                          onChange={e => setGstin(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-mono uppercase rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* Default Pickup Address */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Default Pickup Address (Where Porter Drivers Collect From) *
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-emerald-600 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        placeholder="Building/Shop No, Street, Landmark, Sector"
                        value={pickupAddress}
                        onChange={e => setPickupAddress(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Pincode *
                      </label>
                      <input
                        type="text"
                        value={pickupPincode}
                        onChange={e => setPickupPincode(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Floor Details
                      </label>
                      <input
                        type="text"
                        value={pickupFloor}
                        onChange={e => setPickupFloor(e.target.value)}
                        placeholder="Ground / 2nd Floor"
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="flex flex-col justify-end">
                      <label className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasLift}
                          onChange={e => setHasLift(e.target.checked)}
                          className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          Lift / Elevator Available
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* Frequent Cargo & Vehicle Preference */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Frequent Goods / Parcel Type
                      </label>
                      <select
                        value={frequentCargoType}
                        onChange={e => setFrequentCargoType(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      >
                        <option value="Carton Boxes & Electronics">Carton Boxes &amp; Electronics</option>
                        <option value="Furniture & House Shifting">Furniture &amp; House Shifting</option>
                        <option value="Commercial B2B Goods">Commercial B2B Inventory / Cargo</option>
                        <option value="Documents & Express Pouches">Documents &amp; Instant Small Parcels</option>
                        <option value="Hardware & Construction Supplies">Hardware &amp; Equipment</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Preferred Transport Vehicle
                      </label>
                      <select
                        value={preferredVehicle}
                        onChange={e => setPreferredVehicle(e.target.value as DeliveryVehicleType)}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      >
                        <option value="TWO_WHEELER">2-Wheeler (Fast Bike Parcel)</option>
                        <option value="THREE_WHEELER_AUTO">3-Wheeler Auto (Up to 500kg)</option>
                        <option value="TATA_ACE_MINI_TRUCK">Tata Ace Mini Truck (Chota Hathi - 750kg)</option>
                        <option value="PICKUP_8FT">8ft Pickup Truck (1200kg)</option>
                        <option value="TEMPO_CLOSED">Tempo Closed Container</option>
                      </select>
                    </div>
                  </div>

                  {/* Helpers & Alternate Phone */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={needHelper}
                        onChange={e => setNeedHelper(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                      />
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        Default to Driver + Helper for Loading/Unloading
                      </span>
                    </label>

                    <input
                      type="text"
                      placeholder="Alternate phone (optional)"
                      value={alternatePhone}
                      onChange={e => setAlternatePhone(e.target.value)}
                      className="w-full sm:w-48 px-3 py-1.5 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              {/* Section 3: MARKETPLACE BUY & SELL DETAILS (Shown if Marketplace or All-in-One selected) */}
              {(selectedIntent === 'MARKETPLACE' || selectedIntent === 'ALL_IN_ONE') && (
                <div className="space-y-3 p-4 bg-blue-50/50 dark:bg-blue-950/20 rounded-2xl border border-blue-500/30">
                  <div className="flex items-center justify-between border-b border-blue-500/20 pb-2">
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-blue-600" />
                      <span className="text-xs font-bold text-blue-900 dark:text-blue-300">
                        Step 3: Marketplace Seller Payout &amp; Buyer Delivery Setup
                      </span>
                    </div>
                    <span className="text-[10px] bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold px-2 py-0.5 rounded-full">
                      Zero Brokerage
                    </span>
                  </div>

                  {/* Seller Payout Details (Crucial for receiving money!) */}
                  <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-blue-200 dark:border-blue-900 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-blue-900 dark:text-blue-300 flex items-center gap-1.5">
                        <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                        Seller Payout Details (Where Money Is Credited When You Sell)
                      </span>
                      <span className="text-[10px] text-emerald-600 font-bold">Instant Transfer</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Payout UPI ID (Instant Payout) *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. mobile@paytm or name@okaxis"
                          value={payoutUpiId}
                          onChange={e => setPayoutUpiId(e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:border-[#FF9800]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Seller / Store Display Name
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Verma Verified Tech &amp; Home"
                          value={sellerDisplayName}
                          onChange={e => setSellerDisplayName(e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Seller Item Pickup Address & Buyer Delivery Address */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Seller Pickup Address (For Buyers/Porter)
                      </label>
                      <input
                        type="text"
                        placeholder="Where your sold items will be collected"
                        value={sellerPickupAddress}
                        onChange={e => setSellerPickupAddress(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Buyer Default Delivery Address
                      </label>
                      <input
                        type="text"
                        placeholder="Where items you buy should be delivered"
                        value={buyerDeliveryAddress}
                        onChange={e => setBuyerDeliveryAddress(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Buyer Payment Preference & Verification Badge */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Buyer Payment Preference
                      </label>
                      <select
                        value={preferredPayment}
                        onChange={e => setPreferredPayment(e.target.value as any)}
                        className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      >
                        <option value="UPI">UPI (Google Pay, PhonePe, Paytm)</option>
                        <option value="COD">Cash on Delivery (Doorstep inspection)</option>
                        <option value="CARD">Credit / Debit Card</option>
                        <option value="NETBANKING">Net Banking</option>
                      </select>
                    </div>

                    <div className="flex flex-col justify-end">
                      <label className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={kycVerified}
                          onChange={e => setKycVerified(e.target.checked)}
                          className="rounded text-blue-600 focus:ring-[#FF9800] w-4 h-4"
                        />
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                          Apply for Verified Seller &amp; Shipper Badge
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {modalError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-400 font-semibold">
                  {modalError}
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3.5 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-xs uppercase tracking-wider rounded-2xl shadow-xl shadow-[#FF9800]/25 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01] disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                <span>{loginLoading ? 'Creating Account & Signing In...' : 'Complete Registration & Sign In'}</span>
              </button>

              <div className="text-center pt-1">
                <span className="text-xs text-slate-500">Already registered? </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('login')}
                  className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Sign in to existing account &rarr;
                </button>
              </div>
            </form>
          )}

        </div>

        {/* Modal Footer Note */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            100% Verified Senders &amp; Sellers &bull; End-to-End Escrow Protection
          </span>
          <span className="hidden sm:inline font-mono text-[10px]">PORTEX v2.4</span>
        </div>

      </div>
    </div>
  );
}
