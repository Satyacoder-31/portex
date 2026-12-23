'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Camera, PenTool, X, ShieldCheck } from 'lucide-react';
import { compressImageFile } from '@/lib/utils/imageUpload';

interface ProofOfDeliveryModalProps {
  open: boolean;
  defaultReceiverName: string;
  trackingNumber: string;
  initialOtp?: string;
  onClose: () => void;
  onSubmit: (payload: {
    otp: string;
    receiverName: string;
    packageCondition: string;
    signatureDataUrl?: string;
    deliveryPhotoUrl?: string;
  }) => Promise<boolean>;
}

export default function ProofOfDeliveryModal({
  open,
  defaultReceiverName,
  trackingNumber,
  initialOtp = '',
  onClose,
  onSubmit,
}: ProofOfDeliveryModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const [otp, setOtp] = useState(initialOtp);
  const [receiverName, setReceiverName] = useState(defaultReceiverName);
  const [packageCondition, setPackageCondition] = useState('Delivered Intact & Sealed');
  const [deliveryPhotoUrl, setDeliveryPhotoUrl] = useState<string | undefined>(undefined);
  const [hasSignature, setHasSignature] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && initialOtp) {
      setOtp(initialOtp);
      setError(null);
    }
  }, [open, initialOtp]);

  if (!open) return null;

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#38bdf8';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    setHasSignature(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasSignature(false);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFile(file);
    setDeliveryPhotoUrl(compressed);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!otp || otp.trim().length !== 4) {
      setError('Enter the recipient 4-digit Delivery OTP.');
      return;
    }
    if (!receiverName.trim()) {
      setError('Receiver name is required for Proof of Delivery.');
      return;
    }

    const sigUrl =
      hasSignature && canvasRef.current ? canvasRef.current.toDataURL('image/png') : undefined;

    setSubmitting(true);
    const ok = await onSubmit({
      otp: otp.trim(),
      receiverName: receiverName.trim(),
      packageCondition,
      signatureDataUrl: sigUrl,
      deliveryPhotoUrl,
    });
    setSubmitting(false);
    if (ok) {
      onClose();
    } else {
      setError('Invalid or expired Delivery OTP. Check with customer.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleFormSubmit}
        className="max-w-lg w-full rounded-3xl bg-[#0e0e14] border-2 border-[#FF6B00]/40 p-5 sm:p-6 space-y-4 text-white shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <div>
              <h3 className="text-base font-black">Complete Delivery &amp; Record POD</h3>
              <p className="text-[11px] text-zinc-400">#{trackingNumber}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-xl bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-bold text-zinc-400 mb-1">4-Digit Delivery OTP *</label>
            <input
              type="text"
              maxLength={4}
              required
              value={otp}
              onChange={e => setOtp(e.target.value)}
              placeholder="Ask customer"
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-[#FF6B00]/40 font-mono text-center text-base font-black tracking-widest text-sky-300"
            />
          </div>
          <div>
            <label className="block font-bold text-zinc-400 mb-1">Receiver Full Name *</label>
            <input
              type="text"
              required
              value={receiverName}
              onChange={e => setReceiverName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-white"
            />
          </div>
        </div>

        <div className="text-xs">
          <label className="block font-bold text-zinc-400 mb-1">Package Handover Condition</label>
          <select
            value={packageCondition}
            onChange={e => setPackageCondition(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-white"
          >
            <option>Delivered Intact &amp; Sealed</option>
            <option>Delivered With Minor Outer Box Scuff</option>
            <option>Handed Over to Security / Reception</option>
          </select>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <label className="font-bold text-zinc-400 flex items-center gap-1">
              <PenTool className="w-3.5 h-3.5 text-sky-400" /> Receiver Digital Signature
            </label>
            <button
              type="button"
              onClick={clearSignature}
              className="text-[11px] text-sky-400 hover:underline cursor-pointer"
            >
              Clear Sign
            </button>
          </div>
          <canvas
            ref={canvasRef}
            width={420}
            height={110}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="w-full h-28 rounded-xl bg-black border border-zinc-700 touch-none cursor-crosshair"
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-dashed border-zinc-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Camera className="w-4 h-4 text-sky-400" />
            <span>{deliveryPhotoUrl ? 'Change POD Photo' : 'Attach Delivery Photo'}</span>
            <input type="file" accept="image/*" onChange={handlePhotoSelect} className="hidden" />
          </label>
          {deliveryPhotoUrl && (
            <img src={deliveryPhotoUrl} alt="POD" className="w-12 h-12 rounded-xl object-cover border border-emerald-500/40" />
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{submitting ? 'Verifying OTP & Recording POD...' : 'Verify Delivery OTP & Complete Trip'}</span>
        </button>
      </form>
    </div>
  );
}
