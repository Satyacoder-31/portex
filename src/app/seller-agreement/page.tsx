import React from 'react';
import LegalDocumentLayout from '@/components/legal/LegalDocumentLayout';

export default function SellerAgreementPage() {
  return (
    <LegalDocumentLayout
      badge="Marketplace Merchant Policy"
      title="Seller Partner Agreement"
      subtitle="Merchant obligations under Consumer Protection (E-Commerce) Rules, 2020, listing moderation, GST compliance, and payment-partner buyer protection settlements."
      lastUpdated="December 2026"
      sections={[
        {
          heading: '1. Seller Verification & Listing Moderation',
          body: 'Merchants must provide accurate identity, PAN/GSTIN (if applicable), and bank/UPI payout details. All product listings enter PENDING_APPROVAL and require Admin moderation before public visibility.',
        },
        {
          heading: '2. Honest Product Descriptions & Packaging',
          body: 'Sellers must disclose true item condition, defects, weight (kg), and dimensions so PORTEX auto-assigns a compatible delivery vehicle without damage or payload refusal at pickup.',
        },
        {
          heading: '3. Payment Partner Settlement & Inspection Window',
          body: 'Marketplace payments captured through Razorpay/configured payment partner remain subject to buyer delivery confirmation and a 72-hour inspection/dispute window prior to final settlement release.',
        },
        {
          heading: '4. Prohibited Items & Counterfeits',
          body: 'Stolen goods, counterfeit electronics, unregulated medical products, or misleading pricing will result in immediate listing removal and account suspension.',
        },
      ]}
    />
  );
}
