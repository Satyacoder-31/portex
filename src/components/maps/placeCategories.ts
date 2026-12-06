export interface CategoryChipItem {
  id: string;
  label: string;
  group:
    | 'Food & Restaurants'
    | 'Shopping'
    | 'Healthcare'
    | 'Transportation'
    | 'Financial'
    | 'Education'
    | 'Other Services';
  olaType?: string;
  searchQuery: string;
  color: string;
}

export const PLACE_CATEGORY_CHIPS: CategoryChipItem[] = [
  // Food and Restaurants
  { id: 'restaurant', label: 'Restaurants', group: 'Food & Restaurants', olaType: 'restaurant', searchQuery: 'restaurants', color: '#f97316' },
  { id: 'cafe', label: 'Cafes', group: 'Food & Restaurants', olaType: 'cafe', searchQuery: 'cafes coffee', color: '#ea580c' },
  { id: 'bakery', label: 'Bakeries', group: 'Food & Restaurants', olaType: 'bakery', searchQuery: 'bakery cake shop', color: '#4f46e5' },
  { id: 'fast_food', label: 'Fast Food', group: 'Food & Restaurants', searchQuery: 'fast food', color: '#fb923c' },
  { id: 'street_food', label: 'Street Food', group: 'Food & Restaurants', searchQuery: 'street food chaat', color: '#38bdf8' },
  { id: 'dining', label: 'Hotels & Dining', group: 'Food & Restaurants', searchQuery: 'hotels and dining', color: '#4f46e5' },

  // Shopping
  { id: 'shopping_mall', label: 'Shopping Malls', group: 'Shopping', olaType: 'shopping_mall', searchQuery: 'shopping mall', color: '#ec4899' },
  { id: 'supermarket', label: 'Supermarkets', group: 'Shopping', olaType: 'supermarket', searchQuery: 'supermarket', color: '#db2777' },
  { id: 'grocery', label: 'Grocery Stores', group: 'Shopping', searchQuery: 'grocery store kirana', color: '#e11d48' },
  { id: 'clothing', label: 'Clothing Stores', group: 'Shopping', olaType: 'clothing_store', searchQuery: 'clothing store apparel', color: '#f43f5e' },
  { id: 'electronics', label: 'Electronics Shops', group: 'Shopping', olaType: 'electronics_store', searchQuery: 'electronics mobile shop', color: '#c026d3' },
  { id: 'hardware', label: 'Hardware Shops', group: 'Shopping', olaType: 'hardware_store', searchQuery: 'hardware store', color: '#9333ea' },
  { id: 'wholesale', label: 'Wholesale Markets', group: 'Shopping', searchQuery: 'wholesale market mandi', color: '#7c3aed' },

  // Healthcare
  { id: 'hospital', label: 'Hospitals', group: 'Healthcare', olaType: 'hospital', searchQuery: 'hospital', color: '#ef4444' },
  { id: 'clinic', label: 'Clinics', group: 'Healthcare', olaType: 'doctor', searchQuery: 'clinic doctor', color: '#dc2626' },
  { id: 'pharmacy', label: 'Medical Stores', group: 'Healthcare', olaType: 'pharmacy', searchQuery: 'pharmacy medical store', color: '#e11d48' },
  { id: 'diagnostic', label: 'Diagnostic Centres', group: 'Healthcare', searchQuery: 'diagnostic pathology lab', color: '#b91c1c' },
  { id: 'dental', label: 'Dental Clinics', group: 'Healthcare', olaType: 'dentist', searchQuery: 'dental clinic', color: '#f87171' },

  // Transportation
  { id: 'petrol_pump', label: 'Petrol Pumps', group: 'Transportation', olaType: 'gas_station', searchQuery: 'petrol pump fuel station', color: '#10b981' },
  { id: 'ev_charging', label: 'EV Charging', group: 'Transportation', searchQuery: 'ev charging station', color: '#059669' },
  { id: 'bus_stop', label: 'Bus Stops', group: 'Transportation', olaType: 'bus_station', searchQuery: 'bus stop terminal', color: '#14b8a6' },
  { id: 'railway', label: 'Railway Stations', group: 'Transportation', olaType: 'train_station', searchQuery: 'railway station metro', color: '#0d9488' },
  { id: 'airport', label: 'Airports', group: 'Transportation', olaType: 'airport', searchQuery: 'airport', color: '#0284c7' },
  { id: 'parking', label: 'Parking Areas', group: 'Transportation', olaType: 'parking', searchQuery: 'parking area', color: '#0369a1' },

  // Financial
  { id: 'bank', label: 'Banks', group: 'Financial', olaType: 'bank', searchQuery: 'bank branch', color: '#3b82f6' },
  { id: 'atm', label: 'ATMs', group: 'Financial', olaType: 'atm', searchQuery: 'atm', color: '#2563eb' },
  { id: 'finance', label: 'Financial Institutions', group: 'Financial', searchQuery: 'financial services insurance', color: '#1d4ed8' },

  // Education
  { id: 'school', label: 'Schools', group: 'Education', olaType: 'school', searchQuery: 'school', color: '#8b5cf6' },
  { id: 'college', label: 'Colleges', group: 'Education', searchQuery: 'college', color: '#7c3aed' },
  { id: 'university', label: 'Universities', group: 'Education', olaType: 'university', searchQuery: 'university', color: '#6d28d9' },
  { id: 'coaching', label: 'Coaching Classes', group: 'Education', searchQuery: 'coaching institute', color: '#a855f7' },
  { id: 'library', label: 'Libraries', group: 'Education', olaType: 'library', searchQuery: 'library', color: '#9333ea' },

  // Other Services
  { id: 'salon', label: 'Salons', group: 'Other Services', olaType: 'beauty_salon', searchQuery: 'salon parlor', color: '#ec4899' },
  { id: 'gym', label: 'Gyms', group: 'Other Services', olaType: 'gym', searchQuery: 'gym fitness', color: '#14b8a6' },
  { id: 'repair', label: 'Repair Shops', group: 'Other Services', olaType: 'car_repair', searchQuery: 'repair shop service center', color: '#64748b' },
  { id: 'govt', label: 'Government Offices', group: 'Other Services', olaType: 'local_government_office', searchQuery: 'government office', color: '#475569' },
  { id: 'police', label: 'Police Stations', group: 'Other Services', olaType: 'police', searchQuery: 'police station', color: '#1e40af' },
  { id: 'post_office', label: 'Post Offices', group: 'Other Services', olaType: 'post_office', searchQuery: 'post office', color: '#dc2626' },
  { id: 'lodging', label: 'Hotels', group: 'Other Services', olaType: 'lodging', searchQuery: 'hotel resort', color: '#eab308' },
  { id: 'tourist', label: 'Tourist Attractions', group: 'Other Services', olaType: 'tourist_attraction', searchQuery: 'tourist attraction heritage monument', color: '#06b6d4' },
];

export const QUICK_EXPLORE_IDS = [
  'restaurant',
  'shopping_mall',
  'hospital',
  'lodging',
  'petrol_pump',
  'atm',
  'pharmacy',
  'school',
  'govt',
  'tourist',
];
