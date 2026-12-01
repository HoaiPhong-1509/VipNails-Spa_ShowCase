import React from 'react';
import { Check, ListChecks, Calendar, User, ClipboardCheck } from 'lucide-react';

type StepperProps = {
  currentStep: number;
};

export function Stepper({ currentStep }: StepperProps) {
  const steps = [
    { num: 1, label: 'Services', Icon: ListChecks },
    { num: 2, label: 'Date & Time', Icon: Calendar },
    { num: 3, label: 'Your Details', Icon: User },
    { num: 4, label: 'Review', Icon: ClipboardCheck },
  ];

  return (
    <nav aria-label="Booking progress" className="mb-8 sm:mb-10 pb-6 border-b border-[#E6DDD2]">
      <ol className="flex items-start w-full">
        {steps.map((step, idx) => {
          const isActive = currentStep === step.num;
          const isPast = currentStep > step.num;
          const isLast = idx === steps.length - 1;
          const StepIcon = step.Icon;

          return (
            <li
              key={step.num}
              className={isLast ? 'shrink-0' : 'flex-1 min-w-0'}
              aria-current={isActive ? 'step' : undefined}
            >
              {/* Top row: Circle indicator + horizontal progress connector */}
              <div className="flex items-center">
                {isPast ? (
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black text-white flex items-center justify-center shrink-0 transition-colors">
                    <Check className="w-4 h-4 stroke-[2.5]" />
                  </div>
                ) : isActive ? (
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full p-[2.5px] border-[1.5px] border-yellow-400 shrink-0 transition-all">
                    <div className="w-full h-full rounded-full bg-yellow-400 text-black flex items-center justify-center">
                      <StepIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
                    </div>
                  </div>
                ) : (
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white border border-[#D8CFC4] text-[#8C7A70] flex items-center justify-center shrink-0 transition-colors">
                    <StepIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2]" />
                  </div>
                )}

                {!isLast && (
                  <div className="flex-1 mx-2 sm:mx-3.5 md:mx-5 min-w-[0.75rem]">
                    <div className="h-1 w-full rounded-full bg-[#E6DDD2] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isPast
                            ? 'w-full bg-black'
                            : isActive
                            ? 'w-1/2 bg-yellow-400'
                            : 'w-0'
                        }`}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom labels aligned under circle */}
              <div className="mt-2.5 pr-1">
                <div
                  className={`text-[9px] sm:text-[11px] font-semibold uppercase tracking-wider ${
                    isPast || isActive ? 'text-[#786C65]' : 'text-[#9A8E86]'
                  }`}
                >
                  Step {step.num}
                </div>
                <div
                  className={`text-[11px] sm:text-sm leading-tight mt-0.5 ${
                    isPast || isActive
                      ? 'font-bold text-black'
                      : 'font-medium text-[#8C7A70]'
                  }`}
                >
                  {step.label}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
