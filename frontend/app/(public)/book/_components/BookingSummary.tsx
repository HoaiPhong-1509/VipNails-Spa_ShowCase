import React from 'react';
import { X, ArrowLeft } from 'lucide-react';
import { Button } from '../../../../components/ui/Button';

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

type BookingSummaryProps = {
  guests: GuestSelection[];
  totalPrice: number;
  maxDuration: number;
  selectedDate?: string | null;
  selectedTime?: string | null;
  step?: number;
  onContinue: () => void;
  continueLabel: string;
  isContinueDisabled: boolean;
  onRemoveService?: (guestIndex: number, serviceId: string) => void;
  onSelectGuestTab?: (guestIndex: number) => void;
  onBack?: () => void;
};

export function BookingSummary({
  guests,
  totalPrice,
  maxDuration,
  selectedDate,
  selectedTime,
  step,
  onContinue,
  continueLabel,
  isContinueDisabled,
  onRemoveService,
  onSelectGuestTab,
  onBack,
}: BookingSummaryProps) {
  const hasAnyService = guests.some((g) => g.services.length > 0);

  return (
    <div className="bg-surface-subtle border border-default rounded-xl p-5 sm:p-6 sticky top-24 max-h-[calc(100vh-6.5rem)] max-h-[calc(100dvh-6.5rem)] flex flex-col w-full">
      <h3 className="font-display text-lg font-bold text-primary pb-3 mb-3 border-b border-default shrink-0">
        Booking Summary
      </h3>

      <div className="flex-1 min-h-0 overflow-y-auto thin-scrollbar pr-1.5 -mr-1.5 space-y-4 mb-3">
        {!hasAnyService ? (
          <div className="text-muted text-sm py-2">
            No services selected yet.
          </div>
        ) : (
          <div className="space-y-4">
            {guests.map((g) => {
              if (g.services.length === 0) {
                if (guests.length > 1) {
                  return (
                    <div key={g.guestIndex} className="pb-3 border-b border-default last:border-0 last:pb-0">
                      <div className="flex items-center justify-between font-semibold text-xs text-muted mb-1.5 uppercase tracking-wider">
                        <span>Guest {g.guestIndex}</span>
                        <span className="text-[10px] font-bold text-primary bg-surface-tint border border-book/40 px-2 py-0.5 rounded">
                          No services yet
                        </span>
                      </div>
                      {onSelectGuestTab ? (
                        <button
                          type="button"
                          onClick={() => onSelectGuestTab(g.guestIndex)}
                          className="text-xs text-accent hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          Choose services for Guest {g.guestIndex} &rarr;
                        </button>
                      ) : (
                        <p className="text-xs text-muted italic">Please select at least 1 service</p>
                      )}
                    </div>
                  );
                }
                return null;
              }
              return (
                <div key={g.guestIndex} className="pb-3 border-b border-default last:border-0 last:pb-0">
                  <div className="font-semibold text-xs text-muted mb-2 uppercase tracking-wider">
                    Guest {g.guestIndex}
                  </div>
                  <ul className="space-y-2">
                    {g.services.map((s) => (
                      <li key={s.id} className="flex justify-between items-start text-sm">
                        <div className="pr-3 text-foreground min-w-0 flex-1">
                          <div className="font-medium leading-snug flex items-center gap-1.5 flex-wrap">
                            <span>{s.name}</span>
                            {s.variantName && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-surface border border-default text-subtle">
                                {s.variantName}
                              </span>
                            )}
                          </div>
                          {s.durationMinutes ? (
                            <div className="text-xs text-muted mt-0.5">{s.durationMinutes} min</div>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0 pt-0.5">
                          <span className="font-semibold text-foreground whitespace-nowrap tabular-nums">${s.price}</span>
                          {onRemoveService && (
                            <button
                              type="button"
                              onClick={() => onRemoveService(g.guestIndex, s.id)}
                              className="w-6 h-6 rounded flex items-center justify-center text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                              title={`Remove ${s.name}`}
                              aria-label={`Remove ${s.name} for Guest ${g.guestIndex}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}

        {step !== 1 && (selectedDate || selectedTime) && (
          <div className="pt-3 border-t border-default">
            <div className="text-xs uppercase tracking-wider text-muted font-semibold mb-1">
              Appointment Time
            </div>
            <div className="text-sm text-foreground font-medium">
              {selectedDate && <div>{selectedDate}</div>}
              {selectedTime && <div className="text-muted text-xs mt-0.5">{selectedTime}</div>}
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 pt-3 border-t border-default mt-auto">
        <div className="space-y-1.5 mb-3">
          <div className="flex justify-between text-xs sm:text-sm">
            <span className="text-muted">Est. Duration</span>
            <span className="font-medium text-foreground tabular-nums">{maxDuration > 0 ? `${maxDuration} min` : '-'}</span>
          </div>
          <div className="flex justify-between items-center text-base font-bold pt-0.5">
            <span className="text-primary">Total</span>
            <span className="text-primary text-xl tabular-nums">${totalPrice}</span>
          </div>
        </div>

        {isContinueDisabled && step === 1 && guests.length > 1 && (
          <p className="text-xs text-primary bg-surface-tint border border-book/50 rounded-lg p-2.5 mb-3 leading-snug">
            Please select at least 1 service for each guest to continue.
          </p>
        )}

        <Button
          type="button"
          variant={isContinueDisabled ? 'secondary' : 'brand'}
          size="lg"
          onClick={onContinue}
          className="w-full"
        >
          {continueLabel}
        </Button>

        {step !== undefined && step > 1 && onBack && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="w-full mt-2 text-muted hover:text-primary"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to previous step</span>
          </Button>
        )}
      </div>
    </div>
  );
}
