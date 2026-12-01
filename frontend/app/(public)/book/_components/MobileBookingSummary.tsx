import React, { useState } from 'react';
import { ChevronUp, X, ArrowLeft } from 'lucide-react';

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

  const handleContinue = () => {
    setIsOpen(false);
    onContinue();
  };

  return (
    <>
      {/* Sticky Bottom Action Bar (Mobile only) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E6DDD2] px-3 sm:px-4 py-3 lg:hidden">
        <div className="grid grid-cols-2 items-stretch gap-2.5 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="w-full flex items-center gap-2 text-left py-2 px-2.5 rounded-md border border-[#E6DDD2] bg-[#FAF6F0] hover:border-[#382A25] transition-colors min-w-0 cursor-pointer"
            aria-label="View booking summary"
          >
            <div className="w-6 h-6 rounded bg-[#261C19] text-white flex items-center justify-center text-xs font-semibold flex-shrink-0 tabular-nums">
              {totalServicesCount}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 leading-tight">
                <span className="font-bold text-[#261C19] text-sm tabular-nums">${totalPrice}</span>
                <span className="text-[11px] text-[#786C65] font-medium flex items-center gap-0.5 truncate">
                  Summary <ChevronUp className="w-3 h-3 shrink-0" />
                </span>
              </div>
              <p className="text-[11px] text-[#786C65] truncate">
                {hasAnyService
                  ? `${totalServicesCount} ${totalServicesCount === 1 ? 'service' : 'services'}${maxDuration > 0 ? ` • ${maxDuration}m` : ''}`
                  : 'No services chosen'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onContinue}
            className={`w-full flex items-center justify-center px-2.5 sm:px-4 py-2 rounded-md font-semibold text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${
              isContinueDisabled
                ? 'bg-[#EFEAE2] text-[#8C7A70] hover:bg-[#E6DDD2]'
                : 'bg-[#261C19] text-white hover:bg-[#382A25]'
            }`}
          >
            {continueLabel}
          </button>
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
            className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E6DDD2] rounded-t-xl max-h-[85vh] flex flex-col z-50 animate-in slide-in-from-bottom duration-200 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Booking Summary Details"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#EFEAE2]">
              <h3 className="font-sans text-base font-bold text-[#261C19]">Booking Summary</h3>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-md border border-[#E6DDD2] flex items-center justify-center bg-white text-[#786C65] hover:text-[#261C19] transition-colors cursor-pointer"
                aria-label="Close summary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-4 space-y-4 flex-1">
              {!hasAnyService ? (
                <div className="text-[#786C65] text-sm py-4 text-center">
                  No services selected yet. Please select services above.
                </div>
              ) : (
                <div className="space-y-4">
                  {guests.map((g) => {
                    if (g.services.length === 0) {
                      if (guests.length > 1) {
                        return (
                          <div key={g.guestIndex} className="pb-3 border-b border-[#EFEAE2] last:border-0 last:pb-0">
                            <div className="flex items-center justify-between font-semibold text-xs text-[#786C65] mb-1.5 uppercase tracking-wider">
                              <span>Guest {g.guestIndex}</span>
                              <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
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
                                className="text-xs text-[#B45309] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                Choose services for Guest {g.guestIndex} &rarr;
                              </button>
                            ) : (
                              <p className="text-xs text-[#786C65] italic">Please select at least 1 service</p>
                            )}
                          </div>
                        );
                      }
                      return null;
                    }
                    return (
                      <div key={g.guestIndex} className="pb-3 border-b border-[#EFEAE2] last:border-0 last:pb-0">
                        <div className="font-semibold text-xs text-[#786C65] mb-2 uppercase tracking-wider">
                          Guest {g.guestIndex}
                        </div>
                        <ul className="space-y-2">
                          {g.services.map((s) => (
                            <li key={s.id} className="flex justify-between items-start text-sm">
                              <div className="pr-2 text-[#261C19] min-w-0 flex-1">
                                <div className="font-medium leading-snug flex items-center gap-1.5 flex-wrap">
                                  <span>{s.name}</span>
                                  {s.variantName && (
                                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#FAF6F0] border border-[#E6DDD2] text-[#786C65]">
                                      {s.variantName}
                                    </span>
                                  )}
                                </div>
                                {s.durationMinutes ? (
                                  <div className="text-xs text-[#786C65] mt-0.5">{s.durationMinutes} min</div>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-1.5 flex-shrink-0 pt-0.5">
                                <span className="font-semibold text-[#261C19] tabular-nums">${s.price}</span>
                                {onRemoveService && (
                                  <button
                                    type="button"
                                    onClick={() => onRemoveService(g.guestIndex, s.id)}
                                    className="w-6 h-6 rounded flex items-center justify-center text-[#8C7A70] hover:text-error hover:bg-red-50 transition-colors cursor-pointer"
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
                <div className="pt-3 border-t border-[#EFEAE2]">
                  <div className="text-xs uppercase tracking-wider text-[#786C65] font-semibold mb-1">
                    Appointment Time
                  </div>
                  <div className="text-sm text-[#261C19] font-medium">
                    {selectedDate && <div>{selectedDate}</div>}
                    {selectedTime && <div className="text-xs text-[#786C65] mt-0.5">{selectedTime}</div>}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[#EFEAE2] space-y-1.5">
                <div className="flex justify-between text-xs sm:text-sm">
                  <span className="text-[#786C65]">Est. Duration</span>
                  <span className="font-medium text-[#261C19] tabular-nums">{maxDuration > 0 ? `${maxDuration} min` : '-'}</span>
                </div>
                <div className="flex justify-between items-center text-base font-bold pt-1">
                  <span className="text-[#261C19]">Total</span>
                  <span className="text-[#261C19] tabular-nums">${totalPrice}</span>
                </div>
              </div>
            </div>

            <div className="p-4 bg-[#FAF6F0]/60 border-t border-[#EFEAE2] space-y-2">
              {isContinueDisabled && step === 1 && guests.length > 1 && (
                <p className="text-xs text-amber-900 bg-amber-50 rounded-lg p-2.5 leading-snug">
                  Please select at least 1 service for each guest to continue.
                </p>
              )}

              <button
                type="button"
                onClick={handleContinue}
                className={`w-full py-3 rounded-lg font-semibold text-sm transition-colors cursor-pointer ${
                  isContinueDisabled
                    ? 'bg-[#EFEAE2] text-[#8C7A70] hover:bg-[#E6DDD2]'
                    : 'bg-[#261C19] text-white hover:bg-[#382A25]'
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
                  className="w-full py-2 text-xs sm:text-sm font-medium text-[#786C65] hover:text-[#261C19] transition-colors text-center inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to previous step</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
