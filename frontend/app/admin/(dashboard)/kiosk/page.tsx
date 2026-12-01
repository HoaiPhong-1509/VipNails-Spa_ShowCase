import { KioskAdmin } from '@/components/admin/KioskAdmin';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kiosk Management | VIP Nails & Spa',
};

export default function AdminKioskPage() {
  return <KioskAdmin />;
}
