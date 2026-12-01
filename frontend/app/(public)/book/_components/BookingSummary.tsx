import React from 'react';
import { X, ArrowLeft } from 'lucide-react';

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
  const hasAnyService = guests.some(g => g.services.length > 0);

  return (
    <div className="bg-white border border-[#E6DDD2] rounded-lg p-5 sm:p-6 sticky top-20 max-h-[calc(100vh-5.5rem)] max-h-[calc(100dvh-5.5rem)] flex flex-col w-full shadow-xs">
      {/* Title */}
      <h3 className="font-sans text-lg font-bold text-[#261C19] pb-3 mb-3 border-b border-[#EFEAE2] shrink-0">
        Booking Summary
      </h3>

      {/* Independent Scrollable Middle Body */}
      <div className="flex-1 min-h-0 overflow-y-auto thin-scrollbar pr-1.5 -mr-1.5 space-y-4 mb-3">
        {!hasAnyService ? (
          <div className="text-[#786C65] text-sm py-2">
            No services selected yet.
          </div>
        ) : (
          <div className="space-y-4">
            {guests.map(g => {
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
                          onClick={() => onSelectGuestTab(g.guestIndex)}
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
                    {g.services.map(s => (
                      <li key={s.id} className="flex justify-between items-start text-sm">
                        <div className="pr-3 text-[#261C19] min-w-0 flex-1">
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
                          <span className="font-semibold text-[#261C19] whitespace-nowrap tabular-nums">${s.price}</span>
                          {onRemoveService && (
                            <button
                              type="button"
                              onClick={() => onRemoveService(g.guestIndex, s.id)}
                              className="w-5 h-5 rounded flex items-center justify-center text-[#8C7A70] hover:text-error hover:bg-red-50 transition-colors cursor-pointer"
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
              {selectedTime && <div className="text-[#786C65] text-xs mt-0.5">{selectedTime}</div>}
            </div>
          </div>
        )}
      </div>

      {/* Pinned Bottom Area: Totals & Actions */}
      <div className="shrink-0 pt-3 border-t border-[#EFEAE2] mt-auto">
        <div className="space-y-1.5 mb-3">
          <div className="flex justify-between text-xs sm:text-sm">
            <span className="text-[#786C65]">Est. Duration</span>
            <span className="font-medium text-[#261C19] tabular-nums">{maxDuration > 0 ? `${maxDuration} min` : '-'}</span>
          </div>
          <div className="flex justify-between items-center text-base font-bold pt-0.5">
            <span className="text-[#261C19]">Total</span>
            <span className="text-[#261C19] text-xl tabular-nums">${totalPrice}</span>
          </div>
        </div>

        {isContinueDisabled && step === 1 && guests.length > 1 && (
          <p className="text-xs text-amber-900 bg-amber-50 rounded-lg p-2.5 mb-3 leading-snug">
            Please select at least 1 service for each guest to continue.
          </p>
        )}

        <button
          type="button"
          onClick={onContinue}
          className={`w-full py-3 px-4 rounded-lg font-semibold text-sm transition-colors cursor-pointer ${
            isContinueDisabled
              ? 'bg-[#EFEAE2] text-[#8C7A70] hover:bg-[#E6DDD2]'
              : 'bg-[#261C19] text-white hover:bg-[#382A25]'
          }`}
        >
          {continueLabel}
        </button>

        {step !== undefined && step > 1 && onBack && (
          <button
            type="button"
            onClick={onBack}
            className="w-full mt-2.5 py-2 text-xs sm:text-sm font-medium text-[#786C65] hover:text-[#261C19] transition-colors text-center inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to previous step</span>
          </button>
        )}
      </div>
    </div>
  );
}
