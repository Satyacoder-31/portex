'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Truck,
  ShoppingBag,
  Zap,
  CheckCircle2,
  ShieldCheck,
  Building2,
  MapPin,
  ArrowRight,
  Sparkles,
  Phone,
  Mail,
  User as UserIcon,
  Lock,
  Eye,
  EyeOff,
  Check,
  Banknote,
  Clock,
  ArrowLeft,
  AlertCircle,
  X,
  Copy,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import { User, UserIntent, DeliveryVehicleType, UserRole } from '@/types';
import { GoogleLogo } from '@/components/auth/GoogleAccountChooserModal';
import { compressImageFile } from '@/lib/utils/imageUpload';
import confetti from 'canvas-confetti';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'register' ? 'register' : 'login';
  const initialRole = searchParams.get('role') as UserRole | null;

  const { loginUser, registerUser, registeredUsers, currentUser, isLoggedIn, showToast } = usePortex();

  const [activeTab, setActiveTab] = useState<'login' | 'register'>(initialTab);
  const [loginMethod, setLoginMethod] = useState<'password' | 'otp'>('password');

  // Sign In State
  const [loginIdentifier, setLoginIdentifier] = useState('priya.patel@patelhome.in');
  const [loginPassword, setLoginPassword] = useState('password123');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loginPhone, setLoginPhone] = useState('+91 98765 43210');
  const [otpSent, setOtpSent] = useState(false);
  const [enteredOtp, setEnteredOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Forgot Password & 2FA State
  const [forgotModalOpen, setForgotModalOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [sandboxResetHint, setSandboxResetHint] = useState<string | null>(null);
  const [sandboxOtpHint, setSandboxOtpHint] = useState<string | null>(null);
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [sandbox2faHint, setSandbox2faHint] = useState<string | null>(null);

  // Register Form State
  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole || 'BUYER');
  const [includeBuyerToo, setIncludeBuyerToo] = useState(false);
  const [includeSellerSetup, setIncludeSellerSetup] = useState(initialRole === 'SELLER');
  const [includeBusinessSetup, setIncludeBusinessSetup] = useState(false);
  const [accountConflictEmail, setAccountConflictEmail] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [regPhone, setRegPhone] = useState('+91 ');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [city, setCity] = useState('Lucknow');
  const [businessName, setBusinessName] = useState('');
  const [gstin, setGstin] = useState('');
  const [businessDescription, setBusinessDescription] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [businessLogoUrl, setBusinessLogoUrl] = useState('');
  const [bulkPurchasingEnabled, setBulkPurchasingEnabled] = useState(true);
  const [bulkSellingEnabled, setBulkSellingEnabled] = useState(true);
  const [sellerStoreName, setSellerStoreName] = useState('');
  const [sellerType, setSellerType] = useState<'INDIVIDUAL' | 'BUSINESS'>('INDIVIDUAL');
  const [sellerDescription, setSellerDescription] = useState('');
  const [sellerAddress, setSellerAddress] = useState('');
  const [sellerUpi, setSellerUpi] = useState('');
  const [sellerPan, setSellerPan] = useState('');
  const [sellerBankAcc, setSellerBankAcc] = useState('');
  const [sellerBankIfsc, setSellerBankIfsc] = useState('');
  const [buyerPhotoUrl, setBuyerPhotoUrl] = useState('');
  const [sellerPhotoUrl, setSellerPhotoUrl] = useState('');
  const [shopLogoUrl, setShopLogoUrl] = useState('');
  const [driverVehicle, setDriverVehicle] = useState<DeliveryVehicleType>('TATA_ACE_MINI_TRUCK');
  const [driverVehicleModel, setDriverVehicleModel] = useState('');
  const [driverAadhaar, setDriverAadhaar] = useState('');
  const [driverPan, setDriverPan] = useState('');
  const [driverLicense, setDriverLicense] = useState('');
  const [driverRc, setDriverRc] = useState('');
  const [driverInsurance, setDriverInsurance] = useState('');
  const [driverFitness, setDriverFitness] = useState('');
  const [driverPuc, setDriverPuc] = useState('');
  const [driverBankAcc, setDriverBankAcc] = useState('');
  const [driverBankIfsc, setDriverBankIfsc] = useState('');
  const [driverEmergency, setDriverEmergency] = useState('');
  const [driverArea, setDriverArea] = useState('Hazratganj, Gomti Nagar & Aliganj');
  const [agreedTerms, setAgreedTerms] = useState(true);

  const nextRedirect = searchParams.get('next');

  // Sync tab if URL changes
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'register') setActiveTab('register');
    else if (tabParam === 'login') setActiveTab('login');
    setErrorMessage(null);
  }, [searchParams]);

  const getRoleDestination = (role?: UserRole) => {
    if (nextRedirect && nextRedirect.startsWith('/')) return nextRedirect;
    switch (role) {
      case 'ADMIN':
        return '/admin';
      case 'DRIVER':
        return '/driver';
      case 'SELLER':
        return '/dashboard';
      case 'ENTERPRISE':
        return '/business';
      case 'BUYER':
      default:
        return '/marketplace';
    }
  };

  const syncServerUserToClient = (serverData: any, fallbackRole?: UserRole): User => {
    const serverUser = serverData?.user || serverData;
    return {
      id: serverUser.id,
      name: serverUser.fullName || serverUser.name || 'Portex User',
      email: serverUser.email,
      phone: serverUser.phone,
      role: serverUser.role || fallbackRole || 'BUYER',
      enabledRoles:
        serverData?.enabledRoles ||
        serverUser.enabledRoles ||
        [serverUser.role || fallbackRole || 'BUYER'],
      avatar:
        serverUser.avatarUrl ||
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
      city: serverUser.city || 'Lucknow',
      isVerified: Boolean(serverUser.isVerified),
      rating: 4.9,
      totalDeals: 10,
      userIntent: serverUser.role === 'DRIVER' || serverUser.role === 'ENTERPRISE' ? 'PORTER_PARCEL' : 'ALL_IN_ONE',
      buyerProfile: serverData?.buyerProfile ?? null,
      sellerProfile: serverData?.sellerProfile ?? null,
      businessProfile: serverData?.businessProfile ?? null,
    };
  };

  // Real Backend One-Tap Demo Login (authenticates with signed HTTP-only cookie)
  const handleQuickDemoLogin = async (email: string, password: string, demo2fa?: string) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'password',
          identifier: email,
          password,
          ...(demo2fa ? { twoFactorCode: demo2fa } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || 'Demo login failed.');
        return;
      }
      const mapped = syncServerUserToClient(data);
      loginUser(mapped, data.sessionToken);
      confetti({ particleCount: 65, spread: 70, origin: { y: 0.6 } });
      window.location.assign(getRoleDestination(mapped.role));
    } catch {
      setErrorMessage('Network error during login.');
    } finally {
      setLoading(false);
    }
  };

  // Auto-fill credentials in form for manual testing
  const handleAutoFill = (email: string, pass: string, demo2fa?: string) => {
    setLoginIdentifier(email);
    setLoginPassword(pass);
    if (demo2fa) setTwoFactorCode(demo2fa);
    setLoginMethod('password');
    showToast(`Loaded ${email} credentials!`);
  };

  // Google 1-Click Login via /api/auth/google
  const handleGoogleLogin = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const targetEmail =
        activeTab === 'register' && regEmail.trim().includes('@')
          ? regEmail.trim().toLowerCase()
          : 'krishna.verma@example.com';
      const targetName =
        activeTab === 'register' && fullName.trim().length >= 2
          ? fullName.trim()
          : 'Krishna Verma';
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          name: targetName,
          role: activeTab === 'register' ? selectedRole : 'BUYER',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || 'Google authentication failed.');
        return;
      }
      const mapped = syncServerUserToClient(data);
      loginUser(mapped, data.sessionToken);
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
      window.location.assign(getRoleDestination(mapped.role));
    } catch {
      setErrorMessage('Google authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  // Real Password + 2FA Sign In Handler
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'password',
          identifier: loginIdentifier.trim(),
          password: loginPassword,
          ...(twoFactorCode ? { twoFactorCode: twoFactorCode.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (data.requiresTwoFactor) {
        setTwoFactorRequired(true);
        if (data.sandbox2faHint) setSandbox2faHint(data.sandbox2faHint);
        showToast('Enter your 6-digit Admin 2FA verification code.');
        return;
      }
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || 'Invalid credentials.');
        return;
      }
      const mapped = syncServerUserToClient(data);
      loginUser(mapped, data.sessionToken);
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
      window.location.assign(getRoleDestination(mapped.role));
    } catch {
      setErrorMessage('Failed to reach authentication server.');
    } finally {
      setLoading(false);
    }
  };

  // Real Server OTP Request + Verification
  const handleSendLoginOtp = async () => {
    setErrorMessage(null);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', identifier: loginPhone.trim(), purpose: 'LOGIN' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || 'Failed to send OTP.');
        return;
      }
      setOtpSent(true);
      if (data.sandboxOtpPreview) {
        setSandboxOtpHint(data.sandboxOtpPreview);
        showToast(`Sandbox OTP: ${data.sandboxOtpPreview}`);
      } else {
        showToast(`OTP sent to ${loginPhone}`);
      }
    } catch {
      setErrorMessage('Failed to dispatch OTP.');
    }
  };

  // Phone OTP Sign In Handler
  const handleOtpLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'otp',
          identifier: loginPhone.trim(),
          otp: enteredOtp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || 'OTP verification failed.');
        return;
      }
      const mapped = syncServerUserToClient(data);
      loginUser(mapped, data.sessionToken);
      confetti({ particleCount: 65, spread: 75, origin: { y: 0.6 } });
      window.location.assign(getRoleDestination(mapped.role));
    } catch {
      setErrorMessage('OTP sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  // Full Registration + Driver/Seller KYC Handler
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!agreedTerms) {
      setErrorMessage('Please agree to the Terms of Service to continue.');
      return;
    }
    if (fullName.trim().length < 2) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (regPhone.replace(/\D/g, '').length < 10) {
      setErrorMessage('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!regEmail.trim().includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (regPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    const effectiveRole: UserRole = selectedRole;
    const isSellerActive = effectiveRole === 'SELLER' || (effectiveRole !== 'DRIVER' && includeSellerSetup);
    const isBuyerActive = effectiveRole === 'BUYER' || (effectiveRole !== 'DRIVER' && includeBuyerToo);
    const isBusinessActive = effectiveRole === 'ENTERPRISE' || (effectiveRole !== 'DRIVER' && includeBusinessSetup);

    setAccountConflictEmail(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: effectiveRole,
          activateBuyerToo: isBuyerActive && effectiveRole !== 'BUYER' ? true : undefined,
          activateSellerToo: isSellerActive && effectiveRole !== 'SELLER' ? true : undefined,
          activateBusinessToo: isBusinessActive && effectiveRole !== 'ENTERPRISE' ? true : undefined,
          fullName: fullName.trim(),
          phone: regPhone.trim(),
          email: regEmail.trim().toLowerCase(),
          password: regPassword,
          city,
          companyName: isBusinessActive ? businessName || undefined : undefined,
          businessName: businessName || undefined,
          gstin: gstin || undefined,
          businessDescription: isBusinessActive ? businessDescription || undefined : undefined,
          billingAddress: isBusinessActive ? billingAddress || undefined : undefined,
          businessLogoUrl: isBusinessActive && businessLogoUrl ? businessLogoUrl : undefined,
          bulkPurchasingEnabled: isBusinessActive ? bulkPurchasingEnabled : undefined,
          bulkSellingEnabled: isBusinessActive ? bulkSellingEnabled : undefined,
          storeName: isSellerActive ? sellerStoreName || undefined : undefined,
          sellerType: isSellerActive ? sellerType : undefined,
          storeDescription: isSellerActive ? sellerDescription || undefined : undefined,
          address: isSellerActive ? sellerAddress || undefined : billingAddress || undefined,
          buyerPhotoUrl: isBuyerActive && buyerPhotoUrl ? buyerPhotoUrl : undefined,
          sellerPhotoUrl: isSellerActive && sellerPhotoUrl ? sellerPhotoUrl : undefined,
          shopLogoUrl: isSellerActive && shopLogoUrl ? shopLogoUrl : undefined,
          upiId: isSellerActive ? sellerUpi || undefined : undefined,
          panNumber: selectedRole === 'DRIVER' ? driverPan : sellerPan,
          bankAccountNo: selectedRole === 'DRIVER' ? driverBankAcc : sellerBankAcc,
          bankIfsc: selectedRole === 'DRIVER' ? driverBankIfsc : sellerBankIfsc,
          vehicleType: driverVehicle,
          vehicleModel: driverVehicleModel || undefined,
          aadhaarNumber: driverAadhaar,
          drivingLicense: driverLicense,
          rcNumber: driverRc,
          insuranceNumber: driverInsurance,
          fitnessCertNo: driverFitness,
          pollutionCertNo: driverPuc,
          emergencyContact: driverEmergency,
          preferredArea: driverArea,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (res.status === 409 && data.accountExists) {
          setAccountConflictEmail(regEmail.trim().toLowerCase());
        }
        setErrorMessage(data.error || 'Registration failed.');
        return;
      }
      const mapped = syncServerUserToClient(data, effectiveRole);
      registerUser(mapped, data.sessionToken);
      confetti({ particleCount: 95, spread: 85, origin: { y: 0.6 } });
      if (data.pendingApproval) {
        showToast('Account registered! KYC submitted for Admin verification.');
      }
      window.location.assign(getRoleDestination(mapped.role));
    } catch {
      setErrorMessage('Registration request failed.');
    } finally {
      setLoading(false);
    }
  };

  // Forgot password request & confirm
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail) return;
    try {
      if (!forgotSent) {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'request', email: forgotEmail }),
        });
        const data = await res.json();
        setForgotSent(true);
        if (data.sandboxResetCode) setSandboxResetHint(data.sandboxResetCode);
        showToast(data.message || `Password reset code generated for ${forgotEmail}`);
      } else {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'reset',
            email: forgotEmail,
            code: resetCodeInput,
            newPassword: resetNewPass,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showToast(data.error || 'Reset failed.');
          return;
        }
        showToast('Password reset successful! Sign in with your new password.');
        setForgotModalOpen(false);
        setForgotSent(false);
        setResetCodeInput('');
        setResetNewPass('');
      }
    } catch {
      showToast('Password reset error.');
    }
  };

  // Password strength checker helper
  const getPasswordStrength = (pass: string) => {
    if (!pass) return { score: 0, label: '', color: 'bg-slate-200' };
    if (pass.length < 6) return { score: 1, label: 'Weak', color: 'bg-rose-500' };
    if (pass.length < 10) return { score: 2, label: 'Good', color: 'bg-amber-500' };
    return { score: 3, label: 'Strong', color: 'bg-emerald-500' };
  };
  const passwordStrength = getPasswordStrength(regPassword);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F5F7FA] via-[#F5F7FA] to-[#EEF2F7] dark:from-[#0B1424] dark:via-[#101D32] dark:to-[#0B1424] py-8 sm:py-12 px-4 sm:px-6 lg:px-8 flex flex-col justify-center items-center text-slate-900 dark:text-zinc-100 transition-colors">
      {/* Top Back Link */}
      <div className="w-full max-w-6xl mb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:text-[#F57C00] dark:hover:text-sky-300 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Marketplace &amp; Logistics</span>
        </Link>
      </div>

      <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">

        {/* Left Side: Brand Value & Trust Card */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#0B1424] via-[#101D32] to-[#17263B] rounded-3xl p-6 sm:p-8 text-white flex flex-col justify-between shadow-xl border border-[#17263B]/30 relative overflow-hidden">
          {/* Subtle Ambient Background Gradients */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-teal-400/15 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-[#FF9800]/20 rounded-full blur-2xl pointer-events-none" />

          <div className="relative space-y-6">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#FF9800] to-[#F57C00] text-[#0B1424] flex items-center justify-center font-black text-xl shadow-lg">
                P
              </div>
              <span className="text-2xl font-black tracking-tight text-white">
                PORT<span className="bg-gradient-to-r from-sky-300 to-teal-300 bg-clip-text text-transparent">EX</span>
              </span>
            </Link>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-sky-200 font-bold text-[11px] border border-white/15">
                <Sparkles className="w-3.5 h-3.5 text-teal-300" />
                Hyperlocal Logistics + P2P Marketplace
              </span>
              <h1 className="text-2xl sm:text-3xl font-black leading-tight tracking-tight">
                One Account for Everything You Buy, Sell &amp; Dispatch.
              </h1>
              <p className="text-xs text-slate-300 leading-relaxed pt-1">
                India&apos;s unified commerce portal. Connect seamlessly to PORTEX Cargo mini trucks, express 2-wheelers, or buy and sell verified pre-owned items on TradeSquare with 100% escrow protection.
              </p>
            </div>

            {/* Platform Highlights */}
            <div className="space-y-3 pt-2">
              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10">
                <div className="w-8 h-8 rounded-xl bg-teal-400/20 text-teal-300 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">15-Minute Fleet Dispatch</h4>
                  <p className="text-[11px] text-slate-300">Tata Ace, 2-Wheelers &amp; Pickup trucks ready across India.</p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10">
                <div className="w-8 h-8 rounded-xl bg-sky-400/20 text-sky-300 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Escrow Payment Security</h4>
                  <p className="text-[11px] text-slate-300">Buyer funds held safely in escrow and released upon delivery.</p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10">
                <div className="w-8 h-8 rounded-xl bg-[#FF9800]/20 text-[#FFB52E] flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Banknote className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Instant UPI Payouts for Sellers</h4>
                  <p className="text-[11px] text-slate-300">Zero commission fee on peer-to-peer pre-owned sales.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="relative pt-6 mt-6 border-t border-white/10 flex items-center justify-between text-[11px] text-sky-200">
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
              Verified Enterprise
            </span>
            <span className="font-mono text-[10px] text-[#FFB52E]">GST: 09ABRFM9138P1Z3</span>
          </div>
        </div>

        {/* Right Side: Clean Authentication Box */}
        <div className="lg:col-span-7 bg-gradient-to-br from-white via-white to-[#EEF2F7] dark:from-[#101D32] dark:via-[#17263B] dark:to-[#0B1424] rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-200 dark:border-[#17263B] flex flex-col justify-center">

          {/* Top Tab Toggle: Sign In vs Create Account */}
          <div className="flex p-1 bg-slate-100 dark:bg-zinc-900/90 border border-slate-200/70 dark:border-zinc-800 rounded-2xl mb-6">
            <button
              type="button"
              onClick={() => setActiveTab('login')}
              className={`flex-1 py-2 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeTab === 'login'
                  ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className={`flex-1 py-2 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeTab === 'register'
                  ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              Create Account
            </button>
          </div>

          {/* ========================================================
              TAB 1: SIGN IN FORM
             ======================================================== */}
          {activeTab === 'login' && (
            <div className="space-y-5 animate-in fade-in duration-200">
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  Welcome back
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  One unified PORTEX login for Buyers, Sellers &amp; Business (B2B) accounts, plus Fleet &amp; Operations
                </p>
              </div>

              {/* Error Message Alert */}
              {errorMessage && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-2xl flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-300 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                  <div className="flex-1 font-medium">{errorMessage}</div>
                  <button
                    type="button"
                    onClick={() => setErrorMessage(null)}
                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Dedicated Role Credentials & One-Tap Direct Login Grid */}
              <div className="p-4 sm:p-5 bg-gradient-to-br from-slate-900 via-[#121629] to-[#17263B] rounded-3xl border border-[#FF9800]/30 shadow-xl shadow-[#FF9800]/10 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#17263B]">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-gradient-to-br from-[#FFB52E]/20 to-teal-500/20 text-sky-300 border border-[#FF9800]/30">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <div>
                      <h3 className="text-xs sm:text-sm font-black text-white tracking-tight flex items-center gap-2">
                        <span>Role Credentials &amp; One-Tap Instant Login</span>
                        <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black text-[9px] uppercase tracking-wider">
                          Ready
                        </span>
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Click <strong>One-Tap Login</strong> to sign in instantly, or <strong>Auto-Fill</strong> to test the credential form below.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Unified Account + Fleet & Admin Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {[
                    {
                      role: 'SELLER' as UserRole,
                      title: 'Unified Account (Buyer · Seller · B2B)',
                      badge: '🛍️ Buyer · Seller · B2B',
                      badgeStyle: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                      email: 'priya.patel@patelhome.in',
                      password: 'password123',
                      dest: '/dashboard',
                      desc: 'One account to buy, sell ads, manage GSTIN & book bulk cargo',
                      secondaryLabel: 'Buyer (Krishna)',
                      secondaryEmail: 'krishna.verma@example.com',
                      tertiaryLabel: 'B2B (Amit Sharma)',
                      tertiaryEmail: 'amit.sharma@sharmalogistics.in',
                      userMatch: registeredUsers.find(u => u.email.toLowerCase() === 'priya.patel@patelhome.in') || registeredUsers[1],
                    },
                    {
                      role: 'DRIVER' as UserRole,
                      title: 'Driver Pilot (Mohd. Imran)',
                      badge: 'Cargo Fleet Driver',
                      badgeStyle: 'bg-sky-500/15 text-teal-300 border-teal-500/30',
                      email: 'imran.driver@portexlogistics.in',
                      password: 'password123',
                      dest: '/driver',
                      desc: 'Accept vehicle-matched rides (Tata Ace/Bike), verify OTPs & earn',
                      userMatch: registeredUsers.find(u => u.email.toLowerCase() === 'imran.driver@portexlogistics.in') || registeredUsers[3],
                    },
                    {
                      role: 'ADMIN' as UserRole,
                      title: 'Platform Admin (2FA: 918273)',
                      badge: '🛡️ Operations Admin',
                      badgeStyle: 'bg-[#FF9800]/15 text-[#FFB52E] border-[#FF9800]/30',
                      email: 'admin@portexlogistics.in',
                      password: 'admin123',
                      demo2fa: '918273',
                      dest: '/admin',
                      desc: 'Approve driver KYC & products, pricing engine, CSV & refunds',
                      userMatch: registeredUsers.find(u => u.email.toLowerCase() === 'admin@portexlogistics.in') || registeredUsers[4],
                    },
                  ].map(item => {
                    const targetUser = item.userMatch || {
                      id: `usr_${item.role.toLowerCase()}`,
                      name: item.title,
                      email: item.email,
                      phone: '+91 98765 00000',
                      password: item.password,
                      role: item.role,
                      city: 'Lucknow',
                      isVerified: true,
                      rating: 5.0,
                      totalDeals: 10,
                      userIntent: 'ALL_IN_ONE',
                      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
                    };

                    return (
                      <div
                        key={item.role}
                        className="p-3 rounded-2xl bg-slate-900/80 border border-[#17263B] hover:border-teal-400/50 transition-all flex flex-col justify-between space-y-2.5 relative group"
                      >
                        <div>
                          {/* Header Ribbon */}
                          <div className="flex items-center justify-between gap-1 mb-1.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${item.badgeStyle}`}>
                              {item.badge}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400">
                              {item.dest}
                            </span>
                          </div>

                          <h4 className="text-xs font-bold text-white tracking-tight">
                            {targetUser.name}
                          </h4>
                          <p className="text-[10px] text-zinc-400 line-clamp-1 mt-0.5">
                            {item.desc}
                          </p>

                          {/* Credentials display block */}
                          <div className="mt-2 p-2 rounded-xl bg-black/50 border border-[#17263B] font-mono text-[10px] space-y-1">
                            <div className="flex items-center justify-between text-zinc-300">
                              <span className="text-zinc-500 font-sans font-bold">Email:</span>
                              <span className="truncate ml-1 text-sky-300/95 select-all">{item.email}</span>
                            </div>
                            <div className="flex items-center justify-between text-zinc-300">
                              <span className="text-zinc-500 font-sans font-bold">Pass:</span>
                              <span className="text-teal-300 select-all">{item.password}</span>
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="space-y-1.5 pt-1">
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleAutoFill(item.email, item.password, (item as any).demo2fa)}
                              className="py-1.5 px-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-zinc-300 hover:text-white text-[10px] font-bold border border-slate-700/80 flex items-center justify-center gap-1 transition-colors cursor-pointer"
                              title="Auto-fill email and password in the login form"
                            >
                              <Copy className="w-3 h-3 text-zinc-400" />
                              <span>Auto-Fill</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleQuickDemoLogin(item.email, item.password, (item as any).demo2fa)}
                              className="py-1.5 px-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] text-[10px] font-black flex items-center justify-center gap-1 transition-transform hover:scale-[1.02] shadow-sm cursor-pointer"
                              title={`One-tap direct login as ${item.title}`}
                            >
                              <Zap className="w-3 h-3 fill-white" />
                              <span>1-Tap Login</span>
                            </button>
                          </div>
                          {(item as any).secondaryEmail && (
                            <div className="grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                onClick={() => handleQuickDemoLogin((item as any).secondaryEmail, item.password)}
                                className="py-1 px-1.5 rounded-lg bg-blue-950/60 hover:bg-blue-900/60 text-blue-300 text-[10px] font-semibold border border-blue-500/30 flex items-center justify-center transition-colors cursor-pointer truncate"
                              >
                                <span className="truncate">{(item as any).secondaryLabel}</span>
                              </button>
                              {(item as any).tertiaryEmail && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickDemoLogin((item as any).tertiaryEmail, item.password)}
                                  className="py-1 px-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 text-[10px] font-semibold border border-emerald-500/30 flex items-center justify-center transition-colors cursor-pointer truncate"
                                >
                                  <span className="truncate">{(item as any).tertiaryLabel}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Your Created / Persisted Accounts Section */}
                {(() => {
                  const seededEmails = new Set([
                    'krishna.verma@example.com',
                    'priya.patel@patelhome.in',
                    'imran.driver@portexlogistics.in',
                    'admin@portexlogistics.in',
                    'amit.sharma@sharmalogistics.in',
                  ]);
                  const customAccounts = registeredUsers.filter(
                    u => u.email && !seededEmails.has(u.email.toLowerCase())
                  );
                  if (isLoggedIn && currentUser?.email && !seededEmails.has(currentUser.email.toLowerCase())) {
                    if (!customAccounts.some(a => a.email.toLowerCase() === currentUser.email.toLowerCase())) {
                      customAccounts.unshift(currentUser);
                    }
                  }
                  if (customAccounts.length === 0) return null;
                  return (
                    <div className="mt-3 pt-3 border-t border-[#17263B] space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-extrabold text-teal-300 uppercase tracking-wider">
                          Your Created Accounts ({customAccounts.length})
                        </h4>
                        <span className="text-[10px] text-slate-400">Synced with server session</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {customAccounts.map(acc => {
                          const isCurrent = isLoggedIn && currentUser?.email?.toLowerCase() === acc.email?.toLowerCase();
                          return (
                            <div
                              key={acc.id || acc.email}
                              className="p-3 rounded-2xl bg-slate-900/90 border border-teal-500/40 flex flex-col justify-between gap-2"
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1 mb-1">
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-500/15 text-teal-300 border border-teal-500/30">
                                    {acc.role === 'BUYER' || acc.role === 'SELLER' ? 'BUYER & SELLER' : acc.role}
                                  </span>
                                  <span className="text-[10px] font-bold text-amber-300">
                                    {acc.isVerified ? 'Verified' : 'KYC Pending Review'}
                                  </span>
                                </div>
                                <p className="text-xs font-bold text-white truncate">{acc.name}</p>
                                <p className="text-[10px] font-mono text-sky-300 truncate">{acc.email}</p>
                                {acc.phone && <p className="text-[10px] text-slate-400">{acc.phone}</p>}
                              </div>
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLoginIdentifier(acc.email);
                                    setLoginMethod('password');
                                    showToast(`Filled ${acc.email} — enter your password to sign in.`);
                                  }}
                                  className="flex-1 py-1.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold border border-slate-700 cursor-pointer"
                                >
                                  Fill Email
                                </button>
                                {isCurrent && (
                                  <button
                                    type="button"
                                    onClick={() => window.location.assign(getRoleDestination(acc.role))}
                                    className="flex-1 py-1.5 px-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] text-[10px] font-black cursor-pointer"
                                  >
                                    Open Portal
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Official Google 1-Click Login Button */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loading}
                className="w-full py-3 px-4 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-xl border border-slate-300 dark:border-slate-700 shadow-sm flex items-center justify-center gap-3 transition-all hover:scale-[1.01] cursor-pointer"
              >
                <GoogleLogo className="w-5 h-5 flex-shrink-0" />
                <span>Continue with Google</span>
              </button>

              <div className="relative flex items-center justify-center">
                <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
                <span className="bg-white dark:bg-slate-900 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 absolute">
                  or sign in with credentials
                </span>
              </div>

              {/* Login Method Segment: Password vs Mobile OTP */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod('password');
                    setErrorMessage(null);
                  }}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${loginMethod === 'password'
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-300 dark:border-blue-800'
                      : 'text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                    }`}
                >
                  Password Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethod('otp');
                    setErrorMessage(null);
                  }}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${loginMethod === 'otp'
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-300 dark:border-blue-800'
                      : 'text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                    }`}
                >
                  Mobile OTP Login
                </button>
              </div>

              {/* Method A: Password Login Form */}
              {loginMethod === 'password' && (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Email or Mobile Number
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        type="text"
                        required
                        value={loginIdentifier}
                        onChange={e => {
                          setLoginIdentifier(e.target.value);
                          setErrorMessage(null);
                        }}
                        placeholder="krishna.verma@example.com or +91 98765 43210"
                        className="w-full pl-10 pr-3 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => setForgotModalOpen(true)}
                        className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={loginPassword}
                        onChange={e => {
                          setLoginPassword(e.target.value);
                          setErrorMessage(null);
                        }}
                        placeholder="Enter your account password (e.g. password123)"
                        className="w-full pl-10 pr-10 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        aria-label="Toggle password visibility"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {(twoFactorRequired || loginIdentifier.toLowerCase().includes('admin')) && (
                    <div className="p-3 rounded-xl bg-[#17263B]/30 border border-[#FF9800]/40 space-y-1.5">
                      <label className="block text-[11px] font-bold text-[#FFB52E]">
                        Admin Two-Factor Authentication (2FA Code)
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={twoFactorCode}
                        onChange={e => setTwoFactorCode(e.target.value)}
                        placeholder={sandbox2faHint || 'Enter 6-digit 2FA code (Demo: 918273)'}
                        className="w-full px-3 py-2 text-xs font-mono tracking-widest rounded-lg bg-slate-900 border border-[#FF9800]/40 text-white focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={e => setRememberMe(e.target.checked)}
                        className="rounded text-blue-600 focus:ring-[#FF9800] w-4 h-4"
                      />
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        Remember me for 30 days
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-extrabold text-xs rounded-xl shadow-lg shadow-[#FF9800]/20 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01]"
                  >
                    {loading ? (
                      <span>Verifying credentials...</span>
                    ) : (
                      <>
                        <span>Sign In to PORTEX</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Method B: Phone OTP Login Form */}
              {loginMethod === 'otp' && (
                <form onSubmit={handleOtpLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Mobile Number
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        type="text"
                        required
                        value={loginPhone}
                        onChange={e => setLoginPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full pl-10 pr-24 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                      />
                      <button
                        type="button"
                        onClick={handleSendLoginOtp}
                        className="absolute right-1.5 top-1.5 px-3 py-1.5 bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] text-[10px] font-bold rounded-lg shadow-sm cursor-pointer"
                      >
                        {otpSent ? 'Resend' : 'Send OTP'}
                      </button>
                    </div>
                  </div>

                  {otpSent && (
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-500/30 space-y-2 animate-in fade-in">
                      <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          OTP issued for {loginPhone}
                        </span>
                        {sandboxOtpHint && (
                          <button
                            type="button"
                            onClick={() => setEnteredOtp(sandboxOtpHint)}
                            className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 underline cursor-pointer"
                          >
                            Fill Sandbox OTP: {sandboxOtpHint}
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
                        className="w-full px-3 py-2 text-center text-sm font-mono tracking-widest font-black rounded-lg bg-white dark:bg-slate-900 border border-emerald-400 text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    onClick={() => {
                      if (!otpSent) {
                        setErrorMessage('Click "Send OTP" first to receive your 4-digit login code.');
                      }
                    }}
                    className="w-full py-3 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-extrabold text-xs rounded-xl shadow-lg shadow-[#FF9800]/20 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01]"
                  >
                    {loading ? (
                      <span>Verifying OTP code...</span>
                    ) : (
                      <>
                        <span>Verify & Sign In</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              )}

              <div className="text-center pt-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Don&apos;t have an account yet?{' '}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('register')}
                  className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Create account &rarr;
                </button>
              </div>
            </div>
          )}

          {/* ========================================================
              TAB 2: REGISTER / SIGN UP FORM
             ======================================================== */}
          {activeTab === 'register' && (
            <div className="space-y-5 animate-in fade-in duration-200">
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  Create your PORTEX account
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select your primary account type and enter your details
                </p>
              </div>

              {/* Error Message Alert */}
              {errorMessage && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-2xl flex flex-col gap-2 text-xs text-rose-700 dark:text-rose-300 animate-in fade-in">
                  <div className="flex items-center gap-2.5">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                    <div className="flex-1 font-medium">{errorMessage}</div>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMessage(null);
                        setAccountConflictEmail(null);
                      }}
                      className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {accountConflictEmail && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('login');
                        setLoginIdentifier(accountConflictEmail);
                        setErrorMessage(null);
                        setAccountConflictEmail(null);
                        showToast('Sign in to link Buyer, Seller, or B2B under this account.');
                      }}
                      className="self-start px-3 py-1.5 rounded-lg bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-extrabold text-[11px] cursor-pointer"
                    >
                      Sign In &amp; Link Profile Instead &rarr;
                    </button>
                  )}
                </div>
              )}

              {/* Unified Registration Selector: Buyer, Seller, Business (B2B), Driver */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Choose Registration Profile
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole('BUYER');
                      setIncludeBuyerToo(false);
                    }}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${selectedRole === 'BUYER'
                        ? 'border-[#FF9800] bg-[#FF9800]/10 dark:bg-[#17263B] shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <ShoppingBag className="w-4 h-4 text-[#FF9800]" />
                      {selectedRole === 'BUYER' && <CheckCircle2 className="w-3.5 h-3.5 text-[#FF9800]" />}
                    </div>
                    <div className="font-extrabold text-xs text-slate-900 dark:text-white">Register as Buyer</div>
                    <div className="text-[10px] text-slate-500">Shop deals &amp; addresses</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole('SELLER');
                      setIncludeSellerSetup(false);
                    }}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${selectedRole === 'SELLER'
                        ? 'border-[#FF9800] bg-[#FF9800]/10 dark:bg-[#17263B] shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <Banknote className="w-4 h-4 text-[#F57C00]" />
                      {selectedRole === 'SELLER' && <CheckCircle2 className="w-3.5 h-3.5 text-[#FF9800]" />}
                    </div>
                    <div className="font-extrabold text-xs text-slate-900 dark:text-white">Register as Seller</div>
                    <div className="text-[10px] text-slate-500">Store ads, payouts &amp; KYC</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole('ENTERPRISE');
                      setIncludeBusinessSetup(false);
                    }}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${selectedRole === 'ENTERPRISE'
                        ? 'border-[#FF9800] bg-[#FF9800]/10 dark:bg-[#17263B] shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <Building2 className="w-4 h-4 text-[#2878D0]" />
                      {selectedRole === 'ENTERPRISE' && <CheckCircle2 className="w-3.5 h-3.5 text-[#FF9800]" />}
                    </div>
                    <div className="font-extrabold text-xs text-slate-900 dark:text-white">Business (B2B)</div>
                    <div className="text-[10px] text-slate-500">GSTIN, bulk trade &amp; credit</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedRole('DRIVER')}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${selectedRole === 'DRIVER'
                        ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/40 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <Zap className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      {selectedRole === 'DRIVER' && <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />}
                    </div>
                    <div className="font-extrabold text-xs text-slate-900 dark:text-white">Driver Partner</div>
                    <div className="text-[10px] text-slate-500">Fleet rides &amp; KYC</div>
                  </button>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                  One PORTEX account supports Buyer, Seller, and Business (B2B) profiles under the same User ID with independent photos, logos, and settings.
                </p>
              </div>

              {/* 1-Click Google Sign Up */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="w-full py-2.5 px-4 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-xl border border-slate-300 dark:border-slate-700 shadow-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer"
              >
                <GoogleLogo className="w-4 h-4 flex-shrink-0" />
                <span>Fast Sign Up with Google</span>
              </button>

              <div className="relative flex items-center justify-center">
                <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
                <span className="bg-white dark:bg-slate-900 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 absolute">
                  or fill account info
                </span>
              </div>

              {/* Registration Form */}
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Full Name *
                    </label>
                    <div className="relative">
                      <UserIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={e => setFullName(e.target.value)}
                        placeholder="e.g. Ramesh Chandra"
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Mobile Number (+91) *
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={regPhone}
                        onChange={e => setRegPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Email Address *
                    </label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={e => setRegEmail(e.target.value)}
                        placeholder="ramesh@example.com"
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      City / Operational Hub *
                    </label>
                    <select
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                    >
                      <option value="Lucknow">Lucknow (Central Hub)</option>
                      <option value="Kanpur">Kanpur</option>
                      <option value="Delhi NCR">Delhi NCR</option>
                      <option value="Varanasi">Varanasi</option>
                      <option value="Bengaluru">Bengaluru</option>
                    </select>
                  </div>
                </div>

                {/* Password & Strength Meter */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Password *
                  </label>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      value={regPassword}
                      onChange={e => setRegPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-9 pr-9 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF9800]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword(!showRegPassword)}
                      className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label="Toggle password visibility"
                    >
                      {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {regPassword && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${passwordStrength.color} transition-all`}
                          style={{ width: `${(passwordStrength.score / 3) * 100}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-slate-500">
                        {passwordStrength.label}
                      </span>
                    </div>
                  )}
                </div>

                {/* Dynamic Role-specific Field */}
                {(selectedRole === 'ENTERPRISE' || includeBusinessSetup) && (
                  <div className="p-3 bg-emerald-50/60 dark:bg-[#101D32] rounded-xl border border-emerald-500/25 space-y-2.5">
                    <div className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-[#FFB52E]">
                      Business (B2B) Profile &amp; Independent Logo
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Company / Business Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={businessName}
                          onChange={e => setBusinessName(e.target.value)}
                          placeholder="e.g. Sharma Trade Distribution"
                          className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          GSTIN (Optional, for 18% ITC)
                        </label>
                        <input
                          type="text"
                          value={gstin}
                          onChange={e => setGstin(e.target.value.toUpperCase())}
                          placeholder="09AAECS1429B1Z2"
                          className="w-full px-3 py-1.5 text-xs font-mono uppercase rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <input
                        type="text"
                        required
                        value={billingAddress}
                        onChange={e => setBillingAddress(e.target.value)}
                        placeholder="Registered Business Address *"
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={businessDescription}
                        onChange={e => setBusinessDescription(e.target.value)}
                        placeholder="Business Description & Bulk Trade Focus"
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3 text-[11px]">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bulkPurchasingEnabled}
                            onChange={e => setBulkPurchasingEnabled(e.target.checked)}
                            className="rounded"
                          />
                          <span>Bulk Purchasing</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bulkSellingEnabled}
                            onChange={e => setBulkSellingEnabled(e.target.checked)}
                            className="rounded"
                          />
                          <span>Bulk Selling</span>
                        </label>
                      </div>
                      <label className="px-3 py-1.5 rounded-lg bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] text-[11px] font-bold cursor-pointer">
                        {businessLogoUrl ? '✓ B2B Logo Set' : 'Upload Independent B2B Logo'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async e => {
                            const f = e.target.files?.[0];
                            if (f) setBusinessLogoUrl(await compressImageFile(f, 400, 400, 0.85));
                          }}
                        />
                      </label>
                    </div>
                  </div>
                )}

                {selectedRole !== 'DRIVER' && (
                  <div className="space-y-2">
                    {(selectedRole === 'BUYER' || includeBuyerToo) && (
                      <div className="p-3 bg-blue-50/60 dark:bg-blue-950/20 rounded-xl border border-blue-500/20 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          {buyerPhotoUrl ? (
                            <img src={buyerPhotoUrl} alt="Buyer photo" className="w-10 h-10 rounded-xl object-cover border border-blue-400" />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-slate-800 flex items-center justify-center text-blue-600 text-xs font-bold">
                              Photo
                            </div>
                          )}
                          <div>
                            <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">Buyer Personal Profile Photo (Optional)</div>
                            <div className="text-[10px] text-slate-500">Stored independently from Seller &amp; B2B logos</div>
                          </div>
                        </div>
                        <label className="px-3 py-1.5 rounded-lg bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] text-[11px] font-bold cursor-pointer shrink-0">
                          {buyerPhotoUrl ? 'Change' : 'Upload Photo'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async e => {
                              const f = e.target.files?.[0];
                              if (f) setBuyerPhotoUrl(await compressImageFile(f, 400, 400, 0.85));
                            }}
                          />
                        </label>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {selectedRole !== 'BUYER' && (
                        <label className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 cursor-pointer text-[11px] font-bold">
                          <span>Also enable Buyer</span>
                          <input
                            type="checkbox"
                            checked={includeBuyerToo}
                            onChange={e => setIncludeBuyerToo(e.target.checked)}
                            className="rounded w-4 h-4"
                          />
                        </label>
                      )}
                      {selectedRole !== 'SELLER' && (
                        <label className="p-2.5 rounded-xl bg-[#FF9800]/10 dark:bg-[#17263B]/40 border border-[#FF9800]/30 flex items-center justify-between gap-2 cursor-pointer text-[11px] font-bold">
                          <span>Also enable Seller Store</span>
                          <input
                            type="checkbox"
                            checked={includeSellerSetup}
                            onChange={e => setIncludeSellerSetup(e.target.checked)}
                            className="rounded w-4 h-4"
                          />
                        </label>
                      )}
                      {selectedRole !== 'ENTERPRISE' && (
                        <label className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-500/30 flex items-center justify-between gap-2 cursor-pointer text-[11px] font-bold">
                          <span>Also enable Business B2B</span>
                          <input
                            type="checkbox"
                            checked={includeBusinessSetup}
                            onChange={e => setIncludeBusinessSetup(e.target.checked)}
                            className="rounded w-4 h-4"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {(selectedRole === 'SELLER' || (selectedRole !== 'DRIVER' && includeSellerSetup)) && (
                  <div className="p-3 bg-[#FF9800]/10 dark:bg-[#17263B]/20 rounded-xl border border-[#FF9800]/20 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="sm:col-span-2 flex items-center justify-between gap-2 pb-1">
                      <span className="text-[11px] font-extrabold text-[#F57C00] dark:text-[#FFB52E] uppercase">Seller Account Type</span>
                      <div className="flex gap-1.5">
                        {(['INDIVIDUAL', 'BUSINESS'] as const).map(t => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSellerType(t)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                              sellerType === t
                                ? 'bg-[#FF9800] text-[#0B1424]'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {t === 'INDIVIDUAL' ? 'Individual Seller' : 'Business Seller'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Store / Brand Display Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={sellerStoreName}
                        onChange={e => setSellerStoreName(e.target.value)}
                        placeholder="e.g. Ramesh Electronics"
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Payout UPI ID *
                      </label>
                      <input
                        type="text"
                        required
                        value={sellerUpi}
                        onChange={e => setSellerUpi(e.target.value)}
                        placeholder="ramesh@okhdfcbank"
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Seller PAN (KYC)
                      </label>
                      <input
                        type="text"
                        value={sellerPan}
                        onChange={e => setSellerPan(e.target.value)}
                        placeholder="ABCDE1234F"
                        className="w-full px-3 py-1.5 text-xs font-mono uppercase rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Bank Account Number
                      </label>
                      <input
                        type="text"
                        value={sellerBankAcc}
                        onChange={e => setSellerBankAcc(e.target.value)}
                        placeholder="Account Number"
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={sellerAddress}
                        onChange={e => setSellerAddress(e.target.value)}
                        placeholder="Store / Pickup Address"
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={sellerDescription}
                        onChange={e => setSellerDescription(e.target.value)}
                        placeholder="About Seller / Store Description"
                        className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
                      <label className="px-3 py-1.5 rounded-lg bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] text-[11px] font-bold cursor-pointer">
                        {sellerPhotoUrl ? '✓ Seller Photo Set' : 'Upload Seller Profile Photo'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async e => {
                            const f = e.target.files?.[0];
                            if (f) setSellerPhotoUrl(await compressImageFile(f, 400, 400, 0.85));
                          }}
                        />
                      </label>
                      {sellerType === 'BUSINESS' && (
                        <label className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-[#FF9800]/40 text-[#F57C00] dark:text-[#FFB52E] text-[11px] font-bold cursor-pointer">
                          {shopLogoUrl ? '✓ Business Logo Set' : 'Upload Business Logo'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async e => {
                              const f = e.target.files?.[0];
                              if (f) setShopLogoUrl(await compressImageFile(f, 400, 400, 0.85));
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {selectedRole === 'DRIVER' && (
                  <div className="p-3.5 bg-sky-50/60 dark:bg-sky-950/25 rounded-xl border border-teal-500/30 space-y-2.5">
                    <div className="text-[11px] font-black uppercase tracking-wider text-teal-600 dark:text-teal-400">
                      Driver KYC &amp; Vehicle Onboarding (Admin Approval Required)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Vehicle Category *
                        </label>
                        <select
                          value={driverVehicle}
                          onChange={e => setDriverVehicle(e.target.value as DeliveryVehicleType)}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        >
                          <option value="TATA_ACE_MINI_TRUCK">Tata Ace Mini Truck (750kg)</option>
                          <option value="TWO_WHEELER">2-Wheeler Express Bike (20kg)</option>
                          <option value="THREE_WHEELER_AUTO">3-Wheeler Auto (400kg)</option>
                          <option value="ELECTRIC_CARGO">Portex EV-Cargo 3W (500kg)</option>
                          <option value="PICKUP_8FT">Pickup 8ft Truck (1250kg)</option>
                          <option value="TEMPO_CLOSED">Closed Container 9ft (1500kg)</option>
                          <option value="EICHER_14FT">Eicher 14ft Truck (3500kg)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Vehicle RC Number *
                        </label>
                        <input
                          type="text"
                          required
                          value={driverRc}
                          onChange={e => setDriverRc(e.target.value)}
                          placeholder="UP32 KT 8841"
                          className="w-full px-2.5 py-1.5 text-xs font-mono uppercase rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Aadhaar Number *
                        </label>
                        <input
                          type="text"
                          required
                          value={driverAadhaar}
                          onChange={e => setDriverAadhaar(e.target.value)}
                          placeholder="12-digit Aadhaar"
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          PAN Number *
                        </label>
                        <input
                          type="text"
                          required
                          value={driverPan}
                          onChange={e => setDriverPan(e.target.value)}
                          placeholder="ABCDE1234F"
                          className="w-full px-2.5 py-1.5 text-xs font-mono uppercase rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Driving Licence No *
                        </label>
                        <input
                          type="text"
                          required
                          value={driverLicense}
                          onChange={e => setDriverLicense(e.target.value)}
                          placeholder="UP32 20200012345"
                          className="w-full px-2.5 py-1.5 text-xs font-mono uppercase rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Insurance Policy No
                        </label>
                        <input
                          type="text"
                          value={driverInsurance}
                          onChange={e => setDriverInsurance(e.target.value)}
                          placeholder="Policy Number"
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Vehicle Model &amp; Fitness/PUC No
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={driverVehicleModel}
                            onChange={e => setDriverVehicleModel(e.target.value)}
                            placeholder="Hero Electric / Ace"
                            className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                          <input
                            type="text"
                            value={driverFitness}
                            onChange={e => setDriverFitness(e.target.value)}
                            placeholder="Fitness No"
                            className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Bank Account &amp; IFSC
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={driverBankAcc}
                            onChange={e => setDriverBankAcc(e.target.value)}
                            placeholder="Account No"
                            className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                          <input
                            type="text"
                            value={driverBankIfsc}
                            onChange={e => setDriverBankIfsc(e.target.value.toUpperCase())}
                            placeholder="IFSC Code"
                            className="w-full px-2 py-1.5 text-xs font-mono uppercase rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          PUC &amp; Emergency Contact
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={driverPuc}
                            onChange={e => setDriverPuc(e.target.value)}
                            placeholder="PUC No"
                            className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                          <input
                            type="text"
                            value={driverEmergency}
                            onChange={e => setDriverEmergency(e.target.value)}
                            placeholder="Emergency +91"
                            className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Terms Agreement */}
                <label className="flex items-start gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={e => setAgreedTerms(e.target.checked)}
                    className="mt-0.5 rounded text-blue-600 focus:ring-[#FF9800] w-4 h-4"
                  />
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">
                    I agree to the{' '}
                    <Link href="/terms" className="text-blue-600 dark:text-blue-400 hover:underline">
                      Terms of Service
                    </Link>{' '}
                    and{' '}
                    <Link href="/privacy" className="text-blue-600 dark:text-blue-400 hover:underline">
                      Privacy Policy
                    </Link>
                  </span>
                </label>

                {errorMessage && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-xl flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600" />
                    <span className="font-medium">{errorMessage}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-extrabold text-xs rounded-xl shadow-lg shadow-[#FF9800]/20 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01]"
                >
                  {loading ? (
                    <span>Creating your account...</span>
                  ) : (
                    <>
                      <span>Create Free Account</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              <div className="text-center pt-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Already have an account?{' '}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('login')}
                  className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Sign in here &rarr;
                </button>
              </div>
            </div>
          )}

        </div>

      </div>

      {/* Forgot Password Modal */}
      {forgotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Reset Account Password
              </h3>
              <button
                type="button"
                onClick={() => {
                  setForgotModalOpen(false);
                  setForgotSent(false);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {forgotSent ? (
              <form onSubmit={handleForgotSubmit} className="space-y-3">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    Reset code generated for <strong>{forgotEmail}</strong>
                  </div>
                  {sandboxResetHint && (
                    <p className="text-[11px] font-mono">
                      Sandbox Code: <strong className="select-all">{sandboxResetHint}</strong>
                    </p>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={resetCodeInput}
                  onChange={e => setResetCodeInput(e.target.value)}
                  placeholder="Enter 6-digit reset code"
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetNewPass}
                  onChange={e => setResetNewPass(e.target.value)}
                  placeholder="Enter new password (min 6 chars)"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl"
                >
                  Confirm Password Reset
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Enter your registered email address or mobile number and we will send you a link to reset your password.
                </p>
                <input
                  type="text"
                  required
                  value={forgotEmail}
                  onChange={e => setForgotEmail(e.target.value)}
                  placeholder="Enter email or mobile number"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-bold text-xs rounded-xl shadow-sm"
                >
                  Send Reset Link
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
          <div className="text-xs font-bold text-slate-500 animate-pulse">Loading PORTEX Authentication...</div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
