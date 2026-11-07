import React from 'react';

type StepHeaderProps = {
  stepNum: number;
  totalSteps?: number;
  title: string;
  subtitle?: string;
};

export function StepHeader({ stepNum, totalSteps = 4, title }: StepHeaderProps) {
  return (
    <div className="bg-m3-surface-container px-4 py-4.5 sm:px-6 sm:py-5 md:px-8 md:py-6 rounded-t-3xl">
      <div className="flex items-center justify-between gap-2 sm:gap-4">
        <h2 className="text-lg sm:text-2xl font-sans font-bold text-foreground tracking-tight leading-tight">
          {title}
        </h2>

        <div className="flex-shrink-0">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white text-muted">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-25" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Step <span className="font-bold text-primary text-xs">{stepNum}</span>
              <span className="text-muted/50 mx-1">/</span>
              <span className="text-muted/80">{totalSteps}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
