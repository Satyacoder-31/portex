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
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

export default function AccountHubPanel() {
  const { showToast, logoutUser } = usePortex();

  const [section, setSection] = useState<'orders' | 'addresses' | 'payments' | 'notifications' | 'membership' | 'support'>('orders');
  const [orders, setOrders] = useState<any[]>([]);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [activeSub, setActiveSub] = useState<any>(null);
  const [tickets, setTickets] = useState<any[]>([]);
  const [activeSessions, setActiveSessions] = useState<number>(1);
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
      const [meRes, ordRes, ntfRes, subRes, supRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }),
        fetch('/api/orders', { cache: 'no-store' }),
        fetch('/api/notifications', { cache: 'no-store' }),
        fetch('/api/subscriptions', { cache: 'no-store' }),
        fetch('/api/support', { cache: 'no-store' }),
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
    <div className="p-5 sm:p-6 rounded-3xl bg-[#0e0e14] border border-zinc-800 text-white space-y-5 shadow-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div>
          <h3 className="text-base font-black">
            Account Security, Escrow Orders, Addresses, Alerts &amp; Membership
          </h3>
          <p className="text-xs text-zinc-400">
            Active Backend Sessions: <strong className="text-emerald-400">{activeSessions}</strong> &bull; Plan:{' '}
            <strong className="text-amber-400">{activeSub?.planName || 'Standard Free'}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogoutAllSessions}
          className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer self-start"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Logout From All Sessions</span>
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 text-xs font-bold">
        {[
          { id: 'orders', label: `Escrow Orders (${orders.length})`, Icon: ShieldAlert },
          { id: 'addresses', label: `Saved Addresses (${addresses.length})`, Icon: Bookmark },
          { id: 'payments', label: `Payment Methods (${paymentMethods.length})`, Icon: CreditCard },
          { id: 'notifications', label: `Notifications (${notifications.filter(n => !n.isRead).length})`, Icon: Bell },
          { id: 'membership', label: 'Memberships (Elite ₹99)', Icon: Crown },
          { id: 'support', label: `Support (${tickets.length})`, Icon: HelpCircle },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id as any)}
            className={`px-3 py-2 rounded-xl border flex items-center gap-1.5 cursor-pointer ${
              section === t.id
                ? 'bg-amber-400 text-black border-amber-300 font-black'
                : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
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
            <p className="text-zinc-400">
              No marketplace escrow orders yet. Purchase an approved item to automatically trigger Escrow Hold + Porter Dispatch.
            </p>
          ) : (
            orders.map(ord => (
              <div key={ord.id} className="p-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-amber-400">#{ord.orderNumber}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                      {ord.escrowStatus}
                    </span>
                  </div>
                  <p className="font-bold text-white mt-0.5">{ord.listingTitle}</p>
                  <p className="text-[11px] text-zinc-400">
                    Total: ₹{ord.totalAmount} (Delivery: ₹{ord.deliveryFee}) &bull; Payment: {ord.paymentStatus}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {ord.deliveryId && (
                    <Link
                      href={`/tracking/${ord.deliveryId}`}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold"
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
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
            />
            <input
              type="text"
              required
              value={addrLine1}
              onChange={e => setAddrLine1(e.target.value)}
              placeholder="Full Street Address"
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
            />
            <input
              type="text"
              value={addrCity}
              onChange={e => setAddrCity(e.target.value)}
              placeholder="City"
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-amber-400 text-black font-black flex items-center justify-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Save Address
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {addresses.map(a => (
              <div key={a.id} className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase text-amber-400">{a.tag}</span>
                  <p className="font-bold text-white">{a.line1}</p>
                  <p className="text-zinc-400">{a.city}, {a.pincode}</p>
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
                  className="text-rose-400 p-1.5 hover:bg-zinc-800 rounded-lg cursor-pointer"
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
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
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
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
            />
            <input
              type="text"
              required
              value={pmMasked}
              onChange={e => setPmMasked(e.target.value)}
              placeholder="Masked ID (****4242 or user@okicici)"
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-amber-400 text-black font-black cursor-pointer">
              Save Method
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {paymentMethods.map(pm => (
              <div key={pm.id} className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black text-emerald-400 uppercase">{pm.type}</span>
                  <p className="font-bold text-white">{pm.label}</p>
                  <p className="text-zinc-400 font-mono">{pm.maskedValue}</p>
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
          <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <span className="font-bold text-white">Channel Preferences:</span>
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
              className="px-3 py-1 rounded-xl bg-zinc-800 text-amber-300 font-bold cursor-pointer"
            >
              Mark All Read
            </button>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {notifications.map(n => (
              <div key={n.id} className={`p-3 rounded-2xl border ${n.isRead ? 'bg-zinc-900/50 border-zinc-800' : 'bg-amber-500/10 border-amber-500/40'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{n.title}</span>
                  <span className="text-[10px] font-mono text-zinc-400">{n.channel} • {n.providerStatus}</span>
                </div>
                <p className="text-zinc-300 mt-0.5">{n.message}</p>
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
              <div key={plan.code} className={`p-4 rounded-2xl border space-y-3 ${isCurrent ? 'bg-amber-500/15 border-amber-400' : 'bg-zinc-900 border-zinc-800'}`}>
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-sm text-white">{plan.name}</h4>
                  <span className="font-black text-amber-400 text-base">₹{plan.priceMonthly}/mo</span>
                </div>
                <ul className="space-y-1 text-zinc-300">
                  {plan.benefits.map((b: string, i: number) => (
                    <li key={i} className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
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
                    className="w-full py-2 rounded-xl bg-zinc-800 text-zinc-300 font-bold cursor-pointer"
                  >
                    Active Plan (Cancel Auto-Renew)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubscribe(plan.code)}
                    className="w-full py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black cursor-pointer"
                  >
                    Activate {plan.name}
                  </button>
                )}
              </div>
            );
          })}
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
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
            />
            <input
              type="text"
              required
              value={tktMessage}
              onChange={e => setTktMessage(e.target.value)}
              placeholder="Describe issue or booking ID..."
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer">
              Submit Ticket
            </button>
          </form>

          {tickets.map(t => (
            <div key={t.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-between">
              <div>
                <span className="font-mono text-amber-400 font-bold">{t.id}</span>
                <p className="font-bold text-white">{t.subject}</p>
                <p className="text-zinc-400">{t.message}</p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-200 font-bold text-[10px]">
                {t.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
