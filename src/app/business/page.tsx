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
  const { isLoggedIn, showToast } = usePortex();
  const [tab, setTab] = useState<'overview' | 'bulk' | 'recurring' | 'docks' | 'api'>('overview');
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<any>(null);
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
        <Building2 className="w-12 h-12 mx-auto text-indigo-600 dark:text-sky-400" />
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">PORTEX Business &amp; Enterprise Portal</h1>
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          Sign in with your Business / Enterprise or Customer account to access bulk CSV dispatch, recurring bookings, docks, and REST APIs.
        </p>
        <Link
          href="/login?next=/business"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-500 text-white font-black text-sm"
        >
          <span>Sign In / Use Demo Enterprise</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 space-y-6 text-white">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-[#0e1017] via-[#141923] to-[#08090d] border border-emerald-500/35 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-black uppercase">
            <Building2 className="w-3.5 h-3.5" /> PORTEX Business Freight Desk
          </span>
          <h1 className="text-xl sm:text-2xl font-black">
            {account?.companyName || 'Enterprise Logistics Workspace'}
          </h1>
          <p className="text-xs text-zinc-400">
            GSTIN: <strong className="text-sky-300 font-mono">{account?.gstin || 'N/A'}</strong> &bull; Billing Cycle:{' '}
            <strong>{account?.billingCycle || 'MONTHLY'}</strong> &bull; Available Credit:{' '}
            <strong className="text-emerald-400">₹{(invoiceSummary?.creditAvailable || 0).toLocaleString('en-IN')}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/business?export=csv"
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Expense CSV</span>
          </a>
          <Link
            href="/deliver"
            className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold flex items-center gap-1.5"
          >
            <Truck className="w-3.5 h-3.5 text-sky-400" />
            <span>Single Dispatch</span>
          </Link>
          <button
            type="button"
            onClick={loadBusiness}
            className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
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
            className={`px-3.5 py-2 rounded-xl border flex items-center gap-1.5 cursor-pointer ${
              tab === t.id
                ? 'bg-gradient-to-r from-indigo-600 to-teal-500 text-white border-indigo-300 font-black'
                : 'bg-[#0e0e14] text-zinc-300 border-zinc-800 hover:border-zinc-600'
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
            <div className="p-4 rounded-2xl bg-[#0e0e14] border border-zinc-800">
              <div className="text-zinc-400">Monthly Spend</div>
              <div className="text-xl font-black text-white mt-1">₹{(invoiceSummary?.monthSpend || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0e0e14] border border-zinc-800">
              <div className="text-zinc-400">GST Input Credit (18%)</div>
              <div className="text-xl font-black text-emerald-400 mt-1">₹{(invoiceSummary?.totalGstInput || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0e0e14] border border-zinc-800">
              <div className="text-zinc-400">Credit Limit Available</div>
              <div className="text-xl font-black text-sky-400 mt-1">₹{(invoiceSummary?.creditAvailable || 0).toLocaleString('en-IN')}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0e0e14] border border-zinc-800">
              <div className="text-zinc-400">Total Shipments</div>
              <div className="text-xl font-black text-blue-400 mt-1">{invoiceSummary?.totalShipments || 0}</div>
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
            className="p-5 rounded-3xl bg-[#0e0e14] border border-zinc-800 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
          >
            <div>
              <label className="text-[10px] font-bold text-zinc-400 block mb-1">Company Legal Name</label>
              <input value={companyName} onChange={e => setCompanyName(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" />
            </div>
            <div>
              <label className="text-[10px] font-bold text-zinc-400 block mb-1">GSTIN</label>
              <input value={gstin} onChange={e => setGstin(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 font-mono" />
            </div>
            <div>
              <label className="text-[10px] font-bold text-zinc-400 block mb-1">Billing Email</label>
              <input value={billingEmail} onChange={e => setBillingEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" />
            </div>
            <div className="flex items-end gap-2">
              <select value={billingCycle} onChange={e => setBillingCycle(e.target.value)} className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700">
                <option value="WEEKLY">WEEKLY</option>
                <option value="MONTHLY">MONTHLY</option>
              </select>
              <button type="submit" className="flex-1 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-500 text-white font-black cursor-pointer">
                Save GST Profile
              </button>
            </div>
          </form>

          {/* Business Deliveries Table */}
          <div className="p-5 rounded-3xl bg-[#0e0e14] border border-zinc-800 space-y-3 text-xs">
            <h3 className="text-sm font-black">Recent Business Dispatch Ledger</h3>
            {deliveries.slice(0, 8).map(d => (
              <div key={d.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-white">{d.trackingNumber} &bull; {d.vehicleName}</div>
                  <div className="text-zinc-400 text-[11px]">{d.pickup?.address} &rarr; {d.drop?.address}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-black text-emerald-400">₹{d.pricing?.totalAmount}</span>
                  <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-[10px] font-bold">{d.status}</span>
                  <Link href={`/tracking/${d.id}`} className="text-sky-400 font-bold hover:underline">Track</Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. BULK CSV DISPATCH */}
      {tab === 'bulk' && (
        <form onSubmit={handleBulkCsvSubmit} className="p-5 rounded-3xl bg-[#0e0e14] border border-zinc-800 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black">CSV Bulk Booking Upload (Up to 25 Shipments / Batch)</h3>
              <p className="text-zinc-400 text-[11px]">Format: pickupAddress,pickupLat,pickupLng,dropAddress,dropLat,dropLng,vehicleType,weightKg,packageType,receiverPhone</p>
            </div>
            <label className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 cursor-pointer flex items-center gap-1.5 font-bold hover:border-sky-400">
              <Upload className="w-3.5 h-3.5 text-sky-400" />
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
            className="w-full p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 font-mono text-[11px] text-zinc-200"
          />

          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setCsvText(SAMPLE_CSV)} className="text-sky-400 hover:underline font-bold cursor-pointer">
              Reset Sample Manifest
            </button>
            <button
              type="submit"
              disabled={submittingBulk}
              className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black cursor-pointer"
            >
              {submittingBulk ? 'Dispatching Batch...' : 'Execute Bulk Bookings'}
            </button>
          </div>

          {bulkResult && (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
              <div className="font-black text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Created {bulkResult.createdCount} Live Bookings
              </div>
              {(bulkResult.bookings || []).map((b: any) => (
                <div key={b.id} className="flex items-center justify-between text-[11px] bg-black/40 p-2 rounded-xl">
                  <span className="font-mono text-white">{b.trackingNumber}</span>
                  <span>₹{b.totalAmount}</span>
                  <Link href={`/tracking/${b.id}`} className="text-sky-400 font-bold underline">Track Live</Link>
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
            className="p-5 rounded-3xl bg-[#0e0e14] border border-zinc-800 grid grid-cols-1 sm:grid-cols-6 gap-2.5"
          >
            <input value={recTitle} onChange={e => setRecTitle(e.target.value)} placeholder="Schedule Title" className="sm:col-span-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" />
            <select value={recFreq} onChange={e => setRecFreq(e.target.value as any)} className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700">
              <option value="DAILY">DAILY</option>
              <option value="WEEKLY">WEEKLY</option>
              <option value="MONTHLY">MONTHLY</option>
            </select>
            <select value={recVehicle} onChange={e => setRecVehicle(e.target.value)} className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700">
              <option value="TWO_WHEELER">2-Wheeler</option>
              <option value="THREE_WHEELER_AUTO">3-Wheeler Cargo</option>
              <option value="TATA_ACE_MINI_TRUCK">Mini Truck (750kg)</option>
              <option value="PICKUP_8FT">Pickup 8ft</option>
              <option value="EICHER_14FT">Heavy 14ft</option>
            </select>
            <input type="number" value={recWeight} onChange={e => setRecWeight(Number(e.target.value) || 10)} className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" placeholder="Weight kg" />
            <button type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-500 text-white font-black cursor-pointer flex items-center justify-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Add Schedule
            </button>
          </form>

          <div className="space-y-2.5">
            {schedules.map(s => (
              <div key={s.id} className="p-4 rounded-2xl bg-[#0e0e14] border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-black text-white flex items-center gap-2">
                    <span>{s.title}</span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-[10px]">{s.frequency}</span>
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">{s.pickup?.address} &rarr; {s.drop?.address} &bull; Runs: {s.totalRuns}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRunScheduledNow(s.id)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3" /> Run Dispatch Now
                  </button>
                  <button
                    type="button"
                    onClick={() => callBusinessAction({ action: 'toggleRecurring', scheduleId: s.id }, 'Schedule status toggled')}
                    className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${s.isActive ? 'bg-zinc-800 text-emerald-400' : 'bg-zinc-900 text-zinc-500'}`}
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
          <div className="p-5 rounded-3xl bg-[#0e0e14] border border-zinc-800 space-y-3">
            <h3 className="text-sm font-black flex items-center gap-1.5"><MapPin className="w-4 h-4 text-emerald-400" /> Warehouse &amp; Store Docks</h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                callBusinessAction({ action: 'addDock', name: dockName, address: dockAddress, city: 'Lucknow' }, 'Dock added');
                setDockName('');
                setDockAddress('');
              }}
              className="flex gap-2"
            >
              <input required value={dockName} onChange={e => setDockName(e.target.value)} placeholder="Dock Name" className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" />
              <input required value={dockAddress} onChange={e => setDockAddress(e.target.value)} placeholder="Address" className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-500 text-black font-black cursor-pointer">Add</button>
            </form>
            {(account?.docks || []).map((d: any) => (
              <div key={d.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800">
                <div className="font-bold text-white">{d.name}</div>
                <div className="text-[11px] text-zinc-400">{d.address} &bull; {d.contactName}</div>
              </div>
            ))}
          </div>

          <div className="p-5 rounded-3xl bg-[#0e0e14] border border-zinc-800 space-y-3">
            <h3 className="text-sm font-black flex items-center gap-1.5"><Users className="w-4 h-4 text-sky-400" /> Multi-User Team Access</h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                callBusinessAction({ action: 'addTeamMember', name: memberName, email: memberEmail, role: memberRole }, 'Team member invited');
                setMemberName('');
                setMemberEmail('');
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2"
            >
              <input required value={memberName} onChange={e => setMemberName(e.target.value)} placeholder="Name" className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" />
              <input required value={memberEmail} onChange={e => setMemberEmail(e.target.value)} placeholder="Work Email" className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" />
              <div className="flex gap-1">
                <select value={memberRole} onChange={e => setMemberRole(e.target.value as any)} className="flex-1 px-2 py-2 rounded-xl bg-zinc-900 border border-zinc-700">
                  <option value="DISPATCHER">DISPATCHER</option>
                  <option value="ACCOUNTANT">ACCOUNTANT</option>
                  <option value="VIEWER">VIEWER</option>
                </select>
                <button type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-500 text-white font-black cursor-pointer">Add</button>
              </div>
            </form>
            {(account?.teamMembers || []).map((m: any) => (
              <div key={m.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-between">
                <div>
                  <div className="font-bold text-white">{m.name}</div>
                  <div className="text-[11px] text-zinc-400">{m.email}</div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-sky-300 font-bold text-[10px]">{m.role}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. ENTERPRISE REST API */}
      {tab === 'api' && (
        <div className="space-y-4 text-xs">
          <div className="p-5 rounded-3xl bg-[#0e0e14] border border-zinc-800 space-y-3">
            <h3 className="text-sm font-black">Enterprise REST API Keys (`x-portex-api-key`)</h3>
            <form
              onSubmit={async e => {
                e.preventDefault();
                const res = await callBusinessAction({ action: 'createApiKey', name: newKeyName || 'Logistics Integration Key' }, 'API key generated!');
                if (res?.rawKey) setNewlyGeneratedKey(res.rawKey);
                setNewKeyName('');
              }}
              className="flex gap-2"
            >
              <input value={newKeyName} onChange={e => setNewKeyName(e.target.value)} placeholder="Key label (e.g. SAP WMS Sync)" className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-500 text-white font-black cursor-pointer">Generate API Key</button>
            </form>

            {newlyGeneratedKey && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 font-mono text-emerald-300">
                Save this secret key now: <strong>{newlyGeneratedKey}</strong>
              </div>
            )}

            {apiKeys.map(k => (
              <div key={k.id} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-white">{k.name} <span className="font-mono text-sky-300 ml-2">{k.rawKeyPreview || k.keyPrefix}</span></div>
                  <div className="text-[11px] text-zinc-400">Requests: {k.usageCount} &bull; Rate Limit: {k.rateLimitPerMin}/min &bull; Status: {k.isActive ? 'ACTIVE' : 'REVOKED'}</div>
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
                      className="px-3 py-1.5 rounded-xl bg-blue-600 text-white font-bold cursor-pointer"
                    >
                      Test Live GET
                    </button>
                  )}
                  {k.isActive && (
                    <button
                      type="button"
                      onClick={() => callBusinessAction({ action: 'revokeApiKey', keyId: k.id }, 'API key revoked')}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            {apiTestResult && (
              <pre className="p-3 rounded-xl bg-black/80 border border-zinc-800 text-[10px] text-emerald-300 overflow-x-auto max-h-48">
                {apiTestResult}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
