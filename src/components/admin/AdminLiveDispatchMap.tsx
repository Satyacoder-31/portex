'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  Popup,
  LngLatBounds,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Truck, MapPin, Navigation } from 'lucide-react';

interface AdminLiveDispatchMapProps {
  drivers: any[];
  deliveries: any[];
  onAssignDriver: (deliveryId: string, driverUserId: string) => void;
}

const DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';

export default function AdminLiveDispatchMap({
  drivers,
  deliveries,
  onAssignDriver,
}: AdminLiveDispatchMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [selectedDelivery, setSelectedDelivery] = useState<any | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    try {
      setWorkerUrl('/maplibre-gl-csp-worker.js');
    } catch {}

    let mapInstance: MapLibreMap | null = null;
    fetch('/api/olamaps/config')
      .then(r => r.json())
      .then(cfg => {
        const key = cfg?.tileApiKey;
        const styleUrl = key
          ? `https://api.olamaps.io/tiles/vector/v1/styles/default-dark-standard/style.json?api_key=${encodeURIComponent(key)}`
          : DARK_STYLE;

        if (!containerRef.current) return;
        mapInstance = new MapLibreMap({
          container: containerRef.current,
          style: styleUrl,
          center: [80.9462, 26.8467],
          zoom: 11.5,
          transformRequest: key
            ? (url: string) => {
                if (url.includes('olamaps.io') && !url.includes('api_key=')) {
                  const sep = url.includes('?') ? '&' : '?';
                  return { url: `${url}${sep}api_key=${encodeURIComponent(key)}` };
                }
                return { url };
              }
            : undefined,
        });
        mapInstance.on('error', () => {
          if (mapInstance && styleUrl !== DARK_STYLE) {
            try {
              mapInstance.setStyle(DARK_STYLE);
            } catch {}
          }
        });
        mapRef.current = mapInstance;
      })
      .catch(() => {});

    return () => {
      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach(m => m.remove());
    markersRef.current = [];

    const bounds = new LngLatBounds();
    let count = 0;

    drivers.forEach(d => {
      if (!Number.isFinite(d.currentLat) || !Number.isFinite(d.currentLng)) return;
      const el = document.createElement('div');
      el.className = `px-2 py-1 rounded-full text-[10px] font-black shadow-lg border flex items-center gap-1 cursor-pointer ${
        d.isOnline
          ? 'bg-emerald-500 text-black border-white'
          : 'bg-zinc-800 text-zinc-300 border-zinc-600'
      }`;
      el.textContent = `🚚 ${d.fullName.split(' ')[0]} (${d.vehicleRegNumber})`;

      const marker = new Marker({ element: el })
        .setLngLat([d.currentLng, d.currentLat])
        .setPopup(
          new Popup({ offset: 18 }).setHTML(
            `<div style="color:#111;font-size:12px"><strong>${d.fullName}</strong><br/>${d.vehicleModel} • ${d.vehicleRegNumber}<br/>Status: ${d.isOnline ? 'ON DUTY' : 'OFFLINE'}</div>`
          )
        )
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([d.currentLng, d.currentLat]);
      count += 1;
    });

    const activeOrPending = deliveries.filter(
      del => !['DELIVERED', 'CANCELLED', 'DRAFT'].includes(del.status)
    );
    activeOrPending.forEach(del => {
      const lat = del.pickup?.lat;
      const lng = del.pickup?.lng;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const el = document.createElement('button');
      el.type = 'button';
      el.className = `px-2 py-1 rounded-full text-[10px] font-black shadow-lg border cursor-pointer ${
        del.driverId
          ? 'bg-blue-500 text-white border-white'
          : 'bg-gradient-to-r from-[#FF9800] to-[#F57C00] text-[#0B1424] border-black animate-pulse'
      }`;
      el.textContent = `📦 ${del.trackingNumber}`;
      el.onclick = () => setSelectedDelivery(del);

      const marker = new Marker({ element: el })
        .setLngLat([lng, lat])
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([lng, lat]);
      count += 1;
    });

    if (count > 1) {
      try {
        map.fitBounds(bounds, { padding: 55, maxZoom: 13 });
      } catch {}
    }
  }, [drivers, deliveries]);

  const approvedOnlineDrivers = drivers.filter(d => d.kycStatus === 'APPROVED');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-8 relative rounded-3xl overflow-hidden border border-zinc-800 bg-zinc-950 h-[440px]">
        <div ref={containerRef} className="w-full h-full" />
        <div className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-xl bg-black/80 border border-emerald-500/40 text-[11px] font-bold text-emerald-300 flex items-center gap-2">
          <Navigation className="w-3.5 h-3.5" />
          <span>Ola Maps Live Fleet Radar • {drivers.filter(d => d.isOnline).length} Online Drivers</span>
        </div>
      </div>

      <div className="lg:col-span-4 p-4 rounded-3xl bg-[#0e0e14] border border-zinc-800 space-y-3 text-xs max-h-[440px] overflow-y-auto">
        <h3 className="font-black text-sm flex items-center gap-1.5 text-sky-400">
          <Truck className="w-4 h-4" /> Manual Fleet Assignment
        </h3>
        {selectedDelivery ? (
          <div className="p-3.5 rounded-2xl bg-zinc-900 border border-[#FF9800]/40 space-y-2.5">
            <div className="font-mono font-bold text-white">{selectedDelivery.trackingNumber}</div>
            <div className="text-[11px] text-zinc-400">
              {selectedDelivery.pickup?.address} &rarr; {selectedDelivery.drop?.address}
            </div>
            <div className="text-[11px] text-sky-300 font-bold">
              Vehicle: {selectedDelivery.vehicleName} &bull; ₹{selectedDelivery.pricing?.totalAmount}
            </div>
            <div className="space-y-1.5 pt-1">
              <div className="text-[10px] font-bold uppercase text-zinc-400">Select Driver to Assign:</div>
              {approvedOnlineDrivers.map(drv => (
                <div key={drv.userId} className="flex items-center justify-between p-2 rounded-xl bg-black/50 border border-zinc-800">
                  <div>
                    <div className="font-bold text-white">{drv.fullName}</div>
                    <div className="text-[10px] text-zinc-400">{drv.vehicleRegNumber} &bull; {drv.isOnline ? 'ON DUTY' : 'OFFLINE'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAssignDriver(selectedDelivery.id, drv.userId)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-black cursor-pointer"
                  >
                    Assign
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-zinc-400">
            Click any parcel marker on the map or pick an active/unassigned shipment below to assign a driver.
          </p>
        )}

        <div className="space-y-2 pt-1">
          {deliveries
            .filter(d => !['DELIVERED', 'CANCELLED', 'DRAFT'].includes(d.status))
            .map(d => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDelivery(d)}
                className="w-full text-left p-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-between cursor-pointer"
              >
                <div className="min-w-0 pr-2">
                  <div className="font-mono font-bold text-white truncate">{d.trackingNumber}</div>
                  <div className="text-[10px] text-zinc-400 truncate">{d.driverName ? `Driver: ${d.driverName}` : 'Unassigned'}</div>
                </div>
                <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
