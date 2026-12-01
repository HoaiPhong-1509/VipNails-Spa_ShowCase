"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "../../../lib/api-client";
import { CURRENT_TOS_VERSION, CURRENT_TOS_EFFECTIVE_DATE } from "../../../lib/constants/policies";
import { format, parseISO, startOfToday } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { Check, AlertCircle, Minus, Plus } from "lucide-react";

import { Stepper } from "./_components/Stepper";
import { StepHeader } from "./_components/StepHeader";
import { GuestTabs } from "./_components/GuestTabs";
import { ServiceCard } from "./_components/ServiceCard";
import { BookingSummary } from "./_components/BookingSummary";
import { MobileBookingSummary } from "./_components/MobileBookingSummary";
import { DatePicker } from "./_components/DatePicker";
import { TimeSlotGrid } from "./_components/TimeSlotGrid";
import { ReviewTicket } from "./_components/ReviewTicket";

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

export default function BookingPage() {
  const router = useRouter();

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
  const [globalError, setGlobalError] = React.useState<string | null>(null);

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

  // Auto-dismiss center toast alert
  const [toastMessage, setToastMessage] = React.useState<string | null>(null);
  const toastTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);

  const showToast = (message: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToastMessage(message);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
      setGlobalError(null);
    }, 4000);
  };

  React.useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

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
        setGlobalError(errorMsg);
        showToast(errorMsg);
      })
      .finally(() => setIsLoadingInitial(false));
  }, []);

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
      setGlobalError(null);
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
            setGlobalError(errorMsg);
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
  }, [selectedDateStr, isStep1Valid, partySize, guests]);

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
    setGlobalError(null);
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
        setGlobalError(errorMsg);
        showToast(errorMsg);
        setStep(2);
        setSelectedSlotUtc(null);
        // refresh availability would happen if we trigger a re-fetch, but let's just let the user pick another date or it stays empty until they click.
      } else {
        const fallbackMsg = "Something went wrong on our end. We're working on it, please try again later.";
        setGlobalError(msg || fallbackMsg);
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
        <div className="bg-white border border-[#E6DDD2] p-7 sm:p-10 rounded-lg text-center">
          <div className="w-12 h-12 bg-[#261C19] text-white rounded-lg flex items-center justify-center mx-auto mb-5">
            <Check className="w-6 h-6 stroke-[2.5]" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-sans font-bold text-[#261C19] mb-2 tracking-tight">Booking Confirmed!</h1>
          <p className="text-[#786C65] mb-7 text-sm sm:text-base">Thank you, {customerName}. We look forward to seeing you.</p>

          <div className="border-y border-[#E6DDD2] divide-y divide-[#EFEAE2] mb-7 text-left w-full">
            <div className="flex justify-between items-center py-3 gap-4">
              <span className="text-[#786C65] text-sm">Date & Time</span>
              <span className="font-semibold text-[#261C19] text-sm sm:text-base text-right">
                {selectedSlotUtc ? `${formatInTimeZone(parseISO(selectedSlotUtc), businessSettings.timezone, 'MMM do, yyyy @ h:mm a')} (${businessSettings.timezone.replace('_', ' ')})` : ''}
              </span>
            </div>
            <div className="flex justify-between items-center py-3 gap-4">
              <span className="text-[#786C65] text-sm">Party Size</span>
              <span className="font-semibold text-[#261C19] text-sm sm:text-base">{partySize} {partySize > 1 ? 'Guests' : 'Guest'}</span>
            </div>
            <div className="flex justify-between items-center py-3 gap-4">
              <span className="text-[#786C65] text-sm">Total Price</span>
              <span className="font-bold text-[#261C19] text-lg sm:text-xl tabular-nums">${totalPrice}</span>
            </div>
          </div>

          <button
            onClick={() => router.push('/')}
            className="w-full sm:w-auto bg-[#261C19] text-white px-7 py-3 rounded-lg font-semibold text-sm hover:bg-[#382A25] transition-colors cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 min-h-screen pb-28 lg:pb-14 min-w-0">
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
            <div className="flex items-center justify-between gap-4 pb-5 mb-6 border-b border-[#EFEAE2]">
              <div>
                <span className="font-medium text-[#261C19] block text-sm sm:text-base">How many people?</span>
                <span className="text-xs text-[#786C65] block mt-0.5">
                  Maximum {maxCapacity} {maxCapacity > 1 ? 'guests' : 'guest'} per appointment
                </span>
              </div>
              <div className="inline-flex items-center border border-[#E6DDD2] bg-white rounded-md overflow-hidden shrink-0">
                <button
                  type="button"
                  onClick={() => handlePartySizeChange(-1)}
                  className="w-8 h-8 hover:bg-[#FAF6F0] text-[#261C19] flex items-center justify-center disabled:opacity-30 transition-colors cursor-pointer border-r border-[#E6DDD2]"
                  disabled={partySize <= 1}
                  aria-label="Decrease party size"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-3.5 font-semibold text-[#261C19] min-w-[2.25rem] text-center text-sm tabular-nums">
                  {partySize}
                </span>
                <button
                  type="button"
                  onClick={() => handlePartySizeChange(1)}
                  className="w-8 h-8 hover:bg-[#FAF6F0] text-[#261C19] flex items-center justify-center disabled:opacity-30 transition-colors cursor-pointer border-l border-[#E6DDD2]"
                  disabled={partySize >= maxCapacity}
                  aria-label="Increase party size"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <GuestTabs
              partySize={partySize}
              activeGuestIndex={activeGuestTab}
              setActiveGuestIndex={setActiveGuestTab}
              guests={guests}
              guestStatuses={guests.reduce((acc, g) => ({ ...acc, [g.guestIndex]: g.services.length > 0 }), {})}
            />

            {/* Category Filter Pills (Compact, single line, horizontal scroll on mobile) */}
            {categoriesWithServices.length > 0 && (
              <div
                role="group"
                aria-label="Filter services by category"
                className="flex flex-nowrap items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar scroll-smooth py-1 mb-6 -mx-4 px-4 sm:mx-0 sm:px-0"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    setSelectedCategoryId("ALL");
                    e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
                  }}
                  aria-pressed={selectedCategoryId === "ALL"}
                  className={`shrink-0 inline-flex items-center justify-center rounded-md px-3 sm:px-3.5 py-1.5 min-h-[32px] text-xs font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer focus:outline-none select-none active:scale-[0.98] ${
                    selectedCategoryId === "ALL"
                      ? "bg-[#261C19] text-[#FFFCF8] border border-[#261C19] shadow-xs"
                      : "bg-[#FFFCF8] text-[#382A25] border border-[#E6DDD2] hover:border-[#D97706] hover:text-[#B45309] hover:bg-[#FAF6F0]"
                  }`}
                >
                  All
                </button>

                {categoriesWithServices.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={(e) => {
                      setSelectedCategoryId(cat.id);
                      e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
                    }}
                    aria-pressed={selectedCategoryId === cat.id}
                    className={`shrink-0 inline-flex items-center justify-center rounded-md px-3 sm:px-3.5 py-1.5 min-h-[32px] text-xs font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer focus:outline-none select-none active:scale-[0.98] ${
                      selectedCategoryId === cat.id
                        ? "bg-[#261C19] text-[#FFFCF8] border border-[#261C19] shadow-xs"
                        : "bg-[#FFFCF8] text-[#382A25] border border-[#E6DDD2] hover:border-[#D97706] hover:text-[#B45309] hover:bg-[#FAF6F0]"
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-8 animate-in fade-in duration-300">
              {visibleCategories.map(cat => (
                <div key={cat.id}>
                  <h3 className="font-semibold text-[#261C19] text-sm pb-2 mb-2.5 border-b border-[#EFEAE2]">
                    {cat.name}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1">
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

              <div className="mt-7 pt-6 border-t border-[#E6DDD2] min-w-0 w-full">
                {isLoadingSlots ? (
                  <div className="flex justify-center items-center py-12">
                    <div className="w-5 h-5 border-2 border-[#261C19]/20 border-t-[#261C19] rounded-full animate-spin mr-3"></div>
                    <span className="text-[#786C65] text-sm font-medium">Finding available times...</span>
                  </div>
                ) : availableSlots.length > 0 ? (
                  <TimeSlotGrid
                    slots={availableSlots}
                    selectedSlotUtc={selectedSlotUtc}
                    onSelectSlot={setSelectedSlotUtc}
                    timezone={businessSettings.timezone}
                  />
                ) : (
                  <div className="border border-[#E6DDD2] bg-white text-[#786C65] p-5 rounded-md text-center text-sm font-medium" role="alert">
                    No available times for this date. Please try another day.
                  </div>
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
                  <label htmlFor="booking-customer-name" className="block text-sm font-medium text-[#261C19] mb-1.5">
                    Full name <span className="text-error">*</span>
                  </label>
                  <input
                    id="booking-customer-name"
                    name="customerName"
                    type="text"
                    placeholder="e.g. Jane Doe"
                    value={customerName}
                    onChange={e => { setCustomerName(e.target.value); if (formErrors.name) setFormErrors(prev => ({...prev, name: undefined})); }}
                    className={`w-full px-3.5 py-2.5 rounded-lg bg-white border text-[#261C19] placeholder:text-[#9A8E86] focus:outline-none focus:ring-2 transition-colors text-sm sm:text-base ${
                      formErrors.name
                        ? 'border-error focus:border-error focus:ring-error/15'
                        : 'border-[#D8CFC4] focus:border-[#261C19] focus:ring-[#261C19]/10'
                    }`}
                  />
                  {formErrors.name && <p className="mt-1.5 text-xs text-error font-medium">{formErrors.name}</p>}
                </div>

                <div>
                  <label htmlFor="booking-customer-phone" className="block text-sm font-medium text-[#261C19] mb-1.5">
                    Phone number <span className="text-error">*</span>
                  </label>
                  <input
                    id="booking-customer-phone"
                    name="customerPhone"
                    type="tel"
                    placeholder="e.g. (555) 123-4567"
                    value={customerPhone}
                    onChange={handlePhoneChange}
                    maxLength={14}
                    className={`w-full px-3.5 py-2.5 rounded-lg bg-white border text-[#261C19] placeholder:text-[#9A8E86] focus:outline-none focus:ring-2 transition-colors text-sm sm:text-base ${
                      formErrors.phone
                        ? 'border-error focus:border-error focus:ring-error/15'
                        : 'border-[#D8CFC4] focus:border-[#261C19] focus:ring-[#261C19]/10'
                    }`}
                  />
                  {formErrors.phone && <p className="mt-1.5 text-xs text-error font-medium">{formErrors.phone}</p>}
                </div>
              </div>

              <div>
                <label htmlFor="booking-customer-notes" className="block text-sm font-medium text-[#261C19] mb-1.5">
                  Notes &amp; special requests <span className="text-[#786C65] font-normal">(Optional)</span>
                </label>
                <textarea
                  id="booking-customer-notes"
                  name="notes"
                  placeholder="Allergies, preferred technician, gentle handling, etc."
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  rows={4}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#D8CFC4] text-[#261C19] placeholder:text-[#9A8E86] focus:outline-none focus:border-[#261C19] focus:ring-2 focus:ring-[#261C19]/10 transition-colors text-sm sm:text-base resize-none"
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
                  <label
                    htmlFor="booking-terms-checkbox"
                    className="flex items-start gap-3 cursor-pointer select-none"
                  >
                    <input
                      id="booking-terms-checkbox"
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => {
                        setAcceptedTerms(e.target.checked);
                        if (e.target.checked && termsError) setTermsError(null);
                      }}
                      aria-required="true"
                      aria-invalid={!!termsError}
                      aria-describedby={termsError ? "booking-terms-error" : undefined}
                      className="mt-0.5 w-4 h-4 rounded-[4px] border-[#D0C6B9] text-[#261C19] focus:outline-none accent-[#261C19] cursor-pointer shrink-0"
                    />
                    <span className="text-xs sm:text-sm text-[#382A25] leading-relaxed">
                      I have reviewed and agree to the{" "}
                      <Link
                        href="/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#261C19] underline hover:text-[#B45309] font-semibold focus:outline-none rounded-sm"
                      >
                        Terms of Service
                      </Link>{" "}
                      <span className="text-[11px] text-[#786C65] block sm:inline">
                        (Version: {CURRENT_TOS_VERSION} &bull; Effective: {CURRENT_TOS_EFFECTIVE_DATE})
                      </span>{" "}
                      and acknowledge the{" "}
                      <Link
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#261C19] underline hover:text-[#B45309] font-semibold focus:outline-none rounded-sm"
                      >
                        Privacy Policy
                      </Link>
                      .
                    </span>
                  </label>
                  {termsError && (
                    <p
                      id="booking-terms-error"
                      role="alert"
                      className="text-xs font-semibold text-error pl-7 animate-in fade-in"
                    >
                      {termsError}
                    </p>
                  )}
                </div>

                <div className="flex flex-row items-center justify-start gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    disabled={isSubmitting}
                    className="px-5 sm:px-6 py-3 rounded-lg font-semibold text-[#261C19] bg-white border border-[#E6DDD2] hover:border-[#261C19] transition-colors text-xs sm:text-sm text-center shrink-0 cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={submitBooking}
                    disabled={isSubmitting}
                    className="px-6 sm:px-7 py-3 rounded-lg font-semibold text-white bg-[#261C19] hover:bg-[#382A25] transition-colors inline-flex justify-center items-center text-xs sm:text-sm cursor-pointer"
                  >
                    {isSubmitting ? (
                      <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2"></div> Confirming...</>
                    ) : 'Confirm Appointment'}
                  </button>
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

      {/* Center Screen Popup Notification (Auto-Dismiss or Click to Dismiss) */}
      {(toastMessage || globalError) && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 pointer-events-none animate-in fade-in zoom-in-95 duration-200"
          role="alert"
          aria-live="assertive"
        >
          <div
            onClick={() => {
              setToastMessage(null);
              setGlobalError(null);
            }}
            className="bg-[#261C19] text-white px-5 py-3.5 rounded-lg border border-[#382A25] max-w-sm sm:max-w-md flex items-center gap-3 pointer-events-auto cursor-pointer shadow-lg"
          >
            <AlertCircle className="w-4 h-4 text-[#FACC15] flex-shrink-0" />
            <p className="text-sm font-medium leading-snug text-left flex-1">
              {toastMessage || globalError}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
