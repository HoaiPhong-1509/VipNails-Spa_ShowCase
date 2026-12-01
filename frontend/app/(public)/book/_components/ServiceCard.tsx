import React from 'react';
import { Check } from 'lucide-react';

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
      className={`w-full flex items-start justify-between gap-3 py-2.5 px-3 rounded-md text-left transition-colors cursor-pointer group ${
        isSelected
          ? 'bg-[#F5EFE6] text-[#261C19]'
          : 'bg-transparent hover:bg-[#F5F0E8]/70 text-[#261C19]'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {/* Crisp checkbox indicator */}
        <span
          aria-hidden="true"
          className={`mt-0.5 w-4 h-4 rounded-[4px] border flex items-center justify-center flex-shrink-0 transition-colors ${
            isSelected
              ? 'bg-[#261C19] border-[#261C19] text-white'
              : 'bg-white border-[#D0C6B9] group-hover:border-[#382A25]'
          }`}
        >
          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap leading-snug">
            <span className={`text-sm ${isSelected ? 'font-semibold text-[#261C19]' : 'font-medium text-[#261C19]'}`}>
              {service.name}
            </span>
            {service.variantName && (
              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[#EFE8DE] text-[#786C65]">
                {service.variantName}
              </span>
            )}
          </div>
          {service.durationMinutes ? (
            <div className="text-xs text-[#786C65] mt-0.5">
              {service.durationMinutes} min
            </div>
          ) : null}
        </div>
      </div>

      <span className="text-sm font-semibold text-[#261C19] whitespace-nowrap tabular-nums pt-0.5 flex-shrink-0">
        ${service.price}
      </span>
    </button>
  );
}
