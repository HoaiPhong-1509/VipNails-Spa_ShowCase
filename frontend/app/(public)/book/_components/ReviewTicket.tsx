import React from 'react';
import { parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { StepHeader } from './StepHeader';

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

function SectionHeader({
  label,
  editAriaLabel,
  onEdit,
}: {
  label: string;
  editAriaLabel: string;
  onEdit: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 mb-2.5">
      <span className="text-xs font-semibold uppercase tracking-[0.12em] text-subtle">
        {label}
      </span>
      <button
        type="button"
        onClick={onEdit}
        aria-label={editAriaLabel}
        className="text-xs font-semibold text-primary hover:underline underline-offset-4 cursor-pointer rounded-sm"
      >
        Edit
      </button>
    </div>
  );
}

function ServiceRow({ service }: { service: Service }) {
  const details = [
    service.variantName,
    service.durationMinutes ? `${service.durationMinutes} min` : null,
  ].filter(Boolean);

  return (
    <li className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0 text-sm">
      <div className="min-w-0">
        <span className="font-medium text-foreground">{service.name}</span>
        {details.length > 0 && (
          <span className="text-xs text-subtle ml-2">{details.join(' · ')}</span>
        )}
      </div>
      <span className="font-semibold text-primary shrink-0 tabular-nums">
        ${service.price}
      </span>
    </li>
  );
}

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
  onEditStep,
}: ReviewTicketProps) {
  const isSingleGuest = partySize === 1;
  const totalServices = guests.reduce((sum, g) => sum + g.services.length, 0);

  return (
    <div className="w-full">
      <StepHeader stepNum={4} title="Review Appointment" />

      <div className="bg-surface border border-default rounded-2xl overflow-hidden divide-y divide-default">
        {/* Appointment Time & Contact Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-default">
          <div className="p-5 sm:p-6">
            <SectionHeader
              label="Date & Time"
              editAriaLabel="Edit Date and Time"
              onEdit={() => onEditStep(2)}
            />
            <p className="font-semibold text-base text-primary leading-snug tabular-nums">
              {selectedSlotUtc
                ? formatInTimeZone(parseISO(selectedSlotUtc), timezone, 'h:mm a')
                : 'Not selected'}
            </p>
            <p className="text-sm text-subtle mt-1">
              {selectedSlotUtc
                ? formatInTimeZone(parseISO(selectedSlotUtc), timezone, 'EEE, MMM d, yyyy')
                : 'Choose a date and time'}
            </p>
          </div>

          <div className="p-5 sm:p-6">
            <SectionHeader
              label="Contact Details"
              editAriaLabel="Edit Contact Details"
              onEdit={() => onEditStep(3)}
            />
            <p className="font-semibold text-base text-primary truncate leading-snug">
              {customerName || 'No name provided'}
            </p>
            <p className="text-sm text-subtle mt-1">
              {customerPhone || 'No phone provided'}
              {' · '}
              <span>
                {partySize} {partySize > 1 ? 'guests' : 'guest'}
              </span>
            </p>
          </div>
        </div>

        {/* Selected Services */}
        <div className="p-5 sm:p-6">
          <SectionHeader
            label={`Services (${totalServices})`}
            editAriaLabel="Edit Services"
            onEdit={() => onEditStep(1)}
          />

          {isSingleGuest ? (
            <ul className="divide-y divide-default/60">
              {guests[0]?.services.map((service) => (
                <ServiceRow key={service.id} service={service} />
              ))}
            </ul>
          ) : (
            <div className="space-y-4">
              {guests.map((g) => {
                if (g.services.length === 0) return null;
                return (
                  <div
                    key={g.guestIndex}
                    className="pt-3 first:pt-0 border-t border-default/60 first:border-t-0"
                  >
                    <p className="text-xs font-semibold text-primary mb-2">
                      Guest {g.guestIndex}
                    </p>
                    <ul className="divide-y divide-default/60">
                      {g.services.map((service) => (
                        <ServiceRow key={service.id} service={service} />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          {notes ? (
            <div className="mt-4 pt-4 border-t border-default/60">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-subtle mb-1">
                Notes
              </p>
              <p className="text-sm text-foreground leading-relaxed">{notes}</p>
            </div>
          ) : null}
        </div>

        {/* Total Summary */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 bg-surface-subtle flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-primary">Estimated Total</p>
            <p className="text-xs text-muted mt-0.5">Approx. {maxDuration} min duration</p>
          </div>
          <span className="font-display text-2xl sm:text-3xl font-bold text-primary leading-none tabular-nums">
            ${totalPrice}
          </span>
        </div>
      </div>
    </div>
  );
}
