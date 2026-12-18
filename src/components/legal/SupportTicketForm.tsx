'use client';

import React, { useState } from 'react';
import { Send, CheckCircle2 } from 'lucide-react';
import { usePortex } from '@/lib/store/portexStore';

export default function SupportTicketForm({
  defaultCategory = 'LOGISTICS',
  heading = 'Submit Support Request or Grievance',
}: {
  defaultCategory?: 'LOGISTICS' | 'PAYMENT' | 'MARKETPLACE' | 'GRIEVANCE' | 'SAFETY';
  heading?: string;
}) {
  const { currentUser, showToast } = usePortex();
  const [name, setName] = useState(currentUser.name || '');
  const [email, setEmail] = useState(currentUser.email || '');
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [category, setCategory] = useState(defaultCategory);
  const [refCode, setRefCode] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/support', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, phone, category, refCode, subject, message }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      setSubmittedTicket(data.ticket.id);
      setSubject('');
      setMessage('');
      showToast(`Ticket ${data.ticket.id} created!`);
    } else {
      showToast(data.error || 'Could not submit ticket.');
    }
  };

  return (
    <div className="p-6 rounded-3xl bg-[#0e0e14] border border-[#FF9800]/30 space-y-4 text-white">
      <h3 className="text-base font-black">{heading}</h3>
      {submittedTicket && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Request logged cleanly under Reference <strong>{submittedTicket}</strong>. Compliance target response: within 24 hours.
          </span>
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Full Name"
            className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
          />
          <input
            type="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="Email Address"
            className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
          />
          <input
            type="text"
            value={phone}
            onChange={e => setPhone(e.target.value)}
            placeholder="Phone (+91...)"
            className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={category}
            onChange={e => setCategory(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
          >
            <option value="LOGISTICS">PORTEX Cargo Logistics &amp; Dispatch</option>
            <option value="PAYMENT">Payments, GST &amp; Refunds</option>
            <option value="MARKETPLACE">Marketplace Order / Escrow</option>
            <option value="GRIEVANCE">Statutory Grievance Officer</option>
            <option value="SAFETY">Trust &amp; Safety Report</option>
          </select>
          <input
            type="text"
            value={refCode}
            onChange={e => setRefCode(e.target.value)}
            placeholder="Booking / Order Ref (Optional)"
            className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 font-mono"
          />
          <input
            type="text"
            required
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder="Subject"
            className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
          />
        </div>
        <textarea
          required
          rows={4}
          value={message}
          onChange={e => setMessage(e.target.value)}
          placeholder="Describe your query or complaint in detail..."
          className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700"
        />
        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF9800] to-[#F57C00] hover:from-[#FFB52E] hover:to-[#FF9800] text-[#0B1424] font-black flex items-center gap-1.5 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" /> Submit Request
        </button>
      </form>
    </div>
  );
}
