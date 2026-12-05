import React from 'react';
import LegalDocumentLayout from '@/components/legal/LegalDocumentLayout';

export default function ShippingPolicyPage() {
  return (
    <LegalDocumentLayout
      badge="Logistics Compliance"
      title="Shipping & Delivery Policy"
      subtitle="Terms governing intra-city and hyperlocal goods carriage via PORTEX Partner Fleet (2-Wheelers, 3-Wheelers, EV Cargo, Tata Ace & Commercial Trucks) under Indian Road Carriage & GST SAC 9965 standards."
      lastUpdated="December 2026"
      sections={[
        {
          heading: '1. Restricted & Prohibited Consignments',
          body: 'Shippers may not dispatch explosives, flammable fuels, narcotics, live animals, currency/bullion, weapons, or contraband restricted under the Carriage by Road Act, 2007 and IPC/BNS statutes.',
        },
        {
          heading: '2. Vehicle Payload & Dimensions Compliance',
          body: 'Customers must declare accurate weight (kg) and dimensions prior to dispatch. Overloading beyond registered RC capacity may result in trip reassignment or surcharge per Admin-configured fleet tariffs.',
        },
        {
          heading: '3. Mandatory OTP Handover & Digital Proof of Delivery (POD)',
          body: 'Every shipment enforces separate SHA-256 verified 4-digit Pickup and Delivery OTPs, paired with parcel photography and receiver digital signature upon arrival.',
        },
        {
          heading: '4. Waiting Time & Multi-Stop Tariffs',
          body: 'Free loading/unloading grace window applies per trip (default 10 minutes), after which waiting charges accrue per minute alongside transparent multi-stop and toll fees.',
        },
      ]}
    />
  );
}
