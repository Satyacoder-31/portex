'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  Bookmark,
  CreditCard,
  ShieldAlert,
  Crown,
  LogOut,
  Plus,
  Trash2,
  CheckCircle2,
  HelpCircle,
  Gift,
  AlertTriangle,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

export default function AccountHubPanel() {
  const { showToast, logoutUser } = usePortex();

  const [section, setSection] = useState<'orders' | 'addresses' | 'payments' | 'notifications' | 'membership' | 'referrals' | 'support'>('orders');
  const [orders, setOrders] = useState<any[]>([]);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [activeSub, setActiveSub] = useState<any>(null);
  const [tickets, setTickets] = useState<any[]>([]);
  const [activeSessions, setActiveSessions] = useState<number>(1);
  const [referralData, setReferralData] = useState<any>(null);
  const [friendRefCode, setFriendRefCode] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState({ sms: true, email: true, push: true, whatsapp: false });

  // Forms
  const [addrLine1, setAddrLine1] = useState('');
  const [addrTag, setAddrTag] = useState('Home');
  const [addrCity, setAddrCity] = useState('Lucknow');
  const [addrPin, setAddrPin] = useState('226010');
  const [pmType, setPmType] = useState<'UPI' | 'CARD' | 'NETBANKING'>('UPI');
  const [pmLabel, setPmLabel] = useState('');
  const [pmMasked, setPmMasked] = useState('');
  const [tktSubject, setTktSubject] = useState('');
  const [tktMessage, setTktMessage] = useState('');

  const loadAccountHub = useCallback(async () => {
    try {
      const [meRes, ordRes, ntfRes, subRes, supRes, refRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }),
        fetch('/api/orders', { cache: 'no-store' }),
        fetch('/api/notifications', { cache: 'no-store' }),
        fetch('/api/subscriptions', { cache: 'no-store' }),
        fetch('/api/support', { cache: 'no-store' }),
        fetch('/api/referrals', { cache: 'no-store' }),
      ]);

      if (meRes.ok) {
        const me = await meRes.json();
        if (me.authenticated) {
          setAddresses(me.addresses || []);
          setPaymentMethods(me.paymentMethods || []);
          setActiveSessions(me.activeSessions || 1);
          if (me.user?.notifPrefs) setNotifPrefs(me.user.notifPrefs);
        }
      }
      if (ordRes.ok) {
        const o = await ordRes.json();
        setOrders(o.orders || []);
      }
      if (ntfRes.ok) {
        const n = await ntfRes.json();
        setNotifications(n.notifications || []);
      }
      if (subRes.ok) {
        const s = await subRes.json();
        setPlans(s.plans || []);
        setActiveSub(s.activeSubscription || null);
      }
      if (supRes.ok) {
        const sp = await supRes.json();
        setTickets(sp.tickets || []);
      }
      if (refRes.ok) {
        const rf = await refRes.json();
        setReferralData(rf);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadAccountHub();
  }, [loadAccountHub]);

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addrLine1.trim()) return;
    const res = await fetch('/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'addAddress',
        tag: addrTag,
        line1: addrLine1,
        city: addrCity,
        pincode: addrPin,
      }),
    });
    if (res.ok) {
      setAddrLine1('');
      showToast('Address saved!');
      loadAccountHub();
    } else {
      showToast('Sign in required to save addresses on server.');
    }
  };

  const handleAddPaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pmLabel.trim() || !pmMasked.trim()) return;
    const res = await fetch('/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'addPaymentMethod',
        type: pmType,
        label: pmLabel,
        maskedValue: pmMasked,
      }),
    });
    if (res.ok) {
      setPmLabel('');
      setPmMasked('');
      showToast('Payment method added.');
      loadAccountHub();
    }
  };

  const handleSubscribe = async (planCode: string) => {
    const res = await fetch('/api/subscriptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'subscribe', planCode, confirmSandboxImmediate: true }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(`Subscribed to ${data.subscription.planName}!`);
      loadAccountHub();
    } else {
      showToast(data.error || 'Subscription failed.');
    }
  };

  const handleLogoutAllSessions = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allSessions: true }),
    });
    showToast('All active sessions revoked.');
    logoutUser();
  };

  return (
    <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-white space-y-5 shadow-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-4">
        <div>
          <h3 className="text-base font-black">
            Account Security, Escrow Orders, Addresses, Alerts &amp; Membership
          </h3>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            Active Backend Sessions: <strong className="text-teal-600 dark:text-emerald-400">{activeSessions}</strong> &bull; Plan:{' '}
            <strong className="text-[#F57C00] dark:text-[#FF9800]">{activeSub?.planName || 'Standard Free'}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={handleLogoutAllSessions}
            className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout From All Sessions</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(prev => !prev)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 hover:bg-rose-950 border border-slate-200 dark:border-zinc-700 hover:border-rose-500/50 text-slate-600 dark:text-zinc-400 hover:text-rose-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Account</span>
          </button>
        </div>
      </div>

      {confirmDeleteOpen && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <strong>Confirm Account Deletion:</strong> This anonymizes your profile PII and revokes all active sessions immediately. Active in-transit trips must finish first.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 text-slate-800 dark:text-zinc-200 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await fetch('/api/auth/me', { method: 'DELETE' });
                const data = await res.json();
                if (!res.ok) {
                  showToast(data.error || 'Cannot delete account');
                  return;
                }
                showToast('Account deleted and sessions revoked.');
                await logoutUser();
              }}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer"
            >
              Confirm Permanent Delete
            </button>
          </div>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 text-xs font-bold">
        {[
          { id: 'orders', label: `Escrow Orders (${orders.length})`, Icon: ShieldAlert },
          { id: 'addresses', label: `Saved Addresses (${addresses.length})`, Icon: Bookmark },
          { id: 'payments', label: `Payment Methods (${paymentMethods.length})`, Icon: CreditCard },
          { id: 'notifications', label: `Notifications (${notifications.filter(n => !n.isRead).length})`, Icon: Bell },
          { id: 'membership', label: 'Memberships (Elite ₹99)', Icon: Crown },
          { id: 'referrals', label: `Referrals & Points (${referralData?.loyaltyPoints || 0})`, Icon: Gift },
          { id: 'support', label: `Support (${tickets.length})`, Icon: HelpCircle },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id as any)}
            className={`px-3 py-2 rounded-xl border flex items-center gap-1.5 cursor-pointer ${
              section === t.id
                ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] border-[#FF9800]/50 font-black'
                : 'bg-slate-50 dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:border-zinc-600'
            }`}
          >
            <t.Icon className="w-3.5 h-3.5" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Escrow Orders */}
      {section === 'orders' && (
        <div className="space-y-3 text-xs">
          {orders.length === 0 ? (
            <p className="text-slate-600 dark:text-zinc-400">
              No marketplace escrow orders yet. Purchase an approved item to automatically trigger Escrow Hold + CargoMove Dispatch.
            </p>
          ) : (
            orders.map(ord => (
              <div key={ord.id} className="p-4 rounded-2xl bg-slate-50/90 dark:bg-zinc-900/90 border border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-[#F57C00] dark:text-[#FF9800]">#{ord.orderNumber}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-teal-700 dark:text-emerald-300 text-[10px] font-bold">
                      {ord.escrowStatus}
                    </span>
                  </div>
                  <p className="font-bold text-slate-900 dark:text-white mt-0.5">{ord.listingTitle}</p>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                    Total: ₹{ord.totalAmount} (Delivery: ₹{ord.deliveryFee}) &bull; Payment: {ord.paymentStatus}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {ord.deliveryId && (
                    <Link
                      href={`/tracking/${ord.deliveryId}`}
                      className="px-3 py-1.5 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-bold"
                    >
                      Track Shipment
                    </Link>
                  )}
                  {ord.escrowStatus !== 'SETTLED' && ord.escrowStatus !== 'REFUNDED' && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await fetch('/api/orders', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ orderId: ord.id, action: 'confirmReceipt' }),
                          });
                          if (r.ok) {
                            showToast('Receipt confirmed! Seller settlement released.');
                            loadAccountHub();
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black font-black cursor-pointer"
                      >
                        Confirm Receipt
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await fetch('/api/orders', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ orderId: ord.id, action: 'raiseDispute' }),
                          });
                          if (r.ok) {
                            showToast('Dispute filed! Settlement frozen for Admin review.');
                            loadAccountHub();
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold cursor-pointer"
                      >
                        Dispute
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Saved Addresses */}
      {section === 'addresses' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleAddAddress} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input
              type="text"
              value={addrTag}
              onChange={e => setAddrTag(e.target.value)}
              placeholder="Tag (Home/Dock)"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            />
            <input
              type="text"
              required
              value={addrLine1}
              onChange={e => setAddrLine1(e.target.value)}
              placeholder="Full Street Address"
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            />
            <input
              type="text"
              value={addrCity}
              onChange={e => setAddrCity(e.target.value)}
              placeholder="City"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black flex items-center justify-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Save Address
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {addresses.map(a => (
              <div key={a.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase text-[#F57C00] dark:text-[#FF9800]">{a.tag}</span>
                  <p className="font-bold text-slate-900 dark:text-white">{a.line1}</p>
                  <p className="text-slate-600 dark:text-zinc-400">{a.city}, {a.pincode}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/auth/me', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'deleteAddress', addressId: a.id }),
                    });
                    loadAccountHub();
                  }}
                  className="text-rose-400 p-1.5 hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment Methods */}
      {section === 'payments' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleAddPaymentMethod} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <select
              value={pmType}
              onChange={e => setPmType(e.target.value as any)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            >
              <option value="UPI">UPI ID</option>
              <option value="CARD">Card Token</option>
              <option value="NETBANKING">NetBanking</option>
            </select>
            <input
              type="text"
              required
              value={pmLabel}
              onChange={e => setPmLabel(e.target.value)}
              placeholder="Label (e.g. Work HDFC UPI)"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            />
            <input
              type="text"
              required
              value={pmMasked}
              onChange={e => setPmMasked(e.target.value)}
              placeholder="Masked ID (****4242 or user@okicici)"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer">
              Save Method
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {paymentMethods.map(pm => (
              <div key={pm.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black text-teal-600 dark:text-emerald-400 uppercase">{pm.type}</span>
                  <p className="font-bold text-slate-900 dark:text-white">{pm.label}</p>
                  <p className="text-slate-600 dark:text-zinc-400 font-mono">{pm.maskedValue}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/auth/me', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'deletePaymentMethod', paymentMethodId: pm.id }),
                    });
                    loadAccountHub();
                  }}
                  className="text-rose-400 p-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Notifications & Preferences */}
      {section === 'notifications' && (
        <div className="space-y-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <span className="font-bold text-slate-900 dark:text-white">Channel Preferences:</span>
            {(['sms', 'email', 'push', 'whatsapp'] as const).map(ch => (
              <label key={ch} className="flex items-center gap-1.5 cursor-pointer uppercase">
                <input
                  type="checkbox"
                  checked={notifPrefs[ch]}
                  onChange={async e => {
                    const next = { ...notifPrefs, [ch]: e.target.checked };
                    setNotifPrefs(next);
                    await fetch('/api/auth/me', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ notifPrefs: next }),
                    });
                    showToast('Notification preferences updated.');
                  }}
                />
                <span>{ch}</span>
              </label>
            ))}
            <button
              type="button"
              onClick={async () => {
                await fetch('/api/notifications', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ markAll: true }),
                });
                loadAccountHub();
              }}
              className="px-3 py-1 rounded-xl bg-zinc-800 text-[#F57C00] dark:text-[#FFB52E] font-bold cursor-pointer"
            >
              Mark All Read
            </button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {notifications.map(n => (
              <div key={n.id} className={`p-3 rounded-2xl border ${n.isRead ? 'bg-slate-50/50 dark:bg-zinc-900/50 border-slate-200 dark:border-zinc-800' : 'bg-[#FF9800]/10 border-[#FF9800]/40'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{n.title}</span>
                  <span className="text-[10px] font-mono text-slate-600 dark:text-zinc-400">{n.channel} • {n.providerStatus}</span>
                </div>
                <p className="text-slate-700 dark:text-zinc-300 mt-0.5">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Memberships */}
      {section === 'membership' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {plans.map(plan => {
            const isCurrent = activeSub?.planCode === plan.code;
            return (
              <div key={plan.code} className={`p-4 rounded-2xl border space-y-3 ${isCurrent ? 'bg-[#FF9800]/15 border-sky-400' : 'bg-slate-50 dark:bg-zinc-900 border-slate-200 dark:border-zinc-800'}`}>
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-sm text-slate-900 dark:text-white">{plan.name}</h4>
                  <span className="font-black text-[#F57C00] dark:text-[#FF9800] text-base">₹{plan.priceMonthly}/mo</span>
                </div>
                <ul className="space-y-1 text-slate-700 dark:text-zinc-300">
                  {plan.benefits.map((b: string, i: number) => (
                    <li key={i} className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-emerald-400 shrink-0" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                {isCurrent ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch('/api/subscriptions', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'cancel' }),
                      });
                      showToast('Auto-renewal cancelled.');
                      loadAccountHub();
                    }}
                    className="w-full py-2 rounded-xl bg-zinc-800 text-slate-700 dark:text-zinc-300 font-bold cursor-pointer"
                  >
                    Active Plan (Cancel Auto-Renew)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubscribe(plan.code)}
                    className="w-full py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black cursor-pointer"
                  >
                    Activate {plan.name}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Referrals & Loyalty */}
      {section === 'referrals' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-[#FF9800]/30">
              <div className="text-slate-600 dark:text-zinc-400">Your Referral Code</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-lg font-black font-mono text-[#F57C00] dark:text-[#FF9800]">
                  {referralData?.referralCode || 'PORTEX'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(referralData?.referralCode || '');
                      showToast('Referral code copied!');
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer"
                >
                  Copy
                </button>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-zinc-400 mt-2">
                Earn ₹{referralData?.rewardConfig?.referralRewardInr || 75} + {referralData?.rewardConfig?.referralBonusPoints || 100} points when friends join.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-emerald-500/30">
              <div className="text-slate-600 dark:text-zinc-400">Loyalty Points Balance</div>
              <div className="text-xl font-black text-teal-600 dark:text-emerald-400 mt-1">
                {referralData?.loyaltyPoints || 0} pts
              </div>
              <button
                type="button"
                disabled={(referralData?.loyaltyPoints || 0) < 100}
                onClick={async () => {
                  const res = await fetch('/api/referrals', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'redeemPoints', points: 100 }),
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    showToast(data.error || 'Could not redeem');
                    return;
                  }
                  showToast(`Redeemed 100 points for ₹${data.creditedInr} wallet credit!`);
                  loadAccountHub();
                }}
                className="mt-2 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black font-black cursor-pointer"
              >
                Redeem 100 pts (&rarr; ₹50)
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-2">
              <div className="text-slate-600 dark:text-zinc-400">Have a Friend&apos;s Referral Code?</div>
              {referralData?.referredBy ? (
                <div className="p-2 rounded-xl bg-emerald-500/15 text-teal-700 dark:text-emerald-300 font-bold">
                  Applied Code: {referralData.referredBy}
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={friendRefCode}
                    onChange={e => setFriendRefCode(e.target.value.toUpperCase())}
                    placeholder="e.g. KRISH99"
                    className="flex-1 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 font-mono"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/referrals', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'applyReferralCode', code: friendRefCode }),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        showToast(data.error || 'Failed to apply code');
                        return;
                      }
                      showToast(data.message || 'Referral applied!');
                      setFriendRefCode('');
                      loadAccountHub();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#FF9800] text-[#0B1424] font-bold cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {(referralData?.transactions || []).map((tx: any) => (
              <div key={tx.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">{tx.referredUserName}</div>
                  <div className="text-[11px] text-slate-600 dark:text-zinc-400">Code: {tx.referralCode}</div>
                </div>
                <div className="text-right text-teal-600 dark:text-emerald-400 font-black">
                  +₹{tx.rewardInr} &bull; +{tx.pointsAwarded} pts
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Support & Complaints */}
      {section === 'support' && (
        <div className="space-y-3 text-xs">
          <form
            onSubmit={async e => {
              e.preventDefault();
              const res = await fetch('/api/support', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ category: 'LOGISTICS', subject: tktSubject, message: tktMessage }),
              });
              if (res.ok) {
                setTktSubject('');
                setTktMessage('');
                showToast('Support ticket submitted!');
                loadAccountHub();
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <input
              type="text"
              required
              value={tktSubject}
              onChange={e => setTktSubject(e.target.value)}
              placeholder="Complaint / Support Subject"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            />
            <input
              type="text"
              required
              value={tktMessage}
              onChange={e => setTktMessage(e.target.value)}
              placeholder="Describe issue or booking ID..."
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-bold cursor-pointer">
              Submit Ticket
            </button>
          </form>

          {tickets.map(t => (
            <div key={t.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <span className="font-mono text-[#F57C00] dark:text-[#FF9800] font-bold">{t.id}</span>
                <p className="font-bold text-slate-900 dark:text-white">{t.subject}</p>
                <p className="text-slate-600 dark:text-zinc-400">{t.message}</p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-slate-800 dark:text-zinc-200 font-bold text-[10px]">
                {t.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
