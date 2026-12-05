import React from 'react';
import LegalDocumentLayout from '@/components/legal/LegalDocumentLayout';

export default function DriverAgreementPage() {
  return (
    <LegalDocumentLayout
      badge="Fleet Partner Contract"
      title="Driver Partner Agreement"
      subtitle="Terms of engagement, KYC verification, road safety, and commission settlements for independent transport partners operating on PORTEX."
      lastUpdated="December 2026"
      sections={[
        {
          heading: '1. Mandatory Onboarding KYC & Statutory Validity',
          body: 'Driver Partners must maintain valid commercial Driving Licence, Registration Certificate (RC), Motor Insurance, Fitness Certificate, PUC, PAN, and Aadhaar. Accounts stay in PENDING_REVIEW until verified by Operations Admin.',
        },
        {
          heading: '2. Road Safety & Motor Vehicles Act, 1988 Compliance',
          body: 'Partners agree to obey speed limits, traffic laws, helmet/seatbelt norms, and never tamper with consignment seals or bypass Pickup/Delivery OTP handovers.',
        },
        {
          heading: '3. Earnings, Incentives & Platform Commission',
          body: 'Driver payout is calculated transparently on completed trips minus configured platform service fee, settled directly to verified bank/UPI accounts with full trip ledger traceability.',
        },
        {
          heading: '4. Location Telemetry & Privacy',
          body: 'GPS telemetry is transmitted strictly while On-Duty or during active assigned deliveries for ETA accuracy and route navigation, and ceases automatically when trip status reaches DELIVERED or CANCELLED.',
        },
      ]}
    />
  );
}
