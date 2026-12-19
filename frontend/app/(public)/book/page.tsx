"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "../../../lib/api-client";
import { CURRENT_TOS_VERSION, CURRENT_TOS_EFFECTIVE_DATE } from "../../../lib/constants/policies";
import { format, parseISO, startOfToday } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { Check, Minus, Plus } from "lucide-react";

import { Stepper } from "./_components/Stepper";
import { StepHeader } from "./_components/StepHeader";
import { GuestTabs } from "./_components/GuestTabs";
import { ServiceCard } from "./_components/ServiceCard";
import { BookingSummary } from "./_components/BookingSummary";
import { MobileBookingSummary } from "./_components/MobileBookingSummary";
import { DatePicker } from "./_components/DatePicker";
import { TimeSlotGrid } from "./_components/TimeSlotGrid";
import { ReviewTicket } from "./_components/ReviewTicket";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Textarea } from "../../../components/ui/Textarea";
import { Alert } from "../../../components/ui/Alert";
import { ChipGroup } from "../../../components/ui/ChipGroup";
import { Checkbox } from "../../../components/ui/Checkbox";
import {
  ToastStack,
  ToastStackProvider,
  useToastStack,
} from "../../../components/ui/ToastStack";

type Service = { id: string; name: string; price: string; durationMinutes: number; variantName?: string | null; };
type Category = { id: string; name: string; services: Service[]; };
type GuestSelection = { guestIndex: number; services: Service[]; };

type BusinessInfoResponse = {
  settings: {
    totalCapacity?: number;
    maxAdvanceBookingDays?: number;
    minAdvanceBookingMinutes?: number;
    globalServiceBufferMinutes?: number;
    businessName?: string;
    timezone?: string;
  };
};

let cachedCategories: Category[] | null = null;
let cachedBusinessSettings: {
  totalCapacity: number;
  maxAdvanceBookingDays: number;
  minAdvanceBookingMinutes: number;
  globalServiceBufferMinutes: number;
  timezone: string;
} | null = null;

