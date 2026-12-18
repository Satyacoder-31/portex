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
    <footer className="bg-white dark:bg-[#0B1424] text-[#64748B] dark:text-[#B7C2D0] pt-16 pb-12 border-t border-slate-200 dark:border-[#17263B] transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Value Prop Banner */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 pb-12 border-b border-slate-200 dark:border-[#17263B]">
          <div className="flex items-center gap-3 p-4 rounded-2xl bg-[#EEF2F7]/70 dark:bg-[#101D32] border border-slate-200/80 dark:border-[#17263B] transition-colors">
            <div className="w-10 h-10 rounded-xl bg-[#FF9800]/15 flex items-center justify-center text-[#F57C00] dark:text-[#FF9800]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-[#142033] dark:text-white text-xs font-bold">100% Verified Sellers</h4>
              <p className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] mt-0.5">Strict KYC &amp; fraud detection</p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-4 rounded-2xl bg-[#EEF2F7]/70 dark:bg-[#101D32] border border-slate-200/80 dark:border-[#17263B] transition-colors">
            <div className="w-10 h-10 rounded-xl bg-[#2878D0]/15 flex items-center justify-center text-[#2878D0]">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-[#142033] dark:text-white text-xs font-bold">Hyperlocal PORTEX Cargo Dispatch</h4>
              <p className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] mt-0.5">2-Wheeler to 14ft heavy trucks</p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-4 rounded-2xl bg-[#EEF2F7]/70 dark:bg-[#101D32] border border-slate-200/80 dark:border-[#17263B] transition-colors">
            <div className="w-10 h-10 rounded-xl bg-[#FF9800]/15 flex items-center justify-center text-[#F57C00] dark:text-[#FFB52E]">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-[#142033] dark:text-white text-xs font-bold">Escrow Purchase Safety</h4>
              <p className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] mt-0.5">Funds released upon delivery</p>
            </div>
          </div>

          <div className="flex items-center gap-3 p-4 rounded-2xl bg-[#EEF2F7]/70 dark:bg-[#101D32] border border-slate-200/80 dark:border-[#17263B] transition-colors">
            <div className="w-10 h-10 rounded-xl bg-[#16A36A]/15 flex items-center justify-center text-[#16A36A]">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-[#142033] dark:text-white text-xs font-bold">Digital Proof of Delivery</h4>
              <p className="text-[11px] text-[#64748B] dark:text-[#B7C2D0] mt-0.5">OTP verification &amp; signatures</p>
            </div>
          </div>
        </div>

        {/* Main Links Grid */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 py-12">
          {/* Col 1: Brand Info */}
          <div className="col-span-2 space-y-4">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FF9800] to-[#F57C00] flex items-center justify-center text-[#0B1424] font-black text-lg shadow-sm">
                P
              </div>
              <span className="text-xl font-black text-[#0B1424] dark:text-white tracking-tight">
                PORT<span className="text-[#FF9800]">EX</span>
              </span>
            </Link>
            <p className="text-xs text-[#64748B] dark:text-[#B7C2D0] leading-relaxed max-w-sm">
              PORTEX is India’s unified commerce &amp; fleet platform combining PORTEX TradeSquare escrow exchange and PORTEX Cargo hyperlocal logistics. Buy locally or book verified bikes and commercial trucks to your doorstep within hours.
            </p>

            {/* Business Registration Reference Badge */}
            <div className="p-3.5 rounded-2xl bg-[#EEF2F7] dark:bg-[#101D32] border border-slate-200 dark:border-[#17263B] text-[11px] space-y-1">
              <div className="text-[#0B1424] dark:text-white font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#16A36A]" />
                Operating Entity: {businessProfile.legalName}
              </div>
              <div className="text-[#64748B] dark:text-[#B7C2D0] font-mono text-[10px]">
                GSTIN: {businessProfile.gstin} &bull; {businessProfile.jurisdiction}
              </div>
              <div className="text-[#64748B] dark:text-[#B7C2D0] text-[10px] truncate">
                Regd: {businessProfile.principalAddress}
              </div>
            </div>
          </div>

          {/* Col 2: Marketplace */}
          <div className="space-y-3">
            <h5 className="text-xs font-black uppercase tracking-wider text-[#0B1424] dark:text-[#FF9800]">TradeSquare</h5>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/marketplace" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  All Listings
                </Link>
              </li>
              <li>
                <Link href="/marketplace?cat=electronics" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Electronics &amp; Mobiles
                </Link>
              </li>
              <li>
                <Link href="/marketplace?cat=furniture" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Home &amp; Furniture
                </Link>
              </li>
              <li>
                <Link href="/marketplace?cat=vehicles" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Vehicles &amp; Bikes
                </Link>
              </li>
              <li>
                <Link href="/sell" className="hover:text-[#FF9800] transition-colors font-bold text-[#F57C00] dark:text-[#FF9800]">
                  + Post a Free Ad
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 3: Logistics (PORTEX Cargo) */}
          <div className="space-y-3">
            <h5 className="text-xs font-black uppercase tracking-wider text-[#0B1424] dark:text-[#FFB52E]">PORTEX Cargo</h5>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/deliver" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Book Mini Truck
                </Link>
              </li>
              <li>
                <Link href="/deliver" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  2-Wheeler Express
                </Link>
              </li>
              <li>
                <Link href="/deliver" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Mini Truck Carrier
                </Link>
              </li>
              <li>
                <Link href="/tracking" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Live GPS Tracking
                </Link>
              </li>
              <li>
                <Link href="/driver" className="hover:text-[#FF9800] transition-colors text-[#2878D0] dark:text-[#FFB52E] font-bold flex items-center gap-1">
                  Driver Partner Hub <ArrowUpRight className="w-3 h-3" />
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Platform & Support */}
          <div className="space-y-3">
            <h5 className="text-xs font-black uppercase tracking-wider text-[#0B1424] dark:text-white">Enterprise &amp; Trust</h5>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/business" className="hover:text-[#FF9800] transition-colors flex items-center gap-1 text-[#16A36A] font-bold">
                  Business Logistics Desk <ArrowUpRight className="w-3 h-3" />
                </Link>
              </li>
              <li>
                <Link href="/admin" className="hover:text-[#FF9800] transition-colors flex items-center gap-1 text-[#F57C00] dark:text-[#FF9800] font-bold">
                  Admin Operations <ArrowUpRight className="w-3 h-3" />
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  User Dashboard
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/refund-policy" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Escrow &amp; Cancellation
                </Link>
              </li>
              <li>
                <Link href="/shipping-policy" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Shipping &amp; Delivery Policy
                </Link>
              </li>
              <li>
                <Link href="/driver-agreement" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Driver Partner Agreement
                </Link>
              </li>
              <li>
                <Link href="/seller-agreement" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Seller Agreement
                </Link>
              </li>
              <li>
                <Link href="/grievance" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  Grievance &amp; Help Centre
                </Link>
              </li>
              <li>
                <Link href="/faq" className="hover:text-[#F57C00] dark:hover:text-[#FF9800] transition-colors">
                  FAQs &amp; Contact Us
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 border-t border-slate-200 dark:border-[#17263B] text-xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-[#64748B] dark:text-[#B7C2D0]">
            &copy; {new Date().getFullYear()} PORTEX Platform. All rights reserved. Developed for {businessProfile.legalName}.
          </p>
          <div className="flex items-center gap-4 text-[#64748B] dark:text-[#B7C2D0] text-xs">
            <span className="text-[#F57C00] dark:text-[#FF9800] font-semibold">Unified Logistics &amp; Trade</span>
            <span>&bull;</span>
            <span>Built with Next.js, TypeScript &amp; Tailwind CSS</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
