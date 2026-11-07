import React from 'react';

type StepperProps = {
  currentStep: number;
};

export function Stepper({ currentStep }: StepperProps) {
  const steps = [
    { num: 1, label: 'Services' },
    { num: 2, label: 'Date & Time' },
    { num: 3, label: 'Your Details' },
    { num: 4, label: 'Review' },
  ];

  return (
    <div className="bg-white rounded-3xl p-3 sm:p-4 sm:px-6 md:px-8 mb-6 sm:mb-8 flex items-center justify-between mx-auto max-w-6xl gap-2 sm:gap-4 w-full">
      {steps.map((step, idx) => {
        const isActive = currentStep === step.num;
        const isPast = currentStep > step.num;
        
        return (
          <React.Fragment key={step.num}>
            <div className="flex items-center flex-shrink-0">
              <div 
                className={`flex items-center justify-center rounded-full h-8 w-8 sm:h-9 sm:w-9 text-xs sm:text-sm font-bold flex-shrink-0 transition-all ${
                  isActive 
                    ? 'bg-primary text-white' 
                    : isPast 
                    ? 'bg-m3-primary-container text-primary' 
                    : 'bg-m3-surface-container text-muted'
                }`}
                aria-current={isActive ? 'step' : undefined}
              >
                {isPast ? '✓' : step.num}
              </div>
              <span className={`ml-2 sm:ml-3 text-xs sm:text-sm whitespace-nowrap transition-colors ${
                isActive 
                  ? 'inline text-primary font-bold' 
                  : isPast 
                  ? 'hidden sm:inline text-foreground font-medium' 
                  : 'hidden sm:inline text-muted font-normal'
              }`}>
                {step.label}
              </span>
            </div>
            {idx < steps.length - 1 && (
              <div 
                className={`flex-1 h-1 rounded-full mx-1.5 sm:mx-3 md:mx-4 min-w-[0.75rem] transition-colors ${
                  isPast ? 'bg-primary' : 'bg-m3-surface-container'
                }`} 
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
