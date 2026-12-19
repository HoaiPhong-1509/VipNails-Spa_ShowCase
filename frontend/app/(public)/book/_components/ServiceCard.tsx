import React from 'react';
import { Checkbox } from '../../../../components/ui/Checkbox';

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
    <div
      onClick={onToggle}
      className={`w-full flex items-center justify-between gap-3 py-2 pl-1.5 pr-3.5 rounded-lg border text-left transition-colors cursor-pointer group ${
        isSelected
          ? 'bg-primary/[0.04] border-primary text-foreground'
          : 'bg-surface border-default/70 hover:border-primary hover:bg-surface-subtle text-foreground'
      }`}
    >
      <div className="flex items-center gap-1 min-w-0 flex-1">
        <Checkbox
          checked={isSelected}
          onCheckedChange={() => onToggle()}
          onClick={(e) => e.stopPropagation()}
          aria-label={service.name}
        />

        <div className="min-w-0 flex-1 py-1">
          <div className="flex items-center gap-1.5 flex-wrap leading-snug">
            <span className={`text-sm ${isSelected ? 'font-semibold text-primary' : 'font-medium text-foreground'}`}>
              {service.name}
            </span>
            {service.variantName && (
              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-surface-subtle border border-default text-muted">
                {service.variantName}
              </span>
            )}
          </div>
          {service.durationMinutes ? (
            <div className={`text-xs mt-0.5 ${isSelected ? 'text-muted' : 'text-subtle'}`}>
              {service.durationMinutes} min
            </div>
          ) : null}
        </div>
      </div>

      <span className="text-sm font-bold text-primary whitespace-nowrap tabular-nums flex-shrink-0">
        ${service.price}
      </span>
    </div>
  );
}
