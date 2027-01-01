'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Truck, ArrowRight, XCircle, Clock, CheckCircle2, Lock } from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';
import {
  canCustomerCancelDelivery,
  getDeliveryStatusBadgeClasses,
  getDeliveryStatusLabel,
} from '@/lib/utils/deliveryStatus';

export default function TrackingIndexPage() {
  const { isLoggedIn, updateDeliveryStatus, showToast } = usePortex();
  const [serverDeliveries, setServerDeliveries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadServerDeliveries = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/deliveries', { cache: 'no-store' });
      if (res.status === 401) {
        setAuthRequired(true);
        setServerDeliveries([]);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.deliveries)) {
        setAuthRequired(false);
        setServerDeliveries(data.deliveries);
      }
    } catch {
      // keep existing server-scoped state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServerDeliveries();
  }, [loadServerDeliveries, isLoggedIn]);

  // Real-time refresh via SSE so status changes & cancellations sync immediately
  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined' || !isLoggedIn) return;
    let sse: EventSource | null = null;
    try {
      sse = new EventSource('/api/realtime/stream');
      sse.addEventListener('delivery:update', () => loadServerDeliveries());
    } catch {}
    const timer = setInterval(loadServerDeliveries, 12000);
    return () => {
      clearInterval(timer);
      sse?.close();
    };
  }, [isLoggedIn, loadServerDeliveries]);

  const handleCancelRide = async (id: string) => {
    setCancellingId(id);
    try {
      const res = await fetch('/api/deliveries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'cancel', reason: 'Cancelled by customer' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Cannot cancel this ride.');
        return;
      }
      updateDeliveryStatus(id, 'CANCELLED', true);
      showToast('Ride cancelled successfully.');
      await loadServerDeliveries();
    } catch {
      showToast('Network error while cancelling ride.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E3E8F0] dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-black text-[#172033] dark:text-white tracking-tight">
            Deliveries &amp; Shipments
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor real-time GPS locations, OTP handoffs, and cancel pending or booked rides
          </p>
        </div>

        <Link
          href="/deliver"
          className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-500/20 flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Truck className="w-4 h-4" />
          <span>+ Book New Delivery</span>
        </Link>
      </div>

      {authRequired ? (
        <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#EEF5FF] text-[#0755C9] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="font-bold text-base text-[#172033] dark:text-white">Sign in to view your deliveries</h2>
          <p className="text-xs text-slate-500">
            Delivery history and live tracking are private to your account.
          </p>
          <Link
            href="/login?next=/tracking"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#0755C9] hover:bg-[#0645A5] text-white rounded-xl text-xs font-bold"
          >
            <span>Sign In</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      ) : loading && serverDeliveries.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-500">Loading your deliveries...</div>
      ) : serverDeliveries.length === 0 ? (
        <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 text-center space-y-3">
          <Truck className="w-10 h-10 text-slate-400 mx-auto" />
          <h2 className="font-bold text-base text-[#172033] dark:text-white">No deliveries yet</h2>
          <p className="text-xs text-slate-500">
            Bookings you create will appear here with live status, OTPs, and driver tracking.
          </p>
          <Link
            href="/deliver"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#0755C9] hover:bg-[#0645A5] text-white rounded-xl text-xs font-bold"
          >
            <span>Book Cargo Delivery</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {serverDeliveries.map(d => {
            const canCancel = canCustomerCancelDelivery(d.status);
            const isCancelled = d.status === 'CANCELLED';
            const isDelivered = d.status === 'DELIVERED';
            return (
              <div
                key={d.id}
                className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-[#E3E8F0] dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center font-bold">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-[#172033] dark:text-white">
                        {d.packageType}
                      </h3>
                      <p className="text-xs text-slate-400 font-mono">
                        {d.trackingNumber} &bull; {d.vehicleName}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-xs px-3 py-1 rounded-full font-bold flex items-center gap-1 ${getDeliveryStatusBadgeClasses(d.status)}`}
                    >
                      {isCancelled ? (
                        <XCircle className="w-3.5 h-3.5" />
                      ) : isDelivered ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      <span>{getDeliveryStatusLabel(d.status)}</span>
                    </span>

                    {canCancel && (
                      <button
                        type="button"
                        disabled={cancellingId === d.id}
                        onClick={() => handleCancelRide(d.id)}
                        className="px-3.5 py-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 border border-rose-500/30 rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{cancellingId === d.id ? 'Cancelling...' : 'Cancel Ride'}</span>
                      </button>
                    )}

                    <Link
                      href={`/tracking/${d.id}`}
                      className="px-3.5 py-1.5 bg-slate-900 dark:bg-slate-800 hover:bg-[#0755C9] text-white rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <span>{isDelivered ? 'View Receipt / POD' : 'Track Live'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="flex items-start gap-2 text-[#526075] dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 mt-1 flex-shrink-0" />
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Pickup</span>
                      <span>{d.pickup?.address}</span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 text-[#526075] dark:text-slate-400">
                    <span className="w-2 h-2 rounded-full bg-blue-500 mt-1 flex-shrink-0" />
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Destination</span>
                      <span>{d.drop?.address}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
                  <div className="flex items-center gap-3">
                    <span>
                      Driver:{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {d.driverName || 'Searching for Driver'}
                      </strong>
                    </span>
                    <span>
                      Distance: <strong>{d.distanceKm} km</strong>
                    </span>
                  </div>
                  <div className="font-bold text-[#172033] dark:text-white">
                    Total: ₹{d.pricing?.totalAmount ?? 0}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
