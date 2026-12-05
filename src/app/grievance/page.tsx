import React from 'react';
import LegalDocumentLayout from '@/components/legal/LegalDocumentLayout';
import SupportTicketForm from '@/components/legal/SupportTicketForm';

export default function GrievancePage() {
  return (
    <LegalDocumentLayout
      badge="Statutory Redressal"
      title="Grievance & Dispute Resolution"
      subtitle="Designated Grievance Redressal Desk pursuant to the Consumer Protection (E-Commerce) Rules, 2020 and Digital Personal Data Protection Act, 2023 (India)."
      lastUpdated="December 2026"
      sections={[
        {
          heading: 'Grievance Officer Contact Details',
          body: 'Name: Rajeshwari Tiwari (Compliance & Grievance Officer)\nEntity: MANGO TECH ENTERPRISES (PORTEX Platform)\nEmail: grievance@portexlogistics.in\nPhone: +91 80099 24001\nAddress: E-3/776, Sector-I Aliganj, Lucknow, UP 226024',
        },
        {
          heading: 'Resolution SLA & Escalation',
          body: 'All complaints receive an acknowledgement ticket reference immediately upon submission and are reviewed within 48 hours, with formal closure/escrow dispute resolution within 15 business days.',
        },
      ]}
    >
      <SupportTicketForm defaultCategory="GRIEVANCE" heading="File a Formal Grievance or Escrow Dispute" />
    </LegalDocumentLayout>
  );
}
