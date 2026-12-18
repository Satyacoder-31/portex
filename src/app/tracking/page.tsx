'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Truck, ArrowRight, XCircle, Clock, CheckCircle2 } from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

const NON_CANCELLABLE_STAGES = new Set([
  'ITEM_PICKED_UP',
  'IN_TRANSIT',
  'REACHED_DESTINATION',
  'NEAR_DESTINATION',
  'OUT_FOR_DELIVERY',
  'DELIVERY_OTP_VERIFIED',
  'DELIVERED',
  'CANCELLED',
]);

export default function TrackingIndexPage() {
  const { deliveries, updateDeliveryStatus, showToast } = usePortex();
  const [serverDeliveries, setServerDeliveries] = useState<any[]>([]);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadServerDeliveries = useCallback(async () => {
    try {
      const res = await fetch('/api/deliveries', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.deliveries)) {
        setServerDeliveries(data.deliveries);
      }
    } catch {
      // fallback to local context store
    }
  }, []);

  useEffect(() => {
    loadServerDeliveries();
  }, [loadServerDeliveries]);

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

  const mergedDeliveries = (() => {
    if (serverDeliveries.length > 0) {
      const seen = new Set(serverDeliveries.map(d => d.id));
      return [...serverDeliveries, ...deliveries.filter(d => !seen.has(d.id))];
    }
    return deliveries;
  })();

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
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

      <div className="space-y-4">
        {mergedDeliveries.map(d => {
          const canCancel = !NON_CANCELLABLE_STAGES.has(d.status);
          const isCancelled = d.status === 'CANCELLED';
          const isDelivered = d.status === 'DELIVERED';
          return (
            <div
              key={d.id}
              className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center font-bold">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                      {d.packageType}
                    </h3>
                    <p className="text-xs text-slate-400 font-mono">
                      {d.trackingNumber} &bull; {d.vehicleName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-xs px-3 py-1 rounded-full font-bold flex items-center gap-1 ${
                      isCancelled
                        ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                        : isDelivered
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-400'
                    }`}
                  >
                    {isCancelled ? (
                      <XCircle className="w-3.5 h-3.5" />
                    ) : isDelivered ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    <span>{String(d.status).replace(/_/g, ' ')}</span>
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
                    className="px-3.5 py-1.5 bg-slate-900 dark:bg-slate-800 hover:bg-[#FF9800] text-[#0B1424] rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors"
                  >
                    <span>Track Live</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 mt-1 flex-shrink-0" />
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Pickup</span>
                    <span>{d.pickup?.address}</span>
                  </div>
                </div>

                <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400">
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
                      {d.driverName || 'Searching nearby driver'}
                    </strong>
                  </span>
                  <span>
                    Distance: <strong>{d.distanceKm} km</strong>
                  </span>
                </div>
                <div className="font-bold text-slate-900 dark:text-white">
                  Total: ₹{d.pricing?.totalAmount ?? 0}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
