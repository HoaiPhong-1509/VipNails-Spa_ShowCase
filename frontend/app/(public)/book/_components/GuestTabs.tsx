import React from 'react';

type GuestTabsProps = {
  partySize: number;
  activeGuestIndex: number;
  setActiveGuestIndex: (idx: number) => void;
  guestStatuses: Record<number, boolean>; // true if guest has >= 1 service
};

export function GuestTabs({ partySize, activeGuestIndex, setActiveGuestIndex, guestStatuses }: GuestTabsProps) {
  if (partySize <= 1) return null;

  return (
    <div role="tablist" aria-label="Guest selection" className="flex overflow-x-auto gap-2 p-1.5 mb-6 bg-m3-surface-container rounded-2xl no-scrollbar min-w-0 w-full">
      {Array.from({ length: partySize }).map((_, i) => {
        const guestIndex = i + 1;
        const isActive = activeGuestIndex === guestIndex;
        const hasServices = guestStatuses[guestIndex];

        return (
          <button
            type="button"
            role="tab"
            key={guestIndex}
            onClick={() => setActiveGuestIndex(guestIndex)}
            aria-selected={isActive}
            className={`
              relative flex items-center justify-center px-4 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap
              ${isActive 
                ? 'bg-primary text-white' 
                : 'text-muted hover:text-foreground hover:bg-white/60'}
            `}
          >
            Guest {guestIndex}
            {hasServices && (
              <span className={`ml-2 w-2 h-2 rounded-full inline-block ${isActive ? 'bg-white' : 'bg-success'}`}></span>
            )}
            {!hasServices && (
              <span className={`ml-2 w-2 h-2 rounded-full inline-block ${isActive ? 'bg-white/40' : 'bg-muted/30'}`}></span>
            )}
          </button>
        );
      })}
    </div>
  );
}
