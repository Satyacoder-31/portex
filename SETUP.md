# PORTEX – Hyperlocal Logistics (Porter Engine) & Marketplace Platform

## 1. Architecture Overview
PORTEX is a unified full-stack Next.js 16 (App Router) + TypeScript + Tailwind CSS platform combining:
- **On-Demand Porter Goods Transportation (`/deliver`)**: Multi-stop address search & GPS detection via Ola Krutrim Maps, 7 configurable vehicle categories (`TWO_WHEELER` to `EICHER_14FT`), dynamic server-side fare quoting (`/api/pricing/quote`), scheduled or immediate pickups, parcel photos, promo codes, and Razorpay/Sandbox UPI checkout.
- **Automated Driver Dispatch & Race-Safe Assignment (`/api/dispatch`)**: Matches online, on-duty, KYC-approved drivers by vehicle compatibility, payload capacity, active load limit, and Haversine radius (auto-expanding radius up to 30 km). Uses atomic claims so concurrent drivers cannot claim the same booking.
- **End-to-End Driver Terminal (`/driver`)**: Pending KYC verification gate, Dispatch Radar (`Accept` / `Reject`), SHA-256 Pickup & Delivery OTP verification (max 5 attempts, 24h expiry, zero plaintext OTP exposure to drivers), live GPS telemetry streaming (`POST /api/deliveries/[id]/telemetry`), canvas Digital Signature & POD photo capture, and settlement ledger.
- **Live Tracking & Telemetry (`/tracking/[deliveryId]`)**: Server-Sent Events (`/api/realtime/stream`) + Ola Maps route/GPS visualization, OTP cards for customers, expandable dispatch retry, cancellation, GST Tax Invoice, rating/feedback, and dispute filing.
- **Ola Krutrim Maps Explorer (`/maps`)**: Google Maps-style interactive interface using official Ola Maps APIs (`/api/olamaps/*`) for Places Nearby/Autocomplete/Details, Geocoding/Reverse-Geocoding, Multi-stop Directions & Route Optimizer, Traffic congestion overlays, Roads (`snapToRoad`, `nearestRoads`, `speedLimits`, `elevation`), Driver Mode telemetry, geofences, and browser geolocation permission handling.
- **Marketplace & Buyer Protection Checkout (`/marketplace`, `/sell`, `/listings/[id]`)**: 8-step Seller wizard with auto-saved drafts (`PENDING_APPROVAL` moderation gate), real backend `/api/orders` checkout with Escrow hold (`HELD_IN_PROVIDER_SETTLEMENT`), and automatic Porter logistics booking.
- **Enterprise Admin Control Panel (`/admin`)**: Protected by `ADMIN` role + 2FA (`918273` demo 2FA), providing KPIs, Driver/Seller KYC document review, Vehicle Pricing Engine CRUD, Manual Dispatch/Reassignment Console, Marketplace moderation, Financial payouts/refunds & **CSV exports**, Coupons, Service Areas, Audit Logs, and Integrations status.

---

## 2. Demo Credentials (Sandbox Environment)

| Role | Email | Password | 2FA / Notes | Portal |
| :--- | :--- | :--- | :--- | :--- |
| **Customer / Buyer** | `krishna.verma@example.com` | `password123` | Verified buyer | `/deliver`, `/marketplace`, `/dashboard` |
| **Driver Pilot (Tata Ace)** | `imran.driver@portexlogistics.in` | `password123` | Approved KYC | `/driver` |
| **Driver Pilot (2-Wheeler)** | `sanjay.bike@portexlogistics.in` | `password123` | Approved KYC | `/driver` |
| **Driver Pending KYC** | `vikram.fleet@portexlogistics.in` | `password123` | `PENDING_REVIEW` (Blocked until Admin approves) | `/driver` |
| **Marketplace Seller** | `priya.patel@patelhome.in` | `password123` | Approved Seller | `/sell`, `/dashboard` |
| **Enterprise Shipper** | `amit.sharma@sharmalogistics.in` | `password123` | B2B GST account | `/deliver` |
| **Operations Admin** | `admin@portexlogistics.in` | `admin123` | **2FA Code: `918273`** | `/admin` |

> **Sandbox OTPs**: When `TWILIO_ACCOUNT_SID` / `MSG91_AUTH_KEY` / `RESEND_API_KEY` are not configured, `/api/auth/otp` and `/api/auth/forgot-password` operate in transparent `SANDBOX_MODE` and preview generated codes directly in the API response/UI.

---

## 3. Environment Variables (`.env.local` / Vercel)

```env
# Primary Mapping Provider (Required)
OLA_MAPS_API_KEY=your_ola_api_key
OLA_MAPS_CLIENT_ID=your_ola_client_id
OLA_MAPS_CLIENT_SECRET=your_ola_client_secret

# Database (PostgreSQL + Prisma 7; falls back to transactional relational store if omitted)
DATABASE_URL=postgresql://user:password@localhost:5432/portex

# Auth Signing Secret
PORTEX_AUTH_SECRET=replace_with_long_random_hex_secret

# Razorpay Payments & Webhooks (Runs in Sandbox Mode if omitted)
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...

# Optional Providers (Google OAuth, SMS, Email, Storage)
GOOGLE_CLIENT_ID=...
TWILIO_ACCOUNT_SID=...
RESEND_API_KEY=...
CLOUDINARY_URL=...
```

---

## 4. Database Setup (PostgreSQL + Prisma 7)

```bash
npm install
npx prisma generate
npx prisma db push      # Requires reachable PostgreSQL DATABASE_URL
npm run db:seed         # Seeds demo users, 7 vehicles, service areas, plans & coupons
```

When `DATABASE_URL` is not configured, PORTEX persists state via `src/lib/server/platformStore.ts` in `.portex-db/platform-db.json` (or `os.tmpdir()` in serverless environments) and reports exact active storage mode in `GET /api/health`.

---

## 5. Verification Commands

```bash
npx tsc --noEmit    # TypeScript strict validation
npm test            # Runs unit + integration + race-condition E2E tests (tests/portex.e2e.test.ts)
npm run build       # Production Next.js 16 Turbopack build
```
