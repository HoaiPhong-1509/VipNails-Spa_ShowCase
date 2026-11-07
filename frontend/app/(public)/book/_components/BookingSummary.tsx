import React from 'react';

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
  onRemoveService 
}: BookingSummaryProps) {
  
  const hasAnyService = guests.some(g => g.services.length > 0);

  return (
    <div className="bg-white rounded-3xl p-6 sticky top-6 w-full">
      <h3 className="font-sans text-lg sm:text-xl font-bold text-foreground mb-6">Booking Summary</h3>
      
      {!hasAnyService ? (
        <div className="text-muted text-sm italic mb-6">
          No services selected yet.
        </div>
      ) : (
        <div className="space-y-4 mb-6">
          {guests.map(g => {
            if (g.services.length === 0) return null;
            return (
              <div key={g.guestIndex} className="pb-3 border-b border-m3-surface-container last:border-0 last:pb-0">
                <div className="font-bold text-xs text-primary mb-2 uppercase tracking-wider">Guest {g.guestIndex}</div>
                <ul className="space-y-2">
                  {g.services.map(s => (
                    <li key={s.id} className="flex justify-between items-start text-sm group/item">
                      <div className="pr-3 text-foreground min-w-0 flex-1">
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
                        <span className="font-semibold text-primary whitespace-nowrap">${s.price}</span>
                        {onRemoveService && (
                          <button
                            type="button"
                            onClick={() => onRemoveService(g.guestIndex, s.id)}
                            className="w-5 h-5 rounded-full flex items-center justify-center text-muted hover:text-error hover:bg-red-50 transition-colors text-xs font-bold"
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

      {step !== 1 && (selectedDate || selectedTime) && (
        <div className="bg-m3-surface-container p-4 rounded-2xl mb-6">
          <div className="text-xs uppercase tracking-wide text-primary font-bold mb-1">Appointment Time</div>
          <div className="text-sm text-foreground font-medium">
            {selectedDate && <div>{selectedDate}</div>}
            {selectedTime && <div>{selectedTime}</div>}
          </div>
        </div>
      )}

      <div className="h-1 rounded-full bg-m3-surface-container my-4" />

      <div className="space-y-2 mb-6">
        <div className="flex justify-between text-sm">
          <span className="text-muted">Est. Duration</span>
          <span className="font-medium text-foreground">{maxDuration > 0 ? `${maxDuration} min` : '-'}</span>
        </div>
        <div className="flex justify-between items-center text-lg font-bold">
          <span className="text-foreground">Total</span>
          <span className="text-primary text-xl">${totalPrice}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={onContinue}
        className={`w-full py-4 rounded-full font-bold text-base transition-all active:scale-[0.98] cursor-pointer ${
          isContinueDisabled 
            ? 'bg-m3-surface-container text-muted/70 hover:bg-m3-surface-container-high' 
            : 'bg-primary text-white hover:bg-primary-hover'
        }`}
      >
        {continueLabel}
      </button>
    </div>
  );
}
