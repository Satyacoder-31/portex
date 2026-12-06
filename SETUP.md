# PORTEX – Hyperlocal Logistics (PORTEX Cargo) & Marketplace (PORTEX TradeSquare)

## 1. Architecture Overview
PORTEX is a unified full-stack Next.js 16 (App Router) + TypeScript + Tailwind CSS platform divided into two dedicated customer pillars:
- **PORTEX Cargo — On-Demand Goods Transportation (`/deliver`)**: City-filtered 9 service classes (`TWO_WHEELER` to `EICHER_14FT`, `Packers & Home Shifting`, `Intercity Freight`, `Business Logistics`), real-time Ola Krutrim Maps location autocomplete, waypoint reordering, GPS detection, parcel quantity/fragile flags, dynamic server-side fare quoting (`/api/pricing/quote` with coupon expiry & usage-cap validation + versioned pricing), and Razorpay/Sandbox UPI checkout.
- **Business & Enterprise Freight Portal (`/business`, `/api/business`, `/api/enterprise/v1/bookings`, `/api/jobs/run-scheduled`)**: GST & billing management, warehouse docks, multi-user teams, bulk CSV shipment creation, recurring schedules (`DAILY`/`WEEKLY`/`MONTHLY`), downloadable expense CSV reports, and rate-limited REST API (`x-portex-api-key`).
- **Automated Driver Dispatch & Race-Safe Assignment (`/api/dispatch`)**: Matches online, on-duty, KYC-approved drivers while preserving active trips when going Offline; supports driver bank withdrawal requests (`POST /api/driver/withdraw`), pre-pickup trip cancellation, emergency SOS alerts, vehicle photo uploads, and SHA-256 OTP handovers.
- **Live Tracking & Telemetry (`/tracking/[deliveryId]`)**: Server-Sent Events (`/api/realtime/stream`) + Ola Maps route/GPS visualization, OTP cards for customers, cancellation fee enforcement, GST Tax Invoice, rating/feedback, and dispute filing.
- **Ola Krutrim Maps Explorer (`/maps`)**: Google Maps-style interactive interface using official Ola Maps APIs (`/api/olamaps/*`) for Places Nearby/Autocomplete/Details, Geocoding/Reverse-Geocoding, Multi-stop Directions & Route Optimizer, Traffic overlays, and Roads.
- **PORTEX TradeSquare — Marketplace & Buyer Protection (`/marketplace`, `/sell`, `/listings/[id]`)**: 8-step Seller wizard with `PENDING_APPROVAL` moderation gate, real backend `/api/orders` checkout with Escrow hold, Referral & Loyalty Rewards (`/api/referrals`), and self-service Account Deletion (`DELETE /api/auth/me`).
- **Enterprise Admin Control Panel (`/admin`)**: Protected by `ADMIN` role + 2FA (`918273` demo 2FA), providing KPIs & Vehicle GMV Analytics, **Live Dispatch Map** (Ola Maps interactive fleet assignment), Customer Management & Suspension, Driver/Seller KYC review, Vehicle Pricing Versioning, Driver Withdrawal approvals, Coupons, Service Areas, Audit Logs, and CSV exports.

---

## 2. Demo Credentials (Sandbox Environment)

| Role | Email | Password | 2FA / Notes | Portal |
| :--- | :--- | :--- | :--- | :--- |
| **Customer / Buyer** | `krishna.verma@example.com` | `password123` | Verified buyer | `/deliver`, `/marketplace`, `/dashboard` |
| **Driver Pilot (Tata Ace)** | `imran.driver@portexlogistics.in` | `password123` | Approved KYC | `/driver` |
| **Driver Pilot (2-Wheeler)** | `sanjay.bike@portexlogistics.in` | `password123` | Approved KYC | `/driver` |
| **Driver Pending KYC** | `vikram.fleet@portexlogistics.in` | `password123` | `PENDING_REVIEW` (Blocked until Admin approves) | `/driver` |
| **Marketplace Seller** | `priya.patel@patelhome.in` | `password123` | Approved Seller | `/sell`, `/dashboard` |
| **Enterprise Shipper** | `amit.sharma@sharmalogistics.in` | `password123` | B2B GST & API key `prtx_ent_demo_key_2026` | `/business`, `/deliver` |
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
