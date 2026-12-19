import { ProgressStepper, type StepperStep } from '@/components/ui/ProgressStepper';

type StepperProps = {
  currentStep: number;
};

const BOOKING_STEPS: StepperStep[] = [
  { id: 'services', label: 'Services', description: 'Choose your treatments' },
  { id: 'date-time', label: 'Date & Time', description: 'Pick a time that works' },
  { id: 'details', label: 'Your Details', description: 'Tell us who is coming' },
  { id: 'review', label: 'Review', description: 'Confirm your appointment' },
];

export function Stepper({ currentStep }: StepperProps) {
  const current = Math.min(
    Math.max(currentStep - 1, 0),
    BOOKING_STEPS.length,
  );

  return (
    <nav aria-label="Booking progress" className="mb-8 sm:mb-10 pb-6 border-b border-default">
      <ProgressStepper
        steps={BOOKING_STEPS}
        current={current}
        label="Booking steps"
        details="current"
      />
    </nav>
  );
}
