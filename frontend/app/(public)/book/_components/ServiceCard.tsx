import React from 'react';

type Service = {
  id: string;
  name: string;
  price: string;
  durationMinutes: number;
  variantName?: string | null;
};

type ServiceCardProps = {
  service: Service;
  isSelected: boolean;
  onToggle: () => void;
};

export function ServiceCard({ service, isSelected, onToggle }: ServiceCardProps) {
  return (
    <button
      onClick={onToggle}
      aria-pressed={isSelected}
      type="button"
      className={`
        w-full flex flex-col justify-between p-3 sm:p-4 rounded-2xl transition-all text-left group
        min-h-[105px] sm:min-h-0 sm:flex-row sm:items-start active:scale-[0.99]
        ${isSelected 
          ? 'bg-m3-primary-container' 
          : 'bg-m3-surface-container-low hover:bg-m3-surface-container'}
      `}
    >
      <div className="flex-1 w-full sm:pr-4 min-w-0">
        <div className="flex items-start justify-between gap-1 mb-1">
          <h4 className={`text-xs sm:text-base font-semibold leading-tight line-clamp-2 ${isSelected ? 'text-primary font-bold' : 'text-foreground group-hover:text-primary'} transition-colors`}>
            {service.name}
          </h4>
          {/* Action icon for mobile (placed top right) */}
          <div className={`
            sm:hidden flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-all ml-1
            ${isSelected ? 'bg-primary text-white' : 'bg-white text-muted group-hover:bg-white group-hover:text-primary'}
          `}>
            {isSelected ? '✓' : '+'}
          </div>
        </div>

        {service.variantName && (
          <div className="mb-1.5">
            <span className={`inline-flex items-center text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full transition-colors ${
              isSelected 
                ? 'bg-primary text-white' 
                : 'bg-white text-primary'
            }`}>
              {service.variantName}
            </span>
          </div>
        )}

        <div className="flex items-center text-xs sm:text-sm mt-auto pt-1 sm:mt-1.5 sm:pt-0">
          <span className="font-bold text-primary mr-1.5 sm:mr-2">${service.price}</span>
          {service.durationMinutes ? (
            <span className="text-muted text-[10px] sm:text-xs">&bull; {service.durationMinutes} min</span>
          ) : null}
        </div>
      </div>

      {/* Action icon for desktop */}
      <div className={`
        hidden sm:flex flex-shrink-0 w-7 h-7 rounded-full items-center justify-center text-xs font-bold transition-all mt-0.5
        ${isSelected ? 'bg-primary text-white' : 'bg-white text-muted group-hover:text-primary'}
      `}>
        {isSelected ? '✓' : '+'}
      </div>
    </button>
  );
}
