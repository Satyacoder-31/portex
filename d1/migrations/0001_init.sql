-- PORTEX Core Relational Schema for Cloudflare D1 (SQLite)
-- Migration: 0001_init.sql

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'BUYER',
  enabled_roles_json TEXT NOT NULL DEFAULT '["BUYER"]',
  avatar_url TEXT DEFAULT '',
  city TEXT DEFAULT 'Lucknow',
  is_verified INTEGER NOT NULL DEFAULT 0,
  is_suspended INTEGER NOT NULL DEFAULT 0,
  token_version INTEGER NOT NULL DEFAULT 1,
  wallet_balance REAL NOT NULL DEFAULT 0,
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  referral_code TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  token_version INTEGER NOT NULL,
  revoked_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS sellers (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  store_name TEXT NOT NULL,
  address TEXT,
  pan_number TEXT,
  gstin TEXT,
  bank_account_no TEXT,
  bank_ifsc TEXT,
  upi_id TEXT,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  review_notes TEXT,
  total_revenue REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drivers (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  is_online INTEGER NOT NULL DEFAULT 0,
  is_on_duty INTEGER NOT NULL DEFAULT 0,
  current_lat REAL,
  current_lng REAL,
  current_heading REAL DEFAULT 0,
  current_speed_kmph REAL DEFAULT 0,
  rating REAL NOT NULL DEFAULT 5.0,
  total_trips INTEGER NOT NULL DEFAULT 0,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  active_vehicle_id TEXT,
  vehicle_type TEXT,
  vehicle_model TEXT,
  vehicle_reg_number TEXT,
  max_payload_kg REAL DEFAULT 0,
  total_earnings REAL NOT NULL DEFAULT 0,
  incentives_earned REAL NOT NULL DEFAULT 0,
  commission_paid REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS driver_vehicles (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  vehicle_model TEXT NOT NULL,
  reg_number TEXT NOT NULL,
  max_payload_kg REAL NOT NULL,
  max_length_cm REAL,
  max_width_cm REAL,
  max_height_cm REAL,
  dimensions_label TEXT,
  rc_number TEXT,
  insurance_number TEXT,
  fitness_cert_no TEXT,
  pollution_cert_no TEXT,
  kyc_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_driver_vehicles_driver ON driver_vehicles(driver_id);

CREATE TABLE IF NOT EXISTS kyc_documents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  doc_number TEXT,
  file_key TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  review_notes TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kyc_docs_user ON kyc_documents(user_id);

CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  price REAL NOT NULL,
  original_price REAL,
  condition TEXT,
  category TEXT NOT NULL,
  sub_category TEXT,
  images_json TEXT NOT NULL DEFAULT '[]',
  location_json TEXT,
  weight_kg REAL DEFAULT 1,
  dimensions TEXT,
  eligible_for_delivery INTEGER NOT NULL DEFAULT 1,
  recommended_vehicle TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  verification_status TEXT NOT NULL DEFAULT 'PENDING',
  moderation_reason TEXT,
  is_featured INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings(seller_id);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(verification_status, status);

CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  tracking_number TEXT UNIQUE NOT NULL,
  customer_id TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  driver_id TEXT,
  driver_name TEXT,
  driver_vehicle_id TEXT,
  vehicle_type TEXT NOT NULL,
  vehicle_name TEXT,
  status TEXT NOT NULL,
  pickup_json TEXT NOT NULL,
  drop_json TEXT NOT NULL,
  package_type TEXT,
  package_weight_kg REAL DEFAULT 1,
  distance_km REAL DEFAULT 0,
  duration_mins INTEGER DEFAULT 0,
  pricing_json TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'PENDING',
  cancellation_reason TEXT,
  cancelled_by_role TEXT,
  linked_order_id TEXT,
  pickup_otp_hash TEXT,
  delivery_otp_hash TEXT,
  pickup_verified_at TEXT,
  delivery_verified_at TEXT,
  timeline_json TEXT NOT NULL DEFAULT '[]',
  pod_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deliveries_customer ON deliveries(customer_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_driver ON deliveries(driver_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(status);

CREATE TABLE IF NOT EXISTS dispatch_offers (
  id TEXT PRIMARY KEY,
  delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  driver_id TEXT NOT NULL,
  status TEXT NOT NULL,
  offered_fare REAL NOT NULL DEFAULT 0,
  distance_km REAL NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  responded_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_offers_delivery ON dispatch_offers(delivery_id);
CREATE INDEX IF NOT EXISTS idx_offers_driver ON dispatch_offers(driver_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL,
  listing_id TEXT NOT NULL,
  buyer_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  delivery_id TEXT,
  fulfillment_mode TEXT NOT NULL,
  product_price REAL NOT NULL,
  delivery_fee REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL,
  payment_method TEXT NOT NULL,
  escrow_status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  participant1_id TEXT NOT NULL,
  participant2_id TEXT NOT NULL,
  listing_id TEXT,
  delivery_id TEXT,
  last_message TEXT DEFAULT '',
  agreed_price REAL,
  unread_by_json TEXT NOT NULL DEFAULT '{}',
  unlocked_by_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  content TEXT NOT NULL,
  image_url TEXT,
  offer_amount REAL,
  offer_status TEXT,
  is_auto_reply INTEGER NOT NULL DEFAULT 0,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'IN_APP',
  type TEXT NOT NULL,
  conversation_id TEXT,
  dedupe_key TEXT,
  action_url TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  amount REAL NOT NULL,
  type TEXT NOT NULL,
  description TEXT,
  balance_after REAL NOT NULL,
  reference_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_order_id TEXT,
  method TEXT NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  admin_name TEXT NOT NULL,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL
);

-- Generic snapshot table for seamless transitional migration from Firebase RTDB / JSON store
CREATE TABLE IF NOT EXISTS app_state_snapshots (
  key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