function BookingPageContent() {
  const router = useRouter();
  const { toast } = useToastStack();

  // Data fetching
  const [categories, setCategories] = React.useState<Category[]>(cachedCategories || []);
  const [businessSettings, setBusinessSettings] = React.useState<{
    totalCapacity: number;
    maxAdvanceBookingDays: number;
    minAdvanceBookingMinutes: number;
    globalServiceBufferMinutes: number;
    timezone: string;
  }>(cachedBusinessSettings || {
    totalCapacity: 5,
    maxAdvanceBookingDays: 30,
    minAdvanceBookingMinutes: 120,
    globalServiceBufferMinutes: 10,
    timezone: 'America/New_York',
  });
  const [isLoadingInitial, setIsLoadingInitial] = React.useState(!cachedCategories);

  // Today in salon timezone
  const salonTodayStr = React.useMemo(() => {
    try {
      return formatInTimeZone(new Date(), businessSettings.timezone, 'yyyy-MM-dd');
    } catch {
      return format(startOfToday(), 'yyyy-MM-dd');
    }
  }, [businessSettings.timezone]);

  // Booking state
  const idempotencyKeyRef = React.useRef<string>("");
  const [step, setStep] = React.useState(1);
  const [partySize, setPartySize] = React.useState<number>(1);
  const [guests, setGuests] = React.useState<GuestSelection[]>([{ guestIndex: 1, services: [] }]);
  const [activeGuestTab, setActiveGuestTab] = React.useState<number>(1);
  const [selectedCategoryId, setSelectedCategoryId] = React.useState<string>("ALL");

  const categoriesWithServices = React.useMemo(() => {
    return categories.filter(cat => cat.services && cat.services.length > 0);
  }, [categories]);

  const visibleCategories = React.useMemo(() => {
    if (selectedCategoryId === "ALL") return categoriesWithServices;
    const filtered = categoriesWithServices.filter(cat => cat.id === selectedCategoryId);
    return filtered.length > 0 ? filtered : categoriesWithServices;
  }, [categoriesWithServices, selectedCategoryId]);
  
  const [selectedDateStr, setSelectedDateStr] = React.useState<string>(() => {
    try {
      return formatInTimeZone(new Date(), cachedBusinessSettings?.timezone || 'America/New_York', 'yyyy-MM-dd');
    } catch {
      return format(startOfToday(), 'yyyy-MM-dd');
    }
  });
  const [availableSlots, setAvailableSlots] = React.useState<Array<{ time: string; available: boolean }>>([]);
  const [isLoadingSlots, setIsLoadingSlots] = React.useState(false);
  const [selectedSlotUtc, setSelectedSlotUtc] = React.useState<string | null>(null);
  
  // Customer info
  const [customerName, setCustomerName] = React.useState("");
  const [customerPhone, setCustomerPhone] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [formErrors, setFormErrors] = React.useState<{name?: string, phone?: string}>({});
  const [acceptedTerms, setAcceptedTerms] = React.useState(false);
  const [termsError, setTermsError] = React.useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [success, setSuccess] = React.useState(false);

  const showToast = React.useCallback(
    (message: string) => {
      toast({
        type: "error",
        title: message,
        duration: 4000,
      });
    },
    [toast],
  );

  React.useEffect(() => {
    if (cachedCategories && cachedBusinessSettings) {
      return;
    }
    Promise.all([
      fetchApi("/api/public/services"),
      fetchApi<BusinessInfoResponse>("/api/public/business")
    ])
      .then(([servicesData, businessData]) => {
        const cats = servicesData as Category[];
        cachedCategories = cats;
        setCategories(cats);
        if (businessData?.settings) {
          const settings = {
            totalCapacity: businessData.settings.totalCapacity || 5,
            maxAdvanceBookingDays: businessData.settings.maxAdvanceBookingDays || 30,
            minAdvanceBookingMinutes: businessData.settings.minAdvanceBookingMinutes ?? 120,
            globalServiceBufferMinutes: businessData.settings.globalServiceBufferMinutes ?? 10,
            timezone: businessData.settings.timezone || 'America/New_York',
          };
          cachedBusinessSettings = settings;
          setBusinessSettings(settings);
          setSelectedDateStr(formatInTimeZone(new Date(), settings.timezone, 'yyyy-MM-dd'));
        }
      })
      .catch(err => {
        const errorMsg = (err as Error).message;
        showToast(errorMsg);
      })
      .finally(() => setIsLoadingInitial(false));
  }, [showToast]);

  // Validation
  const maxCapacity = businessSettings.totalCapacity;
  const isStep1Valid = guests.every(g => g.services.length > 0) && guests.length === partySize && partySize <= maxCapacity;
  const isStep2Valid = !!selectedSlotUtc;

  const getStep1ErrorMessage = () => {
    const totalServices = guests.reduce((sum, g) => sum + g.services.length, 0);
    if (totalServices === 0) {
      return "Please select at least one service to continue.";
    }
    const guestWithoutService = guests.find(g => g.services.length === 0);
    return `Please select a service for Guest ${guestWithoutService?.guestIndex || 1} to continue.`;
  };

  const handleContinueStep = () => {
    if (!isStep1Valid) {
      showToast(getStep1ErrorMessage());
      if (step > 1) setStep(1);
      return;
    }

    if (step >= 2 && !isStep2Valid) {
      showToast("Please select an appointment time slot to continue.");
      if (step > 2) setStep(2);
      return;
    }

    if (step === 1) {
      setStep(2);
    } else if (step === 2) {
      setStep(3);
    } else if (step === 3) {
      if (!validateStep3()) {
        showToast("Please enter your name and a valid phone number.");
        return;
      }
      setStep(4);
    }
  };

  const [prevSlotQuery, setPrevSlotQuery] = React.useState({ selectedDateStr, isStep1Valid });
  if (selectedDateStr !== prevSlotQuery.selectedDateStr || isStep1Valid !== prevSlotQuery.isStep1Valid) {
    setPrevSlotQuery({ selectedDateStr, isStep1Valid });
    if (isStep1Valid && selectedDateStr) {
      setIsLoadingSlots(true);
      setAvailableSlots([]);
      setSelectedSlotUtc(null);
    } else if (!isStep1Valid) {
      setIsLoadingSlots(false);
      setAvailableSlots([]);
      setSelectedSlotUtc(null);
    }
  }

  // Fetch availability when date changes, but ONLY if step 1 is valid to save requests
  React.useEffect(() => {
    let ignore = false;
    if (isStep1Valid && selectedDateStr) {
      const payload = {
        date: selectedDateStr,
        partySize: partySize,
        guests: guests.map(g => ({
          guestIndex: g.guestIndex,
          services: g.services.map(s => ({ serviceId: s.id }))
        }))
      };

      type AvailabilityResponse =
        | Array<string | { time: string; available: boolean }>
        | {
            availableSlots?: string[];
            fullSlots?: string[];
            slots?: Array<{ time: string; available: boolean }>;
          };

      fetchApi<AvailabilityResponse>(`/api/public/availability`, {
        method: 'POST',
        body: JSON.stringify(payload)
      })
        .then(data => {
          if (!ignore) {
            let nextSlots: Array<{ time: string; available: boolean }> = [];
            if (Array.isArray(data)) {
              nextSlots = data.map(item =>
                typeof item === 'string'
                  ? { time: item, available: true }
                  : { time: item.time, available: Boolean(item.available) }
              );
            } else if (data && typeof data === 'object') {
              if (Array.isArray(data.slots)) {
                nextSlots = data.slots;
              } else if (Array.isArray(data.availableSlots)) {
                const av = new Set(data.availableSlots as string[]);
                const full = Array.isArray(data.fullSlots) ? (data.fullSlots as string[]) : [];
                const all = Array.from(new Set([...data.availableSlots, ...full])).sort();
                nextSlots = all.map(t => ({ time: t, available: av.has(t) }));
              }
            }

            setAvailableSlots(nextSlots);
            setSelectedSlotUtc(prev => {
              if (!prev) return null;
              const match = nextSlots.find(s => s.time === prev);
              return match && match.available ? prev : null;
            });
          }
        })
        .catch(err => {
          if (!ignore) {
            const errorMsg = (err as Error).message;
            showToast(errorMsg);
          }
        })
        .finally(() => {
          if (!ignore) {
            setIsLoadingSlots(false);
          }
        });
    }
    return () => {
      ignore = true;
    };
  }, [selectedDateStr, isStep1Valid, partySize, guests, showToast]);

  // Handlers
  const handlePartySizeChange = (delta: number) => {
    const newSize = partySize + delta;
    if (newSize < 1 || newSize > maxCapacity) return;
    setPartySize(newSize);
    
    setGuests(prev => {
      if (newSize > prev.length) {
        const added = Array.from({ length: newSize - prev.length }).map((_, i) => ({
          guestIndex: prev.length + i + 1,
          services: []
        }));
        return [...prev, ...added];
      } else {
        return prev.slice(0, newSize);
      }
    });
    if (activeGuestTab > newSize) setActiveGuestTab(newSize);
  };

  const toggleServiceForGuest = (guestIndex: number, service: Service) => {
    setGuests(prev => prev.map(g => {
      if (g.guestIndex !== guestIndex) return g;
      const hasService = g.services.find(s => s.id === service.id);
      if (hasService) {
        return { ...g, services: g.services.filter(s => s.id !== service.id) };
      }
      return { ...g, services: [...g.services, service] };
    }));
  };

  const removeServiceForGuest = (guestIndex: number, serviceId: string) => {
    setGuests(prev => prev.map(g => {
      if (g.guestIndex !== guestIndex) return g;
      return { ...g, services: g.services.filter(s => s.id !== serviceId) };
    }));
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '');
    let formatted = val.slice(0, 3);
    if (val.length > 6) {
      formatted = `(${val.slice(0, 3)}) ${val.slice(3, 6)}-${val.slice(6, 10)}`;
    } else if (val.length > 3) {
      formatted = `(${val.slice(0, 3)}) ${val.slice(3)}`;
    }
    setCustomerPhone(formatted);
    if (formErrors.phone) {
      setFormErrors(prev => ({ ...prev, phone: undefined }));
    }
  };

  const validateStep3 = () => {
    const errors: {name?: string, phone?: string} = {};
    if (!customerName.trim()) errors.name = "Full name is required";
    const phoneDigits = customerPhone.replace(/\D/g, '');
    if (!customerPhone.trim()) {
      errors.phone = "Phone number is required";
    } else if (phoneDigits.length < 10) {
      errors.phone = "Please enter a valid 10-digit phone number";
    }
    
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submitBooking = async () => {
    if (!isStep1Valid) {
      showToast(getStep1ErrorMessage());
      setStep(1);
      return;
    }
    if (!isStep2Valid) {
      showToast("Please select an appointment time slot to continue.");
      setStep(2);
      return;
    }
    if (!validateStep3()) {
      showToast("Please enter your name and a valid phone number.");
      setStep(3);
      return;
    }

    if (!acceptedTerms) {
      setTermsError("You must review and agree to the Terms of Service to confirm your appointment.");
      return;
    }
    
    setIsSubmitting(true);
    setTermsError(null);

    try {
      const activeIdempotencyKey = idempotencyKeyRef.current || (idempotencyKeyRef.current = crypto.randomUUID());
      await fetchApi("/api/public/appointments", {
        method: "POST",
        body: JSON.stringify({
          startAt: selectedSlotUtc,
          idempotencyKey: activeIdempotencyKey,
          customerName,
          customerPhone,
          notes: notes || undefined,
          partySize,
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
          guests: guests.map(g => ({
            guestIndex: g.guestIndex,
            services: g.services.map(s => ({ serviceId: s.id }))
          }))
        }),
      });
      setSuccess(true);
    } catch (err: unknown) {
      const msg = (err as Error).message;
      if (msg.includes("time slot is no longer available") || msg.includes("just taken") || msg.includes("Conflict")) {
        const errorMsg = "Sorry, that time slot was just taken. Please choose another time.";
        showToast(errorMsg);
        setStep(2);
        setSelectedSlotUtc(null);
        // refresh availability would happen if we trigger a re-fetch, but let's just let the user pick another date or it stays empty until they click.
      } else {
        const fallbackMsg = "Something went wrong on our end. We're working on it, please try again later.";
        showToast(msg || fallbackMsg);
      }
      idempotencyKeyRef.current = crypto.randomUUID();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Calculations
  const calculateTotal = () => {
    let total = 0, maxDur = 0;
    guests.forEach(g => {
      let gDur = 0;
      g.services.forEach(s => { total += Number(s.price); gDur += s.durationMinutes; });
      if (gDur > maxDur) maxDur = gDur;
    });
    return { total, duration: maxDur };
  };
  const { total: totalPrice, duration: totalDuration } = calculateTotal();

  if (isLoadingInitial) {
    return (
      <div className="py-32 flex flex-col items-center justify-center">
        <div className="w-8 h-8 border-3 border-primary/20 border-t-primary rounded-full animate-spin mb-4"></div>
        <div className="text-muted text-sm font-semibold">Loading booking engine...</div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="py-12 md:py-20 max-w-xl mx-auto px-4">
        <div className="bg-surface border border-default p-7 sm:p-10 rounded-xl text-center">
          <div className="w-12 h-12 bg-book text-on-book rounded-xl flex items-center justify-center mx-auto mb-5">
            <Check className="w-6 h-6 stroke-[2.5]" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-primary mb-2 tracking-tight">Booking Confirmed!</h1>
          <p className="text-subtle mb-7 text-sm sm:text-base">Thank you, {customerName}. We look forward to seeing you.</p>

          <div className="border-y border-default divide-y divide-default mb-7 text-left w-full">
            <div className="flex justify-between items-center py-3 gap-4">
              <span className="text-subtle text-sm">Date &amp; Time</span>
              <span className="font-semibold text-foreground text-sm sm:text-base text-right">
                {selectedSlotUtc ? `${formatInTimeZone(parseISO(selectedSlotUtc), businessSettings.timezone, 'MMM do, yyyy @ h:mm a')} (${businessSettings.timezone.replace('_', ' ')})` : ''}
              </span>
            </div>
            <div className="flex justify-between items-center py-3 gap-4">
              <span className="text-subtle text-sm">Party Size</span>
              <span className="font-semibold text-foreground text-sm sm:text-base">{partySize} {partySize > 1 ? 'Guests' : 'Guest'}</span>
            </div>
            <div className="flex justify-between items-center py-3 gap-4">
              <span className="text-subtle text-sm">Total Price</span>
              <span className="font-bold text-primary text-lg sm:text-xl tabular-nums">${totalPrice}</span>
            </div>
          </div>

          <Button
            type="button"
            variant="primary"
            size="lg"
            onClick={() => router.push('/')}
            className="w-full sm:w-auto"
          >
            Back to Home
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-6 sm:py-10 min-h-screen pb-28 lg:pb-14 min-w-0">
      <Stepper currentStep={step} />

      <div className="flex flex-col lg:flex-row gap-8 lg:gap-12 w-full min-w-0">
        {/* SIDEBAR SUMMARY (Desktop only, visible in Steps 1-3, placed on the left) */}
        {step < 4 && (
          <div className="hidden lg:block w-full lg:w-80 xl:w-[340px] flex-shrink-0">
            <BookingSummary
              step={step}
              guests={guests}
              totalPrice={totalPrice}
              maxDuration={totalDuration}
              selectedDate={step >= 2 && selectedDateStr ? format(parseISO(selectedDateStr), 'MMM do, yyyy') : null}
              selectedTime={step >= 2 && selectedSlotUtc ? formatInTimeZone(parseISO(selectedSlotUtc), businessSettings.timezone, 'h:mm a') : null}
              onRemoveService={removeServiceForGuest}
              onSelectGuestTab={setActiveGuestTab}
              continueLabel={step === 1 ? 'Continue to Date' : step === 2 ? 'Continue to Details' : 'Review Appointment'}
              isContinueDisabled={!isStep1Valid || (step >= 2 && !isStep2Valid)}
              onContinue={handleContinueStep}
              onBack={() => setStep(step - 1)}
            />
          </div>
        )}

        <div className="flex-1 min-w-0 w-full">
          {/* STEP 1: SERVICES */}
          <div className={step === 1 ? 'block' : 'hidden'}>
            <StepHeader
              stepNum={1}
              title="Select Services"
            />

            {/* Party size inline row */}
            <div className="flex items-center justify-between gap-4 pb-5 mb-6 border-b border-default">
              <div>
                <span className="font-semibold text-foreground block text-sm sm:text-base">How many people?</span>
                <span className="text-xs text-subtle block mt-0.5">
                  Maximum {maxCapacity} {maxCapacity > 1 ? 'guests' : 'guest'} per appointment
                </span>
              </div>
              <div className="inline-flex items-center border border-default bg-surface rounded-lg overflow-hidden shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handlePartySizeChange(-1)}
                  className="w-9 px-0 rounded-none border-r border-default"
                  disabled={partySize <= 1}
                  aria-label="Decrease party size"
                >
                  <Minus className="w-3.5 h-3.5" />
                </Button>
                <span className="px-3.5 font-semibold text-foreground min-w-[2.25rem] text-center text-sm tabular-nums">
                  {partySize}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handlePartySizeChange(1)}
                  className="w-9 px-0 rounded-none border-l border-default"
                  disabled={partySize >= maxCapacity}
                  aria-label="Increase party size"
                >
                  <Plus className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>

            <GuestTabs
              partySize={partySize}
              activeGuestIndex={activeGuestTab}
              setActiveGuestIndex={setActiveGuestTab}
              guests={guests}
              guestStatuses={guests.reduce((acc, g) => ({ ...acc, [g.guestIndex]: g.services.length > 0 }), {})}
            />

            {/* Category Filter Chips (UIArc ChipGroup) */}
            {categoriesWithServices.length > 0 && (
              <div className="mb-6">
                <ChipGroup
                  label="Filter services by category"
                  multiple={false}
                  options={[
                    { value: "ALL", label: "All" },
                    ...categoriesWithServices.map((cat) => ({
                      value: cat.id,
                      label: cat.name,
                    })),
                  ]}
                  value={[selectedCategoryId]}
                  onValueChange={(next) => {
                    setSelectedCategoryId(next[0] ?? "ALL");
                  }}
                />
              </div>
            )}

            <div className="space-y-8">
              {visibleCategories.map(cat => (
                <div key={cat.id}>
                  <h3 className="font-semibold text-primary text-sm pb-2 mb-3 border-b border-default">
                    {cat.name}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {cat.services.map(svc => {
                      const activeGuest = guests.find(g => g.guestIndex === activeGuestTab);
                      const isSelected = activeGuest?.services.some(s => s.id === svc.id) || false;
                      return (
                        <ServiceCard
                          key={svc.id}
                          service={svc}
                          isSelected={isSelected}
                          onToggle={() => toggleServiceForGuest(activeGuestTab, svc)}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* STEP 2: DATE & TIME */}
          <div className={step === 2 ? 'block' : 'hidden'}>
            <StepHeader stepNum={2} title="Date & Time" />
            <div className="min-w-0 w-full">
              <DatePicker
                startDate={parseISO(salonTodayStr)}
                selectedDateStr={selectedDateStr}
                onSelectDate={(d) => { setSelectedDateStr(d); setSelectedSlotUtc(null); }}
                maxAdvanceDays={businessSettings.maxAdvanceBookingDays}
              />

              <div className="mt-7 pt-6 border-t border-default min-w-0 w-full">
                {isLoadingSlots ? (
                  <div className="flex justify-center items-center py-12">
                    <div className="w-5 h-5 border-2 border-primary/20 border-t-primary rounded-full animate-spin mr-3"></div>
                    <span className="text-subtle text-sm font-medium">Finding available times...</span>
                  </div>
                ) : availableSlots.length > 0 ? (
                  <TimeSlotGrid
                    slots={availableSlots}
                    selectedSlotUtc={selectedSlotUtc}
                    onSelectSlot={setSelectedSlotUtc}
                    timezone={businessSettings.timezone}
                  />
                ) : (
                  <Alert
                    type="info"
                    title="No available times for this date"
                    message="Please try another day."
                  />
                )}
              </div>
            </div>
          </div>

          {/* STEP 3: DETAILS */}
          <div className={step === 3 ? 'block' : 'hidden'}>
            <StepHeader stepNum={3} title="Your Details" />
            <div className="space-y-5 max-w-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                <div>
                  <label htmlFor="booking-customer-name" className="block text-sm font-medium text-foreground mb-1.5">
                    Full name <span className="text-error">*</span>
                  </label>
                  <Input
                    id="booking-customer-name"
                    name="customerName"
                    type="text"
                    placeholder="e.g. Jane Doe"
                    value={customerName}
                    onChange={e => { setCustomerName(e.target.value); if (formErrors.name) setFormErrors(prev => ({...prev, name: undefined})); }}
                    error={formErrors.name}
                  />
                </div>

                <div>
                  <label htmlFor="booking-customer-phone" className="block text-sm font-medium text-foreground mb-1.5">
                    Phone number <span className="text-error">*</span>
                  </label>
                  <Input
                    id="booking-customer-phone"
                    name="customerPhone"
                    type="tel"
                    placeholder="e.g. (555) 123-4567"
                    value={customerPhone}
                    onChange={handlePhoneChange}
                    maxLength={14}
                    error={formErrors.phone}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="booking-customer-notes" className="block text-sm font-medium text-foreground mb-1.5">
                  Notes &amp; special requests <span className="text-subtle font-normal">(Optional)</span>
                </label>
                <Textarea
                  id="booking-customer-notes"
                  name="notes"
                  placeholder="Allergies, preferred technician, gentle handling, etc."
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  rows={4}
                />
              </div>
            </div>
          </div>

          {/* STEP 4: REVIEW */}
          <div className={step === 4 ? 'block' : 'hidden'}>
            <div className="max-w-2xl w-full">
              <ReviewTicket
                guests={guests}
                partySize={partySize}
                selectedSlotUtc={selectedSlotUtc}
                customerName={customerName}
                customerPhone={customerPhone}
                notes={notes}
                totalPrice={totalPrice}
                maxDuration={totalDuration}
                timezone={businessSettings.timezone}
                onEditStep={setStep}
              />
              <div className="mt-5 sm:mt-6 space-y-5">
                {/* Mandatory Terms of Service Agreement Checkbox */}
                <div className="space-y-2 py-1">
                  <div className="flex items-start gap-1.5">
                    <Checkbox
                      id="booking-terms-checkbox"
                      checked={acceptedTerms}
                      onCheckedChange={(checkedState) => {
                        const isChecked = checkedState === true;
                        setAcceptedTerms(isChecked);
                        if (isChecked && termsError) setTermsError(null);
                      }}
                      aria-required="true"
                      aria-invalid={!!termsError}
                      aria-describedby={termsError ? "booking-terms-error" : undefined}
                      className="shrink-0"
                    />
                    <label
                      htmlFor="booking-terms-checkbox"
                      className="pt-2 text-xs sm:text-sm text-foreground leading-relaxed cursor-pointer select-none"
                    >
                      I have reviewed and agree to the{" "}
                      <Link
                        href="/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline hover:text-accent-hover font-semibold focus:outline-none rounded-sm"
                      >
                        Terms of Service
                      </Link>{" "}
                      <span className="text-[11px] text-muted block sm:inline">
                        (Version: {CURRENT_TOS_VERSION} &bull; Effective: {CURRENT_TOS_EFFECTIVE_DATE})
                      </span>{" "}
                      and acknowledge the{" "}
                      <Link
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline hover:text-accent-hover font-semibold focus:outline-none rounded-sm"
                      >
                        Privacy Policy
                      </Link>
                      .
                    </label>
                  </div>
                  {termsError && (
                    <div id="booking-terms-error">
                      <Alert
                        type="error"
                        title="Agreement Required"
                        message={termsError}
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-row items-center justify-start gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    onClick={() => setStep(3)}
                    disabled={isSubmitting}
                  >
                    Back
                  </Button>
                  <Button
                    type="button"
                    variant="brand"
                    size="lg"
                    onClick={submitBooking}
                    isLoading={isSubmitting}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? 'Confirming...' : 'Confirm Appointment'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MOBILE FLOATING SUMMARY & DRAWER (Mobile only, visible in Steps 1-3) */}
      {step < 4 && (
        <MobileBookingSummary
          step={step}
          guests={guests}
          totalPrice={totalPrice}
          maxDuration={totalDuration}
          selectedDate={step >= 2 && selectedDateStr ? format(parseISO(selectedDateStr), 'MMM do, yyyy') : null}
          selectedTime={step >= 2 && selectedSlotUtc ? formatInTimeZone(parseISO(selectedSlotUtc), businessSettings.timezone, 'h:mm a') : null}
          onRemoveService={removeServiceForGuest}
          onSelectGuestTab={setActiveGuestTab}
          continueLabel={step === 1 ? 'Continue to Date' : step === 2 ? 'Continue to Details' : 'Review Appointment'}
          isContinueDisabled={!isStep1Valid || (step >= 2 && !isStep2Valid)}
          onContinue={handleContinueStep}
          onBack={() => setStep(step - 1)}
        />
      )}
    </div>
  );
}

export default function BookingPage() {
  return (
    <ToastStackProvider duration={4000} limit={3}>
      <BookingPageContent />
      <ToastStack
        label="Booking alerts"
        position="bottom-center"
        visibleToasts={2}
        hotkey={false}
        className="max-lg:bottom-24"
      />
    </ToastStackProvider>
  );
}
