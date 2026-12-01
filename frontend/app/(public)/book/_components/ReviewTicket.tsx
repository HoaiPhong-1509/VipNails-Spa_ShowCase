import React from 'react';
import { parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { Calendar, User, ListChecks, FileText, Edit2 } from 'lucide-react';

type Service = {
  id: string;
  name: string;
  price: string;
  durationMinutes: number;
  variantName?: string | null;
};

type GuestSelection = {
  guestIndex: number;
  services: Service[];
};

type ReviewTicketProps = {
  guests: GuestSelection[];
  partySize: number;
  selectedSlotUtc: string | null;
  customerName: string;
  customerPhone: string;
  notes: string;
  totalPrice: number;
  maxDuration: number;
  timezone?: string;
  onEditStep: (step: number) => void;
};

export function ReviewTicket({
  guests,
  partySize,
  selectedSlotUtc,
  customerName,
  customerPhone,
  notes,
  totalPrice,
  maxDuration,
  timezone = 'America/New_York',
  onEditStep
}: ReviewTicketProps) {
  const isSingleGuest = partySize === 1;

  return (
    <div className="w-full">
      <div className="pb-5 mb-6 border-b border-[#E6DDD2]">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#B45309] mb-1.5">
          Step 4 of 4
        </div>
        <h2 className="text-2xl sm:text-3xl font-sans font-bold text-[#261C19] tracking-tight leading-tight">
          Review Appointment
        </h2>
      </div>

      <div className="bg-white border border-[#E6DDD2] rounded-lg divide-y divide-[#EFEAE2]">
        {/* Date & Time + Contact Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#EFEAE2]">
          <div className="p-4 sm:p-5">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-semibold text-[#786C65] uppercase tracking-wider flex items-center gap-1.5">
                <Calendar size={13} className="text-[#B45309]" />
                Date & Time
              </span>
              <button
                type="button"
                onClick={() => onEditStep(2)}
                className="text-xs font-semibold text-[#382A25] hover:text-[#B45309] hover:underline flex items-center gap-1 cursor-pointer"
                aria-label="Edit Date and Time"
              >
                <Edit2 size={11} /> Edit
              </button>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <p className="font-semibold text-base sm:text-lg text-[#261C19] leading-tight">
                  {selectedSlotUtc ? formatInTimeZone(parseISO(selectedSlotUtc), timezone, 'h:mm a') : 'Not selected'}
                </p>
                <p className="text-xs sm:text-sm text-[#786C65] mt-0.5">
                  {selectedSlotUtc ? formatInTimeZone(parseISO(selectedSlotUtc), timezone, 'EEE, MMM d, yyyy') : ''}
                </p>
              </div>
              <span className="text-xs font-medium text-[#382A25] bg-[#FAF6F0] border border-[#E6DDD2] px-2 py-0.5 rounded shrink-0">
                {partySize} {partySize > 1 ? 'Guests' : 'Guest'}
              </span>
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-semibold text-[#786C65] uppercase tracking-wider flex items-center gap-1.5">
                <User size={13} className="text-[#B45309]" />
                Contact Details
              </span>
              <button
                type="button"
                onClick={() => onEditStep(3)}
                className="text-xs font-semibold text-[#382A25] hover:text-[#B45309] hover:underline flex items-center gap-1 cursor-pointer"
                aria-label="Edit Contact Details"
              >
                <Edit2 size={11} /> Edit
              </button>
            </div>
            <p className="font-semibold text-sm sm:text-base text-[#261C19] truncate leading-tight">
              {customerName || 'No name provided'}
            </p>
            <p className="text-xs sm:text-sm text-[#786C65] mt-0.5">
              {customerPhone || 'No phone provided'}
            </p>
          </div>
        </div>

        {/* Selected Services */}
        <div className="p-4 sm:p-5">
          <div className="flex justify-between items-center mb-3">
            <span className="text-xs font-semibold text-[#786C65] uppercase tracking-wider flex items-center gap-1.5">
              <ListChecks size={13} className="text-[#B45309]" />
              Services ({guests.reduce((sum, g) => sum + g.services.length, 0)})
            </span>
            <button
              type="button"
              onClick={() => onEditStep(1)}
              className="text-xs font-semibold text-[#382A25] hover:text-[#B45309] hover:underline flex items-center gap-1 cursor-pointer"
              aria-label="Edit Services"
            >
              <Edit2 size={11} /> Edit
            </button>
          </div>

          {isSingleGuest ? (
            <ul className="space-y-2">
              {guests[0]?.services.map(s => (
                <li key={s.id} className="flex justify-between items-center text-sm gap-4">
                  <span className="font-medium text-[#261C19] flex items-center gap-1.5 flex-wrap">
                    <span>{s.name}</span>
                    {s.variantName && (
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[#FAF6F0] border border-[#E6DDD2] text-[#786C65]">
                        {s.variantName}
                      </span>
                    )}
                    {s.durationMinutes ? (
                      <span className="text-xs text-[#786C65] font-normal">({s.durationMinutes}m)</span>
                    ) : null}
                  </span>
                  <span className="font-semibold text-[#261C19] whitespace-nowrap tabular-nums">${s.price}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-3">
              {guests.map(g => {
                if (g.services.length === 0) return null;
                return (
                  <div key={g.guestIndex} className="pb-2.5 border-b border-[#EFEAE2] last:border-0 last:pb-0">
                    <div className="text-xs font-semibold text-[#786C65] uppercase tracking-wider mb-1.5">
                      Guest {g.guestIndex}
                    </div>
                    <ul className="space-y-1 pl-2 border-l-2 border-[#E6DDD2]">
                      {g.services.map(s => (
                        <li key={s.id} className="flex justify-between items-center text-xs sm:text-sm text-[#261C19]">
                          <span className="truncate pr-2">
                            {s.name} {s.durationMinutes ? <span className="text-[#786C65]">({s.durationMinutes}m)</span> : ''}
                          </span>
                          <span className="font-medium text-[#261C19] shrink-0 tabular-nums">${s.price}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          {notes && (
            <div className="mt-3 pt-2.5 border-t border-[#EFEAE2] flex items-start gap-2 text-xs text-[#786C65]">
              <FileText size={13} className="shrink-0 mt-0.5 text-[#8C7A70]" />
              <span className="italic">&quot;{notes}&quot;</span>
            </div>
          )}
        </div>

        {/* Total Estimate */}
        <div className="px-4 sm:px-5 py-4 bg-[#FAF6F0]/70 rounded-b-lg flex justify-between items-center">
          <div>
            <span className="text-xs font-semibold text-[#786C65] uppercase tracking-wider block">Estimated Total</span>
            <span className="text-xs text-[#786C65]">Approx. {maxDuration} mins duration</span>
          </div>
          <span className="text-2xl sm:text-3xl font-bold text-[#261C19] leading-none tabular-nums">${totalPrice}</span>
        </div>
      </div>
    </div>
  );
}
