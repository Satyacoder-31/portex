import React from 'react';
import LegalDocumentLayout from '@/components/legal/LegalDocumentLayout';

export default function FaqPage() {
  return (
    <LegalDocumentLayout
      badge="Knowledge Base"
      title="Frequently Asked Questions (FAQ)"
      subtitle="Answers to common questions about PORTEX Cargo goods transport, Driver OTP verification, Buyer Protection settlements, and Ola Maps navigation."
      lastUpdated="December 2026"
      sections={[
        {
          heading: 'How is the delivery fare calculated?',
          body: 'Fares combine Admin-configured Base Fare, Ola Maps road distance x per-km rate, extra weight surcharge above free kg allowance, optional loading helper charge, multi-stop fee, peak zone multiplier, promo/membership discounts, and GST.',
        },
        {
          heading: 'Why are Pickup OTP and Delivery OTP separate?',
          body: 'Separate SHA-256 hashed 4-digit OTPs protect both ends of the trip: drivers cannot start transit without the sender Pickup OTP, and cannot close delivery without the recipient Delivery OTP and Proof of Delivery.',
        },
        {
          heading: 'What happens if no driver accepts my booking right away?',
          body: 'The dispatch engine automatically expands search radius up to 30 km and pings eligible nearby vehicles. You can also expand radius manually or cancel anytime before pickup from /tracking/[deliveryId].',
        },
        {
          heading: 'How does Marketplace Buyer Protection work?',
          body: 'When you buy a listing via Razorpay/configured payment partner, PORTEX generates an Escrow Hold reference and automatically dispatches a compatible PORTEX Cargo vehicle. Sellers settle only after Buyer confirms receipt or after the inspection dispute window expires.',
        },
      ]}
    />
  );
}
