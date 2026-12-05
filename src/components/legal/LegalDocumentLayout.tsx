'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

interface SectionItem {
  heading: string;
  body: string;
}

interface LegalDocumentLayoutProps {
  badge: string;
  title: string;
  subtitle: string;
  lastUpdated: string;
  sections: SectionItem[];
  children?: React.ReactNode;
}

export default function LegalDocumentLayout({
  badge,
  title,
  subtitle,
  lastUpdated,
  sections,
  children,
}: LegalDocumentLayoutProps) {
  const { businessProfile } = usePortex();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 pb-28 space-y-6 text-white">
      <div className="flex items-center justify-between text-xs">
        <Link href="/" className="text-zinc-400 hover:text-amber-300 flex items-center gap-1.5">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to PORTEX
        </Link>
        <span className="text-zinc-400 font-mono">Updated: {lastUpdated}</span>
      </div>

      <div className="p-6 sm:p-8 rounded-3xl bg-[#0e0e14] border border-amber-500/30 space-y-3 shadow-2xl">
        <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" /> {badge}
        </span>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight">{title}</h1>
        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{subtitle}</p>
        <div className="text-[11px] font-mono text-zinc-500 pt-2 border-t border-zinc-800">
          Operating Entity: {businessProfile.legalName} &bull; GSTIN: {businessProfile.gstin} &bull; Jurisdiction:{' '}
          {businessProfile.jurisdiction}
        </div>
      </div>

      <div className="space-y-4">
        {sections.map((sec, i) => (
          <div key={i} className="p-5 rounded-2xl bg-[#0c0c10] border border-zinc-800 space-y-2">
            <h2 className="text-sm font-black text-amber-300">{sec.heading}</h2>
            <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-line">{sec.body}</p>
          </div>
        ))}
      </div>

      {children}

      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400">
        <span>Compliance &amp; Policy Queries: {businessProfile.supportEmail}</span>
        <div className="flex flex-wrap gap-3 text-amber-400 font-bold">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/refund-policy">Refunds</Link>
          <Link href="/shipping-policy">Shipping</Link>
          <Link href="/driver-agreement">Driver Terms</Link>
          <Link href="/seller-agreement">Seller Terms</Link>
          <Link href="/grievance">Grievance Officer</Link>
        </div>
      </div>
    </div>
  );
}
