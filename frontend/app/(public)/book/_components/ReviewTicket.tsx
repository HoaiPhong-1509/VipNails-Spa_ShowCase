import React from 'react';
import { parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { Calendar, User, Sparkles, FileText, Edit2 } from 'lucide-react';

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
    <div className="bg-white rounded-3xl p-4 sm:p-6 w-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5 pb-2.5 border-b border-m3-surface-container">
        <div>
          <h3 className="text-lg sm:text-xl font-sans font-bold text-foreground tracking-tight leading-tight">
            Review Appointment
          </h3>
          <p className="text-xs text-muted mt-0.5">Please verify your booking details below.</p>
        </div>
        <div className="flex-shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-m3-surface-container">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
            <span className="text-[11px] font-semibold text-muted uppercase tracking-wider">
              Step <span className="font-bold text-primary">4</span>/4
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {/* Top 2-Column Summary Cards: Date & Time + Contact */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
          {/* Card 1: Date & Time */}
          <div className="bg-m3-surface-container p-3 sm:p-3.5 rounded-2xl flex flex-col justify-between">
            <div className="flex justify-between items-center mb-1.5">
              <span className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider flex items-center gap-1">
                <Calendar size={12} className="text-primary" /> Date & Time
              </span>
              <button 
                type="button" 
                onClick={() => onEditStep(2)}
                className="text-[11px] font-bold text-primary hover:underline flex items-center gap-0.5 cursor-pointer"
                aria-label="Edit Date and Time"
              >
                <Edit2 size={10} /> Edit
              </button>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <p className="font-bold text-base sm:text-lg text-primary leading-tight">
                  {selectedSlotUtc ? formatInTimeZone(parseISO(selectedSlotUtc), timezone, 'h:mm a') : 'Not selected'}
                </p>
                <p className="text-xs text-foreground font-medium mt-0.5">
                  {selectedSlotUtc ? formatInTimeZone(parseISO(selectedSlotUtc), timezone, 'EEE, MMM d, yyyy') : ''}
                </p>
              </div>
              <span className="text-[11px] font-semibold text-muted bg-white/70 px-2 py-0.5 rounded-full shrink-0">
                {partySize} {partySize > 1 ? 'Guests' : 'Guest'}
              </span>
            </div>
          </div>

          {/* Card 2: Contact Details */}
          <div className="bg-m3-surface-container p-3 sm:p-3.5 rounded-2xl flex flex-col justify-between">
            <div className="flex justify-between items-center mb-1.5">
              <span className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider flex items-center gap-1">
                <User size={12} className="text-primary" /> Contact Details
              </span>
              <button 
                type="button" 
                onClick={() => onEditStep(3)}
                className="text-[11px] font-bold text-primary hover:underline flex items-center gap-0.5 cursor-pointer"
                aria-label="Edit Contact Details"
              >
                <Edit2 size={10} /> Edit
              </button>
            </div>
            <div>
              <p className="font-bold text-sm sm:text-base text-foreground truncate leading-tight">
                {customerName || 'No name provided'}
              </p>
              <p className="text-xs text-muted font-medium mt-0.5">
                {customerPhone || 'No phone provided'}
              </p>
            </div>
          </div>
        </div>

        {/* Selected Services Section */}
        <div className="bg-m3-surface-container p-3 sm:p-3.5 rounded-2xl">
          <div className="flex justify-between items-center mb-2 pb-1.5 border-b border-white/60">
            <span className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider flex items-center gap-1">
              <Sparkles size={12} className="text-primary" /> Services ({guests.reduce((sum, g) => sum + g.services.length, 0)})
            </span>
            <button 
              type="button" 
              onClick={() => onEditStep(1)}
              className="text-[11px] font-bold text-primary hover:underline flex items-center gap-0.5 cursor-pointer"
              aria-label="Edit Services"
            >
              <Edit2 size={10} /> Edit
            </button>
          </div>

          {/* Services List */}
          {isSingleGuest ? (
            <ul className="space-y-1.5">
              {guests[0]?.services.map(s => (
                <li key={s.id} className="flex justify-between items-center text-xs sm:text-sm">
                  <span className="font-medium text-foreground flex items-center gap-1.5 flex-wrap">
                    <span>{s.name}</span>
                    {s.variantName && (
                      <span className="text-[10px] font-semibold px-2 py-0.2 rounded-full bg-white text-primary">
                        {s.variantName}
                      </span>
                    )}
                    {s.durationMinutes ? <span className="text-[11px] text-muted font-normal">({s.durationMinutes}m)</span> : null}
                  </span>
                  <span className="font-bold text-primary whitespace-nowrap">${s.price}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-2.5">
              {guests.map(g => {
                if (g.services.length === 0) return null;
                const guestTotal = g.services.reduce((sum, s) => sum + Number(s.price), 0);
                return (
                  <div key={g.guestIndex} className="pb-2 border-b border-white/50 last:border-0 last:pb-0">
                    <div className="flex justify-between text-xs font-bold text-primary mb-1">
                      <span>Guest {g.guestIndex}</span>
                      <span>${guestTotal}</span>
                    </div>
                    <ul className="space-y-1 pl-1">
                      {g.services.map(s => (
                        <li key={s.id} className="flex justify-between items-center text-xs text-foreground">
                          <span className="truncate pr-2">
                            {s.name} {s.durationMinutes ? `(${s.durationMinutes}m)` : ''}
                          </span>
                          <span className="font-semibold text-primary shrink-0">${s.price}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          {/* Notes if provided */}
          {notes && (
            <div className="mt-2.5 pt-2 border-t border-white/60 flex items-start gap-1.5 text-xs text-muted italic">
              <FileText size={12} className="shrink-0 mt-0.5 text-muted/70" />
              <span className="line-clamp-2">&quot;{notes}&quot;</span>
            </div>
          )}
        </div>

        {/* Total Estimate Strip */}
        <div className="bg-m3-primary-container px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-2xl flex justify-between items-center">
          <div>
            <span className="text-[10px] sm:text-[11px] font-bold text-muted uppercase tracking-wider block">Estimated Total</span>
            <span className="text-xs text-foreground/80 font-medium">Approx. {maxDuration} mins duration</span>
          </div>
          <div className="text-right">
            <span className="text-2xl sm:text-3xl font-bold text-primary leading-none">${totalPrice}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
