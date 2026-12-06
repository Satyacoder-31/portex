'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Truck, ShieldCheck, Lock, Heart, Award, ArrowUpRight } from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

export default function Footer() {
  const pathname = usePathname();
  const { businessProfile } = usePortex();

  // Hide large marketing footer on full-height chat messenger
  if (pathname === '/chat') return null;

  return (
    <footer className="bg-gradient-to-b from-white via-indigo-50/30 to-sky-50/45 dark:from-[#0b0d14] dark:via-[#0e111c] dark:to-[#090c14] text-slate-600 dark:text-zinc-400 pt-16 pb-12 border-t border-indigo-100/80 dark:border-indigo-950/60 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Value Prop Banner */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 pb-12 border-b border-indigo-100/80 dark:border-indigo-950/60">
          <div className="flex items-center gap-3 p-4 rounded-2xl bg-gradient-to-b from-white to-indigo-50/60 dark:from-[#121522] dark:to-[#101624] border border-indigo-100/90 dark:border-indigo-900/40 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/15 to-violet-500/15 flex items-center justify-center text-indigo-600 dark:text-indigo-300">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-slate-900 dark:text-zinc-100 text-xs font-bold">100% Verified Sellers</h4>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Strict KYC &amp; fraud detection</p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-4 rounded-2xl bg-gradient-to-b from-white to-sky-50/60 dark:from-[#111520] dark:to-[#0f1a24] border border-sky-100/90 dark:border-sky-900/40 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500/15 to-teal-500/15 flex items-center justify-center text-sky-600 dark:text-teal-300">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-slate-900 dark:text-zinc-100 text-xs font-bold">Hyperlocal PORTEX Cargo Dispatch</h4>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">2-Wheeler to 14ft heavy trucks</p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-4 rounded-2xl bg-gradient-to-b from-white to-indigo-50/60 dark:from-[#121522] dark:to-[#101624] border border-indigo-100/90 dark:border-indigo-900/40 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500/15 to-indigo-500/15 flex items-center justify-center text-violet-600 dark:text-violet-300">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-slate-900 dark:text-zinc-100 text-xs font-bold">Escrow Purchase Safety</h4>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Funds released upon delivery</p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-4 rounded-2xl bg-gradient-to-b from-white to-sky-50/60 dark:from-[#111520] dark:to-[#0f1a24] border border-sky-100/90 dark:border-sky-900/40 transition-colors">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500/15 to-sky-500/15 flex items-center justify-center text-teal-600 dark:text-teal-300">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-slate-900 dark:text-zinc-100 text-xs font-bold">Digital Proof of Delivery</h4>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">OTP verification &amp; signatures</p>
            </div>
          </div>
        </div>

        {/* Main Links Grid */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 py-12">
          {/* Col 1: Brand Info */}
          <div className="col-span-2 space-y-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slate-900 via-indigo-800 to-teal-600 dark:from-indigo-500 dark:via-sky-500 dark:to-teal-500 flex items-center justify-center text-white font-black text-lg shadow-sm">
                P
              </div>
              <span className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                PORT<span className="bg-gradient-to-r from-indigo-600 to-teal-500 dark:from-indigo-400 dark:to-teal-400 bg-clip-text text-transparent">EX</span>
              </span>
            </Link>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed max-w-sm">
              PORTEX is India’s unified commerce &amp; fleet platform combining PORTEX TradeSquare escrow exchange and PORTEX Cargo hyperlocal logistics. Buy locally or book verified bikes and commercial trucks to your doorstep within hours.
            </p>

            {/* Business Registration Reference Badge */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-br from-white to-indigo-50/70 dark:from-[#121522] dark:to-[#121928] border border-indigo-100 dark:border-indigo-900/40 text-[11px] space-y-1">
              <div className="text-indigo-700 dark:text-indigo-300 font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-teal-500" />
                Operating Entity: {businessProfile.legalName}
              </div>
              <div className="text-slate-600 dark:text-zinc-400 font-mono text-[10px]">
                GSTIN: {businessProfile.gstin} &bull; {businessProfile.jurisdiction}
              </div>
              <div className="text-slate-500 dark:text-zinc-500 text-[10px] truncate">
                Regd: {businessProfile.principalAddress}
              </div>
            </div>
          </div>

          {/* Col 2: Marketplace */}
          <div className="space-y-3">
            <h5 className="text-xs font-black uppercase tracking-wider bg-gradient-to-r from-indigo-600 to-violet-600 dark:from-indigo-400 dark:to-violet-400 bg-clip-text text-transparent">TradeSquare</h5>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/marketplace" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  All Listings
                </Link>
              </li>
              <li>
                <Link href="/marketplace?cat=electronics" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Electronics &amp; Mobiles
                </Link>
              </li>
              <li>
                <Link href="/marketplace?cat=furniture" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Home &amp; Furniture
                </Link>
              </li>
              <li>
                <Link href="/marketplace?cat=vehicles" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Vehicles &amp; Bikes
                </Link>
              </li>
              <li>
                <Link href="/sell" className="hover:text-indigo-500 dark:hover:text-indigo-300 transition-colors font-bold text-indigo-600 dark:text-indigo-400">
                  + Post a Free Ad
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Logistics (PORTEX Cargo) */}
          <div className="space-y-3">
            <h5 className="text-xs font-black uppercase tracking-wider bg-gradient-to-r from-sky-600 to-teal-600 dark:from-sky-400 dark:to-teal-300 bg-clip-text text-transparent">PORTEX Cargo</h5>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/deliver" className="hover:text-sky-600 dark:hover:text-teal-300 transition-colors">
                  Book Mini Truck
                </Link>
              </li>
              <li>
                <Link href="/deliver" className="hover:text-sky-600 dark:hover:text-teal-300 transition-colors">
                  2-Wheeler Express
                </Link>
              </li>
              <li>
                <Link href="/deliver" className="hover:text-sky-600 dark:hover:text-teal-300 transition-colors">
                  Mini Truck Carrier
                </Link>
              </li>
              <li>
                <Link href="/tracking" className="hover:text-sky-600 dark:hover:text-teal-300 transition-colors">
                  Live GPS Tracking
                </Link>
              </li>
              <li>
                <Link href="/driver" className="hover:text-teal-500 dark:hover:text-teal-300 transition-colors text-sky-600 dark:text-teal-400 font-bold flex items-center gap-1">
                  Driver Partner Hub <ArrowUpRight className="w-3 h-3" />
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Platform & Support */}
          <div className="space-y-3">
            <h5 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-indigo-300">Enterprise &amp; Trust</h5>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/business" className="hover:text-teal-600 dark:hover:text-teal-300 transition-colors flex items-center gap-1 text-teal-600 dark:text-teal-400 font-bold">
                  Business Logistics Desk <ArrowUpRight className="w-3 h-3" />
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-bold">
                  Admin Operations <ArrowUpRight className="w-3 h-3" />
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  User Dashboard
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/refund-policy" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Escrow &amp; Cancellation
                </Link>
              </li>
              <li>
                <Link href="/shipping-policy" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Shipping &amp; Delivery Policy
                </Link>
              </li>
              <li>
                <Link href="/driver-agreement" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Driver Partner Agreement
                </Link>
              </li>
              <li>
                <Link href="/seller-agreement" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Seller Agreement
                </Link>
              </li>
              <li>
                <Link href="/grievance" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  Grievance &amp; Help Centre
                </Link>
              </li>
              <li>
                <Link href="/faq" className="hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors">
                  FAQs &amp; Contact Us
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 border-t border-indigo-100/80 dark:border-indigo-950/60 text-xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-slate-500 dark:text-zinc-500">
            &copy; {new Date().getFullYear()} PORTEX Platform. All rights reserved. Developed for {businessProfile.legalName}.
          </p>
          <div className="flex items-center gap-4 text-slate-500 dark:text-zinc-500 text-xs">
            <span className="bg-gradient-to-r from-indigo-600 to-teal-500 dark:from-indigo-400 dark:to-teal-400 bg-clip-text text-transparent font-semibold">Unified Logistics &amp; Trade</span>
            <span>&bull;</span>
            <span>Built with Next.js, TypeScript &amp; Tailwind CSS</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
