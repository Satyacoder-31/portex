import MapsExploreWorkspace from '@/components/maps/MapsExploreWorkspace';

export const metadata = {
  title: 'PORTEX Maps — Ola Krutrim Maps Exploration, Navigation & Discovery',
  description:
    'Interactive Google Maps-style Ola Krutrim Maps interface with live GPS, nearby businesses, multi-stop route optimization, traffic overlays, and geofencing.',
};

export default function MapsPage() {
  return <MapsExploreWorkspace />;
}
