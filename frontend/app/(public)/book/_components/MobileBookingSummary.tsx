import React, { useState } from 'react';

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
  onBack,
}: MobileBookingSummaryProps) {
  const [isOpen, setIsOpen] = useState(false);

  const totalServicesCount = guests.reduce((sum, g) => sum + g.services.length, 0);
  const hasAnyService = totalServicesCount > 0;

  const handleContinue = () => {
    setIsOpen(false);
    onContinue();
  };

  return (
    <>
      {/* 1. FLOATING STICKY BOTTOM BAR (Always visible on mobile viewports) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md px-3 sm:px-4 py-3 lg:hidden">
        <div className="flex items-center justify-between gap-3 max-w-lg mx-auto">
          {/* Left summary pill trigger */}
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="flex items-center gap-2.5 text-left py-1.5 px-3 rounded-full bg-m3-surface-container active:scale-[0.98] transition-all flex-1 min-w-0"
            aria-label="View booking summary"
          >
            <div className="w-7 h-7 rounded-full bg-primary text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
              {totalServicesCount}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 leading-tight">
                <span className="font-bold text-primary text-sm sm:text-base">${totalPrice}</span>
                <span className="text-[11px] text-muted font-medium flex items-center gap-0.5">
                  Summary <span className="text-[9px]">▲</span>
                </span>
              </div>
              <p className="text-[11px] text-muted truncate">
                {hasAnyService 
                  ? `${totalServicesCount} ${totalServicesCount === 1 ? 'service' : 'services'}${maxDuration > 0 ? ` • ${maxDuration}m` : ''}` 
                  : 'No services chosen'}
              </p>
            </div>
          </button>

          {/* Right primary action button */}
          <button
            type="button"
            onClick={onContinue}
            className={`px-5 py-3 rounded-full font-bold text-xs sm:text-sm whitespace-nowrap transition-all flex-shrink-0 active:scale-[0.98] cursor-pointer ${
              isContinueDisabled
                ? 'bg-m3-surface-container text-muted/70 hover:bg-m3-surface-container-high'
                : 'bg-primary text-white hover:bg-primary-hover'
            }`}
          >
            {continueLabel}
          </button>
        </div>
      </div>

      {/* 2. EXPANDABLE BOTTOM SHEET DRAWER */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />

          {/* Bottom Sheet Content */}
          <div
            className="fixed bottom-0 left-0 right-0 bg-white rounded-t-3xl max-h-[85vh] flex flex-col z-50 animate-in slide-in-from-bottom duration-200 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Booking Summary Details"
          >
            {/* Grab Handle */}
            <div className="pt-3 pb-1 cursor-pointer bg-m3-surface-container" onClick={() => setIsOpen(false)}>
              <div className="w-12 h-1.5 bg-m3-surface-container-high rounded-full mx-auto" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-3.5 bg-m3-surface-container">
              <div>
                <h3 className="font-sans text-lg font-bold text-foreground">Booking Summary</h3>
                <p className="text-xs text-muted">Review your selected services and details</p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-white text-muted hover:text-foreground text-sm font-bold transition-colors"
                aria-label="Close summary"
              >
                ✕
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="overflow-y-auto px-6 py-5 space-y-4 flex-1">
              {!hasAnyService ? (
                <div className="text-muted text-sm italic py-4 text-center">
                  No services selected yet. Please select services above.
                </div>
              ) : (
                <div className="space-y-4">
                  {guests.map((g) => {
                    if (g.services.length === 0) return null;
                    return (
                      <div key={g.guestIndex} className="pb-3 border-b border-m3-surface-container last:border-0 last:pb-0">
                        <div className="font-bold text-xs text-primary mb-2 uppercase tracking-wider">
                          Guest {g.guestIndex}
                        </div>
                        <ul className="space-y-2">
                          {g.services.map((s) => (
                            <li key={s.id} className="flex justify-between items-start text-sm">
                              <div className="pr-2 text-foreground min-w-0 flex-1">
                                <div className="font-medium leading-snug flex items-center gap-1.5 flex-wrap">
                                  <span>{s.name}</span>
                                  {s.variantName && (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-m3-surface-container text-primary">
                                      {s.variantName}
                                    </span>
                                  )}
                                </div>
                                {s.durationMinutes ? (
                                  <div className="text-xs text-muted mt-0.5">{s.durationMinutes} min</div>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-2 flex-shrink-0 pt-0.5">
                                <span className="font-semibold text-primary">${s.price}</span>
                                {onRemoveService && (
                                  <button
                                    type="button"
                                    onClick={() => onRemoveService(g.guestIndex, s.id)}
                                    className="w-6 h-6 rounded-full flex items-center justify-center text-muted hover:text-error hover:bg-red-50 transition-colors text-xs font-bold"
                                    title={`Remove ${s.name}`}
                                    aria-label={`Remove ${s.name} for Guest ${g.guestIndex}`}
                                  >
                                    ✕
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

              {/* Step 2/3 Appointment Time display */}
              {step !== 1 && (selectedDate || selectedTime) && (
                <div className="bg-m3-surface-container p-4 rounded-2xl">
                  <div className="text-xs uppercase tracking-wide text-primary font-bold mb-1">
                    Appointment Time
                  </div>
                  <div className="text-sm text-foreground font-medium">
                    {selectedDate && <div>{selectedDate}</div>}
                    {selectedTime && <div>{selectedTime}</div>}
                  </div>
                </div>
              )}

              {/* Price & Duration Totals */}
              <div className="bg-m3-surface-container p-4 rounded-2xl space-y-2">
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-muted">Est. Duration</span>
                  <span className="font-medium text-foreground">{maxDuration > 0 ? `${maxDuration} min` : '-'}</span>
                </div>
                <div className="flex justify-between items-center text-base sm:text-lg font-bold border-t border-white/60 pt-2">
                  <span className="text-foreground">Total</span>
                  <span className="text-primary">${totalPrice}</span>
                </div>
              </div>
            </div>

            {/* Footer with Actions */}
            <div className="p-4 bg-white space-y-2">
              <button
                type="button"
                onClick={handleContinue}
                className={`w-full py-4 rounded-full font-bold text-sm sm:text-base transition-all active:scale-[0.99] cursor-pointer ${
                  isContinueDisabled
                    ? 'bg-m3-surface-container text-muted/70 hover:bg-m3-surface-container-high'
                    : 'bg-primary text-white hover:bg-primary-hover'
                }`}
              >
                {continueLabel}
              </button>

              {step > 1 && onBack && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onBack();
                  }}
                  className="w-full py-2.5 text-xs sm:text-sm font-semibold text-muted hover:text-primary transition-colors text-center"
                >
                  ← Back to previous step
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
