'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  Upload,
  CalendarClock,
  Users,
  MapPin,
  KeyRound,
  Download,
  Play,
  Plus,
  CheckCircle2,
  Trash2,
  FileSpreadsheet,
  Truck,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

const SAMPLE_CSV = `pickupAddress,pickupLat,pickupLng,dropAddress,dropLat,dropLng,vehicleType,weightKg,packageType,receiverPhone
Plot 24 Amausi Hub Lucknow,26.7606,80.8893,Hazratganj Retail Hub Lucknow,26.8467,80.9462,TATA_ACE_MINI_TRUCK,180,Inverter Batteries,+91 98234 56780
Gomti Nagar Sector 4 Lucknow,26.8351,81.0085,Aliganj Sector-I Lucknow,26.8854,80.9452,TWO_WHEELER,8,Spare Parts Invoice Pack,+91 98765 43210`;

export default function BusinessPortalPage() {
  const { isLoggedIn, showToast, refreshAuthContext } = usePortex();
  const [tab, setTab] = useState<'overview' | 'bulk' | 'recurring' | 'docks' | 'api'>('overview');
  const [loading, setLoading] = useState(true);
  const [needsActivation, setNeedsActivation] = useState(false);
  const [account, setAccount] = useState<any>(null);
  const [activatingBiz, setActivatingBiz] = useState(false);
  const [activateBizName, setActivateBizName] = useState('');
  const [activateBizGstin, setActivateBizGstin] = useState('');
  const [activateBizAddress, setActivateBizAddress] = useState('');
  const [enquirySubject, setEnquirySubject] = useState('');
  const [enquiryItem, setEnquiryItem] = useState('');
  const [enquiryQty, setEnquiryQty] = useState('');
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [invoiceSummary, setInvoiceSummary] = useState<any>(null);

  // Form states
  const [companyName, setCompanyName] = useState('');
  const [gstin, setGstin] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [billingCycle, setBillingCycle] = useState('MONTHLY');

  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [bulkResult, setBulkResult] = useState<any>(null);
  const [submittingBulk, setSubmittingBulk] = useState(false);

  const [recTitle, setRecTitle] = useState('Evening Store Restock Run');
  const [recFreq, setRecFreq] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');
  const [recVehicle, setRecVehicle] = useState('TATA_ACE_MINI_TRUCK');
  const [recPickup, setRecPickup] = useState('Plot 24 Amausi Hub, Lucknow');
  const [recDrop, setRecDrop] = useState('Hazratganj Retail Hub, Lucknow');
  const [recWeight, setRecWeight] = useState(120);

  const [dockName, setDockName] = useState('');
  const [dockAddress, setDockAddress] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'DISPATCHER' | 'ACCOUNTANT' | 'VIEWER'>('DISPATCHER');

  const [newKeyName, setNewKeyName] = useState('');
  const [newlyGeneratedKey, setNewlyGeneratedKey] = useState<string | null>(null);
  const [apiTestResult, setApiTestResult] = useState<string | null>(null);

  const loadBusiness = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/business', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success) {
        setNeedsActivation(Boolean(data.needsActivation));
        setAccount(data.account);
        setDeliveries(data.deliveries || []);
        setSchedules(data.recurringSchedules || []);
        setApiKeys(data.apiKeys || []);
        setInvoiceSummary(data.invoiceSummary || null);
        setCompanyName(data.account?.companyName || '');
        setGstin(data.account?.gstin || '');
        setBillingEmail(data.account?.billingEmail || '');
        setBillingCycle(data.account?.billingCycle || 'MONTHLY');
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBusiness();
  }, [loadBusiness]);

  const callBusinessAction = async (payload: Record<string, unknown>, msg: string) => {
    const res = await fetch('/api/business', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      showToast(data.error || 'Action failed');
      return null;
    }
    showToast(msg);
    await loadBusiness();
    return data;
  };

  const handleBulkCsvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingBulk(true);
    try {
      const res = await fetch('/api/business', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulkCsvBooking', csvText }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBulkResult(data);
        showToast(`Created ${data.createdCount} live shipments & dispatched to drivers!`);
        await loadBusiness();
      } else {
        showToast(data.error || 'Bulk CSV failed');
      }
    } finally {
      setSubmittingBulk(false);
    }
  };

  const handleRunScheduledNow = async (scheduleId?: string) => {
    const res = await fetch('/api/jobs/run-scheduled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(scheduleId ? { scheduleId } : {}),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(`Executed ${data.executedCount} scheduled dispatch(es)!`);
      await loadBusiness();
    } else {
      showToast(data.error || 'Failed to trigger schedule');
    }
  };

  if (!isLoggedIn && !loading && !account) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <Building2 className="w-12 h-12 mx-auto text-[#F57C00] dark:text-[#FF9800]" />
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">PORTEX Business &amp; Enterprise Portal</h1>
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          Sign in with your Business / Enterprise or Customer account to access bulk CSV dispatch, recurring bookings, docks, and REST APIs.
        </p>
        <Link
          href="/login?next=/business"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black text-sm"
        >
          <span>Sign In / Use Demo Enterprise</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  if (isLoggedIn && !loading && needsActivation && !account) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 space-y-5">
        <form
          onSubmit={async e => {
            e.preventDefault();
            setActivatingBiz(true);
            try {
              const res = await fetch('/api/auth/me', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'activateBusiness',
                  companyName: activateBizName.trim(),
                  gstin: activateBizGstin.trim(),
                  billingAddress: activateBizAddress.trim(),
                }),
              });
              const d = await res.json();
              if (!res.ok || !d.success) {
                showToast(d.error || 'Could not activate Business profile.');
                return;
              }
              await refreshAuthContext();
              await loadBusiness();
              showToast('Business (B2B) profile linked to your PORTEX account!');
            } finally {
              setActivatingBiz(false);
            }
          }}
          className="p-6 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-[#17263B] shadow-xl space-y-4 text-xs"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#FF9800]/15 text-[#FF9800]">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-black text-slate-900 dark:text-white">Activate Business (B2B) Profile</h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-300">
                Link GST invoicing, bulk dispatch &amp; B2B quotations to your existing PORTEX User ID without altering your Buyer or Seller data.
              </p>
            </div>
          </div>
          <input
            type="text"
            required
            placeholder="Company / Business Legal Name *"
            value={activateBizName}
            onChange={e => setActivateBizName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
          <input
            type="text"
            placeholder="GSTIN (Optional)"
            value={activateBizGstin}
            onChange={e => setActivateBizGstin(e.target.value.toUpperCase())}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono uppercase"
          />
          <input
            type="text"
            required
            placeholder="Registered Business Address *"
            value={activateBizAddress}
            onChange={e => setActivateBizAddress(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
          <button
            type="submit"
            disabled={activatingBiz}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer"
          >
            {activatingBiz ? 'Activating B2B Profile...' : 'Activate Business (B2B) on My Account'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 space-y-6 text-slate-900 dark:text-white">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-white via-[#F5F7FA] to-[#EEF2F7] dark:from-[#101D32] dark:via-[#141a2b] dark:to-[#17263B] border border-slate-200/80 dark:border-[#FF9800]/35 shadow-sm dark:shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          {account?.businessLogoUrl && (
            <img
              src={account.businessLogoUrl}
              alt={account.companyName || 'Business logo'}
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border-2 border-[#FF9800] shrink-0"
            />
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#FFB52E]/20 to-teal-500/15 border border-[#FF9800]/50 dark:border-[#FF9800]/35 text-[#F57C00] dark:text-[#FFB52E] text-[11px] font-black uppercase">
                <Building2 className="w-3.5 h-3.5" /> PORTEX Business Freight Desk
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                {account?.verificationStatus || 'APPROVED'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              {account?.companyName || 'Enterprise Logistics Workspace'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              GSTIN: <strong className="text-[#F57C00] dark:text-[#FFB52E] font-mono">{account?.gstin || 'N/A'}</strong> &bull; Billing Cycle:{' '}
              <strong>{account?.billingCycle || 'MONTHLY'}</strong> &bull; Available Credit:{' '}
              <strong className="text-teal-600 dark:text-teal-400">₹{(invoiceSummary?.creditAvailable || 0).toLocaleString('en-IN')}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/business?export=csv"
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black text-xs flex items-center gap-1.5 shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Expense CSV</span>
          </a>
          <Link
            href="/deliver"
            className="px-4 py-2 rounded-xl bg-white dark:bg-zinc-900 hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 text-xs font-bold flex items-center gap-1.5"
          >
            <Truck className="w-3.5 h-3.5 text-[#F57C00] dark:text-[#FF9800]" />
            <span>Single Dispatch</span>
          </Link>
          <button
            type="button"
            onClick={loadBusiness}
            className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 hover:bg-[#EEF2F7] dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
            aria-label="Refresh business portal"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sub Navigation */}
      <div className="flex flex-wrap gap-2 text-xs font-bold">
        {[
          { id: 'overview', label: 'Billing & Profile', Icon: Building2 },
          { id: 'bulk', label: 'CSV Bulk Dispatch', Icon: FileSpreadsheet },
          { id: 'recurring', label: `Recurring Schedules (${schedules.length})`, Icon: CalendarClock },
          { id: 'docks', label: `Docks & Team (${(account?.docks || []).length})`, Icon: Users },
          { id: 'api', label: `Enterprise API & Webhooks (${apiKeys.length})`, Icon: KeyRound },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-2 rounded-xl border flex items-center gap-1.5 cursor-pointer transition-all ${
              tab === t.id
                ? 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] border-transparent shadow-sm font-black'
                : 'bg-white dark:bg-[#101D32] text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:border-[#FF9800]/50 dark:hover:border-zinc-600'
            }`}
          >
            <t.Icon className="w-3.5 h-3.5" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW & BILLING */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-4 rounded-2xl bg-gradient-to-b from-white to-[#EEF2F7] dark:from-[#101D32] dark:to-[#0B1424] border border-slate-200 dark:border-zinc-800 shadow-xs">
              <div className="text-slate-500 dark:text-zinc-400">Monthly Spend</div>
              <div className="text-xl font-black text-slate-900 dark:text-white mt-1">₹{(invoiceSummary?.monthSpend || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 rounded-2xl bg-gradient-to-b from-white to-sky-50/40 dark:from-[#101D32] dark:to-[#0B1424] border border-slate-200 dark:border-zinc-800 shadow-xs">
              <div className="text-slate-500 dark:text-zinc-400">GST Input Credit (18%)</div>
              <div className="text-xl font-black text-teal-600 dark:text-teal-400 mt-1">₹{(invoiceSummary?.totalGstInput || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 rounded-2xl bg-gradient-to-b from-white to-[#EEF2F7] dark:from-[#101D32] dark:to-[#0B1424] border border-slate-200 dark:border-zinc-800 shadow-xs">
              <div className="text-slate-500 dark:text-zinc-400">Credit Limit Available</div>
              <div className="text-xl font-black text-[#F57C00] dark:text-[#FF9800] mt-1">₹{(invoiceSummary?.creditAvailable || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 rounded-2xl bg-gradient-to-b from-white to-sky-50/40 dark:from-[#101D32] dark:to-[#0B1424] border border-slate-200 dark:border-zinc-800 shadow-xs">
              <div className="text-slate-500 dark:text-zinc-400">Total Shipments</div>
              <div className="text-xl font-black text-[#F57C00] dark:text-[#FFB52E] mt-1">{invoiceSummary?.totalShipments || 0}</div>
            </div>
          </div>

          <form
            onSubmit={e => {
              e.preventDefault();
              callBusinessAction(
                { action: 'saveProfile', companyName, gstin, billingEmail, billingCycle },
                'Business GST & billing settings saved.'
              );
            }}
            className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs shadow-xs"
          >
            <div>
              <label className="text-[10px] font-bold text-slate-500 dark:text-zinc-400 block mb-1">Company Legal Name</label>
              <input value={companyName} onChange={e => setCompanyName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 dark:text-zinc-400 block mb-1">GSTIN</label>
              <input value={gstin} onChange={e => setGstin(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 font-mono text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 dark:text-zinc-400 block mb-1">Billing Email</label>
              <input value={billingEmail} onChange={e => setBillingEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" />
            </div>
            <div className="flex items-end gap-2">
              <select value={billingCycle} onChange={e => setBillingCycle(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white">
                <option value="WEEKLY">WEEKLY</option>
                <option value="MONTHLY">MONTHLY</option>
              </select>
              <button type="submit" className="flex-1 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer">
                Save GST Profile
              </button>
            </div>
          </form>

          {/* B2B Enquiries & Bulk Quotations */}
          <div className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-3 text-xs shadow-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              B2B Wholesale Enquiries &amp; Quotations ({(account?.enquiries || []).length})
            </h3>
            <form
              onSubmit={async e => {
                e.preventDefault();
                const res = await callBusinessAction(
                  { action: 'createEnquiry', subject: enquirySubject, productOrCargo: enquiryItem, quantity: enquiryQty || '1 Lot' },
                  'B2B enquiry submitted cleanly!'
                );
                if (res) {
                  setEnquirySubject('');
                  setEnquiryItem('');
                  setEnquiryQty('');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <input
                type="text"
                required
                placeholder="Enquiry Subject (e.g. Bulk Laptops)"
                value={enquirySubject}
                onChange={e => setEnquirySubject(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
              />
              <input
                type="text"
                required
                placeholder="Product / Freight Details"
                value={enquiryItem}
                onChange={e => setEnquiryItem(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
              />
              <input
                type="text"
                placeholder="Quantity / Volume"
                value={enquiryQty}
                onChange={e => setEnquiryQty(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700"
              />
              <button type="submit" className="py-2 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-black cursor-pointer">
                Submit B2B Enquiry
              </button>
            </form>
            {(account?.enquiries || []).length > 0 && (
              <div className="space-y-2 pt-1">
                {(account?.enquiries || []).slice(0, 8).map((enq: any) => (
                  <div key={enq.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200/80 dark:border-zinc-800 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{enq.subject}</div>
                      <div className="text-[11px] text-slate-500">{enq.productOrCargo} &bull; {enq.quantity}</div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] text-[10px] font-bold">
                      {enq.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Business Deliveries Table */}
          <div className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-3 text-xs shadow-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Recent Business Dispatch Ledger</h3>
            {deliveries.slice(0, 12).map(d => (
              <div key={d.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-900/90 border border-slate-200/80 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-900 dark:text-white">{d.trackingNumber} &bull; {d.vehicleName}</div>
                  <div className="text-slate-600 dark:text-zinc-400 text-[11px]">{d.pickup?.address} &rarr; {d.drop?.address}</div>
                  {d.driverName && (
                    <div className="text-[11px] text-[#F57C00] dark:text-sky-300 font-semibold">
                      Driver Linked: {d.driverName} {d.driverVehicleNo ? `• ${d.driverVehicleNo}` : ''}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-black text-teal-600 dark:text-teal-400">₹{d.pricing?.totalAmount}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EEF2F7] dark:bg-zinc-800 text-[#F57C00] dark:text-zinc-200 border border-slate-200/60 dark:border-zinc-700 text-[10px] font-bold">{d.status}</span>
                  <Link href={`/tracking/${d.id}`} className="text-[#F57C00] dark:text-[#FF9800] font-bold hover:underline">Track</Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. BULK CSV DISPATCH */}
      {tab === 'bulk' && (
        <form onSubmit={handleBulkCsvSubmit} className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-4 text-xs shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">CSV Bulk Booking Upload (Up to 25 Shipments / Batch)</h3>
              <p className="text-slate-500 dark:text-zinc-400 text-[11px]">Format: pickupAddress,pickupLat,pickupLng,dropAddress,dropLat,dropLng,vehicleType,weightKg,packageType,receiverPhone</p>
            </div>
            <label className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 cursor-pointer flex items-center gap-1.5 font-bold hover:border-[#FF9800]/60 text-slate-800 dark:text-white">
              <Upload className="w-3.5 h-3.5 text-[#F57C00] dark:text-[#FF9800]" />
              <span>Load .csv File</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then(txt => setCsvText(txt));
                }}
              />
            </label>
          </div>

          <textarea
            rows={6}
            value={csvText}
            onChange={e => setCsvText(e.target.value)}
            className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 font-mono text-[11px] text-slate-900 dark:text-zinc-200"
          />

          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setCsvText(SAMPLE_CSV)} className="text-[#F57C00] dark:text-[#FF9800] hover:underline font-bold cursor-pointer">
              Reset Sample Manifest
            </button>
            <button
              type="submit"
              disabled={submittingBulk}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black cursor-pointer"
            >
              {submittingBulk ? 'Dispatching Batch...' : 'Execute Bulk Bookings'}
            </button>
          </div>

          {bulkResult && (
            <div className="p-4 rounded-2xl bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/30 space-y-2">
              <div className="font-black text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Created {bulkResult.createdCount} Live Bookings
              </div>
              {(bulkResult.bookings || []).map((b: any) => (
                <div key={b.id} className="flex items-center justify-between text-[11px] bg-white dark:bg-black/40 border border-teal-100 dark:border-zinc-800 p-2 rounded-xl">
                  <span className="font-mono text-slate-900 dark:text-white">{b.trackingNumber}</span>
                  <span>₹{b.totalAmount}</span>
                  <Link href={`/tracking/${b.id}`} className="text-[#F57C00] dark:text-[#FF9800] font-bold underline">Track Live</Link>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {/* 3. RECURRING SCHEDULES */}
      {tab === 'recurring' && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={e => {
              e.preventDefault();
              callBusinessAction(
                {
                  action: 'createRecurring',
                  title: recTitle,
                  frequency: recFreq,
                  vehicleType: recVehicle,
                  pickup: { address: recPickup, city: 'Lucknow', lat: 26.7606, lng: 80.8893 },
                  drop: { address: recDrop, city: 'Lucknow', lat: 26.8467, lng: 80.9462 },
                  packageWeightKg: recWeight,
                },
                'Recurring schedule created!'
              );
            }}
            className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-6 gap-2.5 shadow-xs"
          >
            <input value={recTitle} onChange={e => setRecTitle(e.target.value)} placeholder="Schedule Title" className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" />
            <select value={recFreq} onChange={e => setRecFreq(e.target.value as any)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white">
              <option value="DAILY">DAILY</option>
              <option value="WEEKLY">WEEKLY</option>
              <option value="MONTHLY">MONTHLY</option>
            </select>
            <select value={recVehicle} onChange={e => setRecVehicle(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white">
              <option value="TWO_WHEELER">2-Wheeler</option>
              <option value="THREE_WHEELER_AUTO">3-Wheeler Cargo</option>
              <option value="TATA_ACE_MINI_TRUCK">Mini Truck (750kg)</option>
              <option value="PICKUP_8FT">Pickup 8ft</option>
              <option value="EICHER_14FT">Heavy 14ft</option>
            </select>
            <input type="number" value={recWeight} onChange={e => setRecWeight(Number(e.target.value) || 10)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" placeholder="Weight kg" />
            <button type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer flex items-center justify-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Add Schedule
            </button>
          </form>

          <div className="space-y-2.5">
            {schedules.map(s => (
              <div key={s.id} className="p-4 rounded-2xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div>
                  <div className="font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{s.title}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#EEF2F7] dark:bg-[#FF9800]/20 text-[#F57C00] dark:text-[#FFB52E] text-[10px]">{s.frequency}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-zinc-400 mt-0.5">{s.pickup?.address} &rarr; {s.drop?.address} &bull; Runs: {s.totalRuns}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRunScheduledNow(s.id)}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3" /> Run Dispatch Now
                  </button>
                  <button
                    type="button"
                    onClick={() => callBusinessAction({ action: 'toggleRecurring', scheduleId: s.id }, 'Schedule status toggled')}
                    className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${s.isActive ? 'bg-teal-50 dark:bg-zinc-800 text-teal-700 dark:text-teal-400' : 'bg-slate-100 dark:bg-zinc-900 text-slate-500 dark:text-zinc-500'}`}
                  >
                    {s.isActive ? 'Active' : 'Paused'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. DOCKS & TEAM */}
      {tab === 'docks' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-3 shadow-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5"><MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400" /> Warehouse &amp; Store Docks</h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                callBusinessAction({ action: 'addDock', name: dockName, address: dockAddress, city: 'Lucknow' }, 'Dock added');
                setDockName('');
                setDockAddress('');
              }}
              className="flex gap-2"
            >
              <input required value={dockName} onChange={e => setDockName(e.target.value)} placeholder="Dock Name" className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" />
              <input required value={dockAddress} onChange={e => setDockAddress(e.target.value)} placeholder="Address" className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer">Add</button>
            </form>
            {(account?.docks || []).map((d: any) => (
              <div key={d.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800">
                <div className="font-bold text-slate-900 dark:text-white">{d.name}</div>
                <div className="text-[11px] text-slate-600 dark:text-zinc-400">{d.address} &bull; {d.contactName}</div>
              </div>
            ))}
          </div>

          <div className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-3 shadow-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5"><Users className="w-4 h-4 text-[#F57C00] dark:text-[#FF9800]" /> Multi-User Team Access</h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                callBusinessAction({ action: 'addTeamMember', name: memberName, email: memberEmail, role: memberRole }, 'Team member invited');
                setMemberName('');
                setMemberEmail('');
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2"
            >
              <input required value={memberName} onChange={e => setMemberName(e.target.value)} placeholder="Name" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" />
              <input required value={memberEmail} onChange={e => setMemberEmail(e.target.value)} placeholder="Work Email" className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" />
              <div className="flex gap-1">
                <select value={memberRole} onChange={e => setMemberRole(e.target.value as any)} className="flex-1 px-2 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white">
                  <option value="DISPATCHER">DISPATCHER</option>
                  <option value="ACCOUNTANT">ACCOUNTANT</option>
                  <option value="VIEWER">VIEWER</option>
                </select>
                <button type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer">Add</button>
              </div>
            </form>
            {(account?.teamMembers || []).map((m: any) => (
              <div key={m.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">{m.name}</div>
                  <div className="text-[11px] text-slate-600 dark:text-zinc-400">{m.email}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#EEF2F7] dark:bg-[#FF9800]/15 text-[#F57C00] dark:text-[#FFB52E] font-bold text-[10px]">{m.role}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. ENTERPRISE REST API */}
      {tab === 'api' && (
        <div className="space-y-4 text-xs">
          <div className="p-5 rounded-3xl bg-white dark:bg-[#101D32] border border-slate-200 dark:border-zinc-800 space-y-3 shadow-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Enterprise REST API Keys (`x-portex-api-key`)</h3>
            <form
              onSubmit={async e => {
                e.preventDefault();
                const res = await callBusinessAction({ action: 'createApiKey', name: newKeyName || 'Logistics Integration Key' }, 'API key generated!');
                if (res?.rawKey) setNewlyGeneratedKey(res.rawKey);
                setNewKeyName('');
              }}
              className="flex gap-2"
            >
              <input value={newKeyName} onChange={e => setNewKeyName(e.target.value)} placeholder="Key label (e.g. SAP WMS Sync)" className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-slate-900 dark:text-white" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] font-black cursor-pointer">Generate API Key</button>
            </form>

            {newlyGeneratedKey && (
              <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/40 font-mono text-teal-800 dark:text-teal-300">
                Save this secret key now: <strong>{newlyGeneratedKey}</strong>
              </div>
            )}

            {apiKeys.map(k => (
              <div key={k.id} className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">{k.name} <span className="font-mono text-[#F57C00] dark:text-sky-300 ml-2">{k.rawKeyPreview || k.keyPrefix}</span></div>
                  <div className="text-[11px] text-slate-600 dark:text-zinc-400">Requests: {k.usageCount} &bull; Rate Limit: {k.rateLimitPerMin}/min &bull; Status: {k.isActive ? 'ACTIVE' : 'REVOKED'}</div>
                </div>
                <div className="flex items-center gap-2">
                  {k.rawKeyPreview && k.isActive && (
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await fetch('/api/enterprise/v1/bookings', {
                          headers: { 'x-portex-api-key': k.rawKeyPreview },
                        });
                        const json = await r.json();
                        setApiTestResult(JSON.stringify(json, null, 2));
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#FF9800] hover:bg-[#FFB52E] text-[#0B1424] font-bold cursor-pointer"
                    >
                      Test Live GET
                    </button>
                  )}
                  {k.isActive && (
                    <button
                      type="button"
                      onClick={() => callBusinessAction({ action: 'revokeApiKey', keyId: k.id }, 'API key revoked')}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            {apiTestResult && (
              <pre className="p-3 rounded-xl bg-slate-900 border border-zinc-800 text-[10px] text-teal-300 overflow-x-auto max-h-48">
                {apiTestResult}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
