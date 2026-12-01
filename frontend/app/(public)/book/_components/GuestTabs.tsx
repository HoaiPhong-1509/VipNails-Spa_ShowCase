import React from 'react';
import { Check } from 'lucide-react';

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

  const guestsData = Array.from({ length: partySize }).map((_, i) => {
    const guestIndex = i + 1;
    const guest = guests?.find((g) => g.guestIndex === guestIndex);
    const servicesCount = guest ? guest.services.length : guestStatuses[guestIndex] ? 1 : 0;
    const totalPrice = guest?.services.reduce((sum, s) => sum + parseFloat(s.price || '0'), 0) || 0;
    const hasServices = servicesCount > 0;
    return {
      guestIndex,
      servicesCount,
      totalPrice,
      hasServices,
    };
  });

  return (
    <div
      role="tablist"
      aria-label="Guest selection"
      className={`grid gap-3 mb-6 animate-in fade-in duration-200 ${
        partySize === 2
          ? 'grid-cols-1 sm:grid-cols-2'
          : partySize === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
      }`}
    >
      {guestsData.map((g) => {
        const isActive = activeGuestIndex === g.guestIndex;

        if (isActive) {
          return (
            <button
              type="button"
              role="tab"
              key={g.guestIndex}
              onClick={() => setActiveGuestIndex(g.guestIndex)}
              aria-selected={true}
              className="relative flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#B45309] hover:bg-[#92400E] text-white shadow-sm border-2 border-[#B45309] transition-all text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-full bg-white text-[#B45309] font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                  {g.guestIndex}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-bold text-white">Guest {g.guestIndex}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/20 text-white">
                      Editing
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-100/90 truncate mt-0.5">
                    {g.servicesCount > 0
                      ? `${g.servicesCount} ${g.servicesCount === 1 ? 'service' : 'services'}`
                      : 'Choose services below'}
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                {g.servicesCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-white bg-white/20 px-2.5 py-1 rounded-md border border-white/30 whitespace-nowrap">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                    <span>${g.totalPrice}</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-white/80 bg-white/15 px-2 py-0.5 rounded">
                    0 chosen
                  </span>
                )}
              </div>
            </button>
          );
        }

        // Inactive Tab
        return (
          <button
            type="button"
            role="tab"
            key={g.guestIndex}
            onClick={() => setActiveGuestIndex(g.guestIndex)}
            aria-selected={false}
            className={`relative flex items-center justify-between gap-3 p-3.5 rounded-xl transition-all text-left cursor-pointer border-2 bg-white hover:bg-[#FAF6F0] text-[#261C19] border-[#E6DDD2] hover:border-[#B45309]/50 shadow-xs`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                  g.hasServices
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-[#FAF6F0] text-[#786C65]'
                }`}
              >
                {g.hasServices ? <Check className="w-4 h-4 stroke-[3]" /> : g.guestIndex}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#261C19]">
                  Guest {g.guestIndex}
                </div>
                <p className="text-[11px] text-[#786C65] truncate mt-0.5">
                  {g.hasServices
                    ? `${g.servicesCount} ${g.servicesCount === 1 ? 'service' : 'services'}`
                    : 'No services chosen'}
                </p>
              </div>
            </div>

            <div className="shrink-0">
              {g.hasServices && (
                <span className="text-xs font-bold text-[#261C19] tabular-nums">
                  ${g.totalPrice}
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
