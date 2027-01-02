-- PORTEX Core PostgreSQL Schema for Supabase
-- Migration: 0001_init.sql
-- Designed to work seamlessly with:
--   1) src/lib/server/platformStore.ts (SUPABASE_REST mode via portex_platform_state)
--   2) Direct SQL / Supabase Table Editor / Realtime / Storage integrations

-- 1. Runtime state table used by platformStore.ts (SUPABASE_REST backend)
CREATE TABLE IF NOT EXISTS public.portex_platform_state (
  key TEXT PRIMARY KEY,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Normalized relational tables (full structured mirror & queryable backend)
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'BUYER',
  enabled_roles JSONB NOT NULL DEFAULT '["BUYER"]'::jsonb,
  avatar_url TEXT DEFAULT '',
  city TEXT DEFAULT 'Lucknow',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  token_version INTEGER NOT NULL DEFAULT 1,
  wallet_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  referral_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 1,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.sessions(user_id);

CREATE TABLE IF NOT EXISTS public.sellers (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  store_name TEXT NOT NULL,
  store_description TEXT,
  seller_type TEXT,
  badge_type TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  contact_phone TEXT,
  business_email TEXT,
  pan_number TEXT,
  gstin TEXT,
  identity_doc_type TEXT,
  identity_doc_number TEXT,
  bank_account_no TEXT,
  bank_ifsc TEXT,
  upi_id TEXT,
  shop_logo_url TEXT,
  profile_photo_url TEXT,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  review_notes TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  trust_score NUMERIC(5,2) DEFAULT 0,
  response_rate NUMERIC(5,2) DEFAULT 0,
  total_sales_count INTEGER NOT NULL DEFAULT 0,
  total_revenue NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.drivers (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  avatar_url TEXT,
  preferred_area TEXT,
  emergency_contact TEXT,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  is_on_duty BOOLEAN NOT NULL DEFAULT FALSE,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  current_heading DOUBLE PRECISION DEFAULT 0,
  current_speed_kmph DOUBLE PRECISION DEFAULT 0,
  rating NUMERIC(4,2) NOT NULL DEFAULT 5.0,
  total_trips INTEGER NOT NULL DEFAULT 0,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  aadhaar_masked TEXT,
  pan_number TEXT,
  driving_license TEXT,
  bank_account_no TEXT,
  bank_ifsc TEXT,
  active_vehicle_id TEXT,
  vehicle_type TEXT,
  vehicle_model TEXT,
  vehicle_reg_number TEXT,
  max_payload_kg NUMERIC(10,2) DEFAULT 0,
  rc_number TEXT,
  insurance_number TEXT,
  fitness_cert_no TEXT,
  pollution_cert_no TEXT,
  total_earnings NUMERIC(14,2) NOT NULL DEFAULT 0,
  incentives_earned NUMERIC(14,2) NOT NULL DEFAULT 0,
  commission_paid NUMERIC(14,2) NOT NULL DEFAULT 0,
  approved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.driver_vehicles (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  vehicle_model TEXT NOT NULL,
  reg_number TEXT NOT NULL,
  max_payload_kg NUMERIC(10,2) NOT NULL DEFAULT 0,
  dimensions_label TEXT,
  rc_number TEXT,
  insurance_number TEXT,
  fitness_cert_no TEXT,
  pollution_cert_no TEXT,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_driver_vehicles_driver_id ON public.driver_vehicles(driver_id);

CREATE TABLE IF NOT EXISTS public.kyc_documents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  doc_number TEXT,
  file_url TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_kyc_documents_user_id ON public.kyc_documents(user_id);

CREATE TABLE IF NOT EXISTS public.listings (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  seller_phone TEXT,
  seller_avatar TEXT,
  seller_rating NUMERIC(4,2),
  seller_is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  price NUMERIC(14,2) NOT NULL,
  original_price NUMERIC(14,2),
  condition TEXT,
  category TEXT NOT NULL,
  sub_category TEXT,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  location JSONB,
  weight_kg NUMERIC(10,2) DEFAULT 1,
  dimensions TEXT,
  eligible_for_delivery BOOLEAN NOT NULL DEFAULT TRUE,
  recommended_vehicle TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  verification_status TEXT NOT NULL DEFAULT 'PENDING',
  moderation_reason TEXT,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_listings_seller_id ON public.listings(seller_id);
CREATE INDEX IF NOT EXISTS idx_listings_status ON public.listings(verification_status, status);

CREATE TABLE IF NOT EXISTS public.deliveries (
  id TEXT PRIMARY KEY,
  tracking_number TEXT UNIQUE NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  driver_id TEXT,
  driver_name TEXT,
  driver_vehicle_id TEXT,
  vehicle_type TEXT NOT NULL,
  vehicle_name TEXT,
  status TEXT NOT NULL,
  pickup JSONB NOT NULL,
  drop_location JSONB NOT NULL,
  stops JSONB,
  package_type TEXT,
  package_category TEXT,
  package_quantity INTEGER DEFAULT 1,
  package_weight_kg NUMERIC(10,2) DEFAULT 1,
  dimensions TEXT,
  distance_km NUMERIC(10,2) DEFAULT 0,
  duration_mins INTEGER DEFAULT 0,
  pricing JSONB NOT NULL,
  pricing_version TEXT,
  payment_id TEXT,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'PENDING',
  cancellation_fee NUMERIC(12,2) DEFAULT 0,
  cancellation_reason TEXT,
  cancelled_by_role TEXT,
  route_source TEXT,
  otps JSONB,
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  pod JSONB,
  shipment_items JSONB,
  special_instructions TEXT,
  is_fragile BOOLEAN NOT NULL DEFAULT FALSE,
  need_loading_helper BOOLEAN NOT NULL DEFAULT FALSE,
  dispatch_attempts INTEGER NOT NULL DEFAULT 0,
  dispatch_radius_km NUMERIC(10,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_deliveries_customer_id ON public.deliveries(customer_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_driver_id ON public.deliveries(driver_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_status ON public.deliveries(status);

CREATE TABLE IF NOT EXISTS public.dispatch_offers (
  id TEXT PRIMARY KEY,
  delivery_id TEXT NOT NULL,
  driver_id TEXT NOT NULL,
  driver_name TEXT,
  status TEXT NOT NULL,
  offered_fare NUMERIC(12,2) NOT NULL DEFAULT 0,
  distance_km NUMERIC(10,2) NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dispatch_offers_delivery_id ON public.dispatch_offers(delivery_id);
CREATE INDEX IF NOT EXISTS idx_dispatch_offers_driver_id ON public.dispatch_offers(driver_id);

CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL,
  listing_id TEXT NOT NULL,
  listing_title TEXT,
  listing_image TEXT,
  buyer_id TEXT NOT NULL,
  buyer_name TEXT,
  seller_id TEXT NOT NULL,
  seller_name TEXT,
  delivery_id TEXT,
  fulfillment_mode TEXT NOT NULL,
  product_price NUMERIC(14,2) NOT NULL,
  delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  platform_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14,2) NOT NULL,
  payment_id TEXT,
  payment_method TEXT NOT NULL,
  payment_status TEXT,
  escrow_status TEXT NOT NULL,
  provider_transfer_ref TEXT,
  dispute_window_ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_order_id TEXT,
  provider_payment_id TEXT,
  method TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL,
  idempotency_key TEXT,
  webhook_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id TEXT PRIMARY KEY,
  participant1_id TEXT NOT NULL,
  participant1_name TEXT,
  participant1_role TEXT,
  participant1_avatar TEXT,
  participant2_id TEXT NOT NULL,
  participant2_name TEXT,
  participant2_role TEXT,
  participant2_avatar TEXT,
  listing_id TEXT,
  listing_title TEXT,
  listing_image TEXT,
  listing_price NUMERIC(14,2),
  last_message TEXT DEFAULT '',
  last_active_by TEXT,
  unread_by JSONB NOT NULL DEFAULT '{}'::jsonb,
  unlocked_by_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  activity_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  content TEXT NOT NULL,
  message_category TEXT,
  image_url TEXT,
  offer_amount NUMERIC(14,2),
  offer_status TEXT,
  is_auto_reply BOOLEAN NOT NULL DEFAULT FALSE,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON public.messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'IN_APP',
  type TEXT NOT NULL,
  conversation_id TEXT,
  dedupe_key TEXT,
  action_url TEXT,
  provider_status TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  type TEXT NOT NULL,
  description TEXT,
  balance_after NUMERIC(14,2) NOT NULL DEFAULT 0,
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.withdrawal_requests (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL,
  driver_name TEXT,
  amount NUMERIC(14,2) NOT NULL,
  bank_account_no TEXT,
  bank_ifsc TEXT,
  status TEXT NOT NULL,
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id TEXT PRIMARY KEY,
  ref_code TEXT,
  user_id TEXT,
  name TEXT,
  email TEXT,
  phone TEXT,
  category TEXT,
  subject TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  admin_name TEXT NOT NULL,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.verification_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT,
  admin_name TEXT,
  target_type TEXT,
  target_id TEXT,
  target_user_id TEXT,
  decision TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vehicle_categories (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS public.service_areas (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS public.coupons (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS public.business_accounts (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS public.addresses (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS public.platform_settings (
  key TEXT PRIMARY KEY,
  value JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Explicit grants & Row Level Security (RLS) on all public tables.
--    Server-side service_role gets full access (and bypasses RLS); anon/public clients have zero direct access.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;

-- 4. Enable Supabase Realtime on live dispatch, messaging, and notification tables
DO $$
DECLARE
  t TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOR t IN SELECT unnest(ARRAY['deliveries','dispatch_offers','conversations','messages','notifications'])
    LOOP
      BEGIN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', t);
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
    END LOOP;
  END IF;
END $$;

-- 5. Storage Buckets (public media + private KYC/PoD/invoices)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('portex-public', 'portex-public', TRUE, 10485760, ARRAY['image/jpeg','image/png','image/webp','image/gif']),
  ('portex-private', 'portex-private', FALSE, 15728640, ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Allow public read ONLY on portex-public bucket objects (writes go through server service_role)
DROP POLICY IF EXISTS "Public read portex-public" ON storage.objects;
CREATE POLICY "Public read portex-public"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'portex-public');
