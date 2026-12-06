import React from 'react';
import Link from 'next/link';
import LegalDocumentLayout from '@/components/legal/LegalDocumentLayout';
import SupportTicketForm from '@/components/legal/SupportTicketForm';

export default function HelpCenterPage() {
  return (
    <LegalDocumentLayout
      badge="Help Centre"
      title="PORTEX Help Centre"
      subtitle="Self-service guides for PORTEX Cargo vehicle bookings, OTP handovers, live tracking, TradeSquare escrow orders, and partner payouts."
      lastUpdated="December 2026"
      sections={[
        {
          heading: 'Track Active Shipments & Download Tax Invoices',
          body: 'Visit /tracking or /dashboard to inspect live Ola Maps GPS tracking, check Pickup & Delivery OTPs, or download your 18% GST SAC 9965 Tax Invoice.',
        },
        {
          heading: 'Booking Multi-Stop Vehicles & Weight Surcharges',
          body: 'Use /deliver to enter Pickup, intermediate stops, and Drop via Ola Maps search, adjust weight (kg), add parcel photos, apply promo codes (e.g. PORTEX50), and compare fares across 2-Wheelers to Eicher 14ft trucks.',
        },
      ]}
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-bold">
        <Link href="/deliver" className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-indigo-100 dark:border-zinc-800 hover:border-sky-400 text-indigo-700 dark:text-sky-300">
          Book a PORTEX Cargo Vehicle &rarr;
        </Link>
        <Link href="/tracking" className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-indigo-100 dark:border-zinc-800 hover:border-sky-400 text-teal-700 dark:text-emerald-300">
          Track Live Deliveries &rarr;
        </Link>
        <Link href="/faq" className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-900 border border-indigo-100 dark:border-zinc-800 hover:border-sky-400 text-indigo-600 dark:text-blue-300">
          Read Frequently Asked Questions &rarr;
        </Link>
      </div>
      <SupportTicketForm defaultCategory="LOGISTICS" heading="Need Further Help? Open a Ticket" />
    </LegalDocumentLayout>
  );
}
