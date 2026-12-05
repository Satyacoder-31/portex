import React from 'react';
import LegalDocumentLayout from '@/components/legal/LegalDocumentLayout';
import SupportTicketForm from '@/components/legal/SupportTicketForm';

export default function ContactPage() {
  return (
    <LegalDocumentLayout
      badge="Customer & Fleet Support"
      title="Contact Us & Support Desk"
      subtitle="Reach PORTEX Operations Desk 24x7 for live shipment tracking issues, booking cancellations, Razorpay refunds, seller verification, or driver onboarding support."
      lastUpdated="December 2026"
      sections={[
        {
          heading: 'Registered Office & Operations Hub',
          body: 'MANGO TECH ENTERPRISES\nE-3/776, Sector-I Aliganj, Lucknow, Uttar Pradesh 226024, India\nSupport Helpline: +91 80099 24000\nSupport Email: support@portexlogistics.in',
        },
      ]}
    >
      <SupportTicketForm defaultCategory="LOGISTICS" heading="Send a Direct Message to Support" />
    </LegalDocumentLayout>
  );
}
