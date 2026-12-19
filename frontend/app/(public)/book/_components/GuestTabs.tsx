import React from 'react';
import { RadioCards } from '../../../../components/ui/RadioCards';

export type Service = {
  id: string;
  name: string;
  price: string;
  durationMinutes: number;
  variantName?: string | null;
};

export type GuestSelection = {
  guestIndex: number;
  services: Service[];
};

type GuestTabsProps = {
  partySize: number;
  activeGuestIndex: number;
  setActiveGuestIndex: (idx: number) => void;
  guests?: GuestSelection[];
  guestStatuses?: Record<number, boolean>;
};

export function GuestTabs({
  partySize,
  activeGuestIndex,
  setActiveGuestIndex,
  guests,
  guestStatuses = {},
}: GuestTabsProps) {
  if (partySize <= 1) return null;

  const options = Array.from({ length: partySize }).map((_, i) => {
    const guestIndex = i + 1;
    const guest = guests?.find((g) => g.guestIndex === guestIndex);
    const servicesCount = guest ? guest.services.length : guestStatuses[guestIndex] ? 1 : 0;
    const totalPrice =
      guest?.services.reduce((sum, s) => sum + parseFloat(s.price || '0'), 0) || 0;

    return {
      value: String(guestIndex),
      label: `Guest ${guestIndex}`,
      description:
        servicesCount > 0
          ? `${servicesCount} ${servicesCount === 1 ? 'service' : 'services'}`
          : 'No services chosen',
      meta: `$${totalPrice}`,
    };
  });

  return (
    <RadioCards
      aria-label="Guest selection"
      options={options}
      value={String(activeGuestIndex)}
      onValueChange={(next) => setActiveGuestIndex(Number(next))}
      className="mb-6"
    />
  );
}
