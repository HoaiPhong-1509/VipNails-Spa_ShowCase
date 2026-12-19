import React, { useEffect, useState } from 'react';
import { ChevronUp, X, ArrowLeft } from 'lucide-react';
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

type MobileBookingSummaryProps = {
  guests: GuestSelection[];
  totalPrice: number;
  maxDuration: number;
  selectedDate?: string | null;
  selectedTime?: string | null;
  step: number;
  onContinue: () => void;
  continueLabel: string;
  isContinueDisabled: boolean;
  onRemoveService?: (guestIndex: number, serviceId: string) => void;
  onSelectGuestTab?: (guestIndex: number) => void;
  onBack?: () => void;
};

export function MobileBookingSummary({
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
}: MobileBookingSummaryProps) {
  const [isOpen, setIsOpen] = useState(false);

  const totalServicesCount = guests.reduce((sum, g) => sum + g.services.length, 0);
  const hasAnyService = totalServicesCount > 0;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const handleContinue = () => {
    setIsOpen(false);
    onContinue();
  };

  return (
    <>
      {/* Sticky Bottom Action Bar (Mobile/Tablet) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-md border-t border-default px-3 sm:px-4 py-3 lg:hidden">
        <div className="grid grid-cols-2 items-stretch gap-2.5 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="w-full flex items-center gap-2 text-left py-2 px-2.5 rounded-lg border border-default bg-surface-subtle hover:border-primary transition-colors min-w-0 cursor-pointer"
            aria-label="View booking summary"
          >
            <div className="w-6 h-6 rounded bg-primary text-background flex items-center justify-center text-xs font-semibold flex-shrink-0 tabular-nums">
              {totalServicesCount}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 leading-tight">
                <span className="font-bold text-foreground text-sm tabular-nums">${totalPrice}</span>
                <span className="text-[11px] text-muted font-medium flex items-center gap-0.5 truncate">
                  Summary <ChevronUp className="w-3 h-3 shrink-0" />
                </span>
              </div>
              <p className="text-[11px] text-muted truncate">
                {hasAnyService
                  ? `${totalServicesCount} ${totalServicesCount === 1 ? 'service' : 'services'}${maxDuration > 0 ? ` • ${maxDuration}m` : ''}`
                  : 'No services chosen'}
              </p>
            </div>
          </button>

          <Button
            type="button"
            variant={isContinueDisabled ? 'secondary' : 'brand'}
            size="default"
            onClick={onContinue}
            className="w-full px-2.5 sm:px-4 text-xs sm:text-sm"
          >
            {continueLabel}
          </Button>
        </div>
      </div>

      {/* Expandable Bottom Sheet Drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />

          <div
            className="fixed bottom-0 left-0 right-0 bg-surface border-t border-default rounded-t-2xl max-h-[85vh] flex flex-col z-50 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Booking Summary Details"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-default">
              <h3 className="font-display text-base font-bold text-primary">Booking Summary</h3>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setIsOpen(false)}
                className="w-8 px-0"
                aria-label="Close summary"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="overflow-y-auto px-5 py-4 space-y-4 flex-1">
              {!hasAnyService ? (
                <div className="text-subtle text-sm py-4 text-center">
                  No services selected yet. Please select services above.
                </div>
              ) : (
                <div className="space-y-4">
                  {guests.map((g) => {
                    if (g.services.length === 0) {
                      if (guests.length > 1) {
                        return (
                          <div key={g.guestIndex} className="pb-3 border-b border-default last:border-0 last:pb-0">
                            <div className="flex items-center justify-between font-semibold text-xs text-subtle mb-1.5 uppercase tracking-wider">
                              <span>Guest {g.guestIndex}</span>
                              <span className="text-[10px] font-bold text-primary bg-surface-tint px-2 py-0.5 rounded">
                                No services yet
                              </span>
                            </div>
                            {onSelectGuestTab ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setIsOpen(false);
                                  onSelectGuestTab(g.guestIndex);
                                }}
                                className="text-xs text-accent hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                Choose services for Guest {g.guestIndex} &rarr;
                              </button>
                            ) : (
                              <p className="text-xs text-subtle italic">Please select at least 1 service</p>
                            )}
                          </div>
                        );
                      }
                      return null;
                    }
                    return (
                      <div key={g.guestIndex} className="pb-3 border-b border-default last:border-0 last:pb-0">
                        <div className="font-semibold text-xs text-subtle mb-2 uppercase tracking-wider">
                          Guest {g.guestIndex}
                        </div>
                        <ul className="space-y-2">
                          {g.services.map((s) => (
                            <li key={s.id} className="flex justify-between items-start text-sm">
                              <div className="pr-2 text-foreground min-w-0 flex-1">
                                <div className="font-medium leading-snug flex items-center gap-1.5 flex-wrap">
                                  <span>{s.name}</span>
                                  {s.variantName && (
                                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-surface-subtle border border-default text-muted">
                                      {s.variantName}
                                    </span>
                                  )}
                                </div>
                                {s.durationMinutes ? (
                                  <div className="text-xs text-subtle mt-0.5">{s.durationMinutes} min</div>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-1.5 flex-shrink-0 pt-0.5">
                                <span className="font-semibold text-foreground tabular-nums">${s.price}</span>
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
                  <div className="text-xs uppercase tracking-wider text-subtle font-semibold mb-1">
                    Appointment Time
                  </div>
                  <div className="text-sm text-foreground font-medium">
                    {selectedDate && <div>{selectedDate}</div>}
                    {selectedTime && <div className="text-xs text-subtle mt-0.5">{selectedTime}</div>}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-default space-y-1.5">
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-subtle">Est. Duration</span>
                  <span className="font-medium text-foreground tabular-nums">{maxDuration > 0 ? `${maxDuration} min` : '-'}</span>
                </div>
                <div className="flex justify-between items-center text-base font-bold pt-1">
                  <span className="text-primary">Total</span>
                  <span className="text-primary tabular-nums">${totalPrice}</span>
                </div>
              </div>
            </div>

            <div className="p-4 bg-surface-subtle border-t border-default space-y-2">
              {isContinueDisabled && step === 1 && guests.length > 1 && (
                <p className="text-xs text-primary bg-surface-tint border border-book/40 rounded-lg p-2.5 leading-snug">
                  Please select at least 1 service for each guest to continue.
                </p>
              )}

              <Button
                type="button"
                variant={isContinueDisabled ? 'secondary' : 'brand'}
                size="lg"
                onClick={handleContinue}
                className="w-full"
              >
                {continueLabel}
              </Button>

              {step > 1 && onBack && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setIsOpen(false);
                    onBack();
                  }}
                  className="w-full text-muted hover:text-primary"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to previous step</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
