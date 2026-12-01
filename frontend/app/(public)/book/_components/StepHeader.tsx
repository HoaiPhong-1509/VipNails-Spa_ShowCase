import React from 'react';

type StepHeaderProps = {
  stepNum: number;
  totalSteps?: number;
  title: string;
  subtitle?: string;
};

export function StepHeader({ stepNum, totalSteps = 4, title, subtitle }: StepHeaderProps) {
  return (
    <div className="pb-5 mb-6 border-b border-[#E6DDD2]">
      <div className="text-xs font-semibold uppercase tracking-wider text-[#B45309] mb-1.5">
        Step {stepNum} of {totalSteps}
      </div>
      <h2 className="text-2xl sm:text-3xl font-sans font-bold text-[#261C19] tracking-tight leading-tight">
        {title}
      </h2>
      {subtitle && (
        <p className="text-sm text-[#786C65] mt-1.5 leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
  );
}
