import React from 'react';

type StepHeaderProps = {
  stepNum: number;
  totalSteps?: number;
  title: string;
  subtitle?: string;
};

export function StepHeader({ stepNum, totalSteps = 4, title, subtitle }: StepHeaderProps) {
  return (
    <div className="pb-5 mb-6 border-b border-default">
      <div className="text-xs font-semibold uppercase tracking-[0.16em] text-accent mb-1.5">
        Step {stepNum} of {totalSteps}
      </div>
      <h2 className="text-2xl sm:text-3xl font-display font-bold text-primary tracking-tight leading-tight">
        {title}
      </h2>
      {subtitle && (
        <p className="text-sm text-subtle mt-1.5 leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
  );
}
