"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { fetchApi } from "../../../lib/api-client";
import { CURRENT_TOS_VERSION, CURRENT_TOS_EFFECTIVE_DATE } from "../../../lib/constants/policies";
import { format, parseISO, startOfToday } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";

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
  
  const [selectedDateStr, setSelectedDateStr] = React.useState<string>(() => {
    try {
      return formatInTimeZone(new Date(), cachedBusinessSettings?.timezone || 'America/New_York', 'yyyy-MM-dd');
    } catch {
      return format(startOfToday(), 'yyyy-MM-dd');
    }
  });
  const [availableSlots, setAvailableSlots] = React.useState<string[]>([]);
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
    }, 2800);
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
      .catch(err => setGlobalError((err as Error).message))
      .finally(() => setIsLoadingInitial(false));
  }, []);

  // Validation
  const maxCapacity = businessSettings.totalCapacity;
  const isStep1Valid = guests.every(g => g.services.length > 0) && guests.length === partySize && partySize <= maxCapacity;
  const isStep2Valid = !!selectedSlotUtc;

  const handleContinueStep = () => {
    if (step === 1) {
      if (!isStep1Valid) {
        const totalServices = guests.reduce((sum, g) => sum + g.services.length, 0);
        if (totalServices === 0) {
          showToast("Please select at least one service to continue.");
        } else {
          const guestWithoutService = guests.find(g => g.services.length === 0);
          showToast(`Please select a service for Guest ${guestWithoutService?.guestIndex || 1} to continue.`);
        }
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (!isStep2Valid) {
        showToast("Please select an appointment time slot to continue.");
        return;
      }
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

      fetchApi(`/api/public/availability`, {
        method: 'POST',
        body: JSON.stringify(payload)
      })
        .then(data => {
          if (!ignore) {
            setAvailableSlots(data as string[]);
          }
        })
        .catch(err => {
          if (!ignore) {
            setGlobalError((err as Error).message);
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
    if (!isStep1Valid || !isStep2Valid || !validateStep3()) return;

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
        setGlobalError("Sorry, that time slot was just taken. Please choose another time.");
        setStep(2);
        setSelectedSlotUtc(null);
        // refresh availability would happen if we trigger a re-fetch, but let's just let the user pick another date or it stays empty until they click.
      } else {
        setGlobalError(msg || "Something went wrong on our end. We're working on it, please try again later.");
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
      <div className="py-12 md:py-24 max-w-2xl mx-auto px-4">
        <div className="bg-white p-8 sm:p-12 rounded-3xl text-center">
          <div className="w-16 h-16 bg-m3-primary-container text-primary rounded-full flex items-center justify-center text-3xl mx-auto mb-6 font-bold">✓</div>
          <h1 className="text-3xl sm:text-4xl font-sans font-bold text-primary mb-4 tracking-tight">Booking Confirmed!</h1>
          <p className="text-muted mb-8 text-base sm:text-lg">Thank you, {customerName}. We look forward to seeing you.</p>
          
          <div className="bg-m3-surface-container p-6 rounded-2xl mb-8 text-left inline-block w-full">
            <div className="flex justify-between items-center border-b border-white/60 pb-3 mb-3">
              <span className="text-muted text-sm">Date & Time</span>
              <span className="font-bold text-foreground text-sm sm:text-base">
                {selectedSlotUtc ? `${formatInTimeZone(parseISO(selectedSlotUtc), businessSettings.timezone, 'MMM do, yyyy @ h:mm a')} (${businessSettings.timezone.replace('_', ' ')})` : ''}
              </span>
            </div>
            <div className="flex justify-between items-center border-b border-white/60 pb-3 mb-3">
              <span className="text-muted text-sm">Party Size</span>
              <span className="font-bold text-foreground text-sm sm:text-base">{partySize} {partySize > 1 ? 'Guests' : 'Guest'}</span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-muted text-sm">Total Price</span>
              <span className="font-bold text-primary text-xl sm:text-2xl">${totalPrice}</span>
            </div>
          </div>
          
          <button 
            onClick={() => router.push('/')} 
            className="bg-primary text-white px-8 py-4 rounded-full font-bold hover:bg-primary-hover active:scale-[0.99] transition-all"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 md:py-10 min-h-screen pb-28 lg:pb-12 min-w-0">
      <Stepper currentStep={step} />

      {globalError && (
        <div className="mb-6 max-w-6xl mx-auto">
          <div className="bg-red-50 text-error p-4 rounded-2xl flex items-start" role="alert" aria-live="assertive">
            <span className="mr-3 mt-0.5">⚠️</span>
            <p className="text-sm font-semibold">{globalError}</p>
          </div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 max-w-6xl mx-auto w-full min-w-0">
        <div className="flex-1 min-w-0 w-full">
          {/* STEP 1: SERVICES */}
          <div className={`transition-all duration-500 ${step === 1 ? 'block' : 'hidden'}`}>
            <div className="bg-white rounded-3xl overflow-hidden w-full">
              <StepHeader 
                stepNum={1} 
                title="Select Services" 
                subtitle="Choose the services you'd like to book. You can add multiple guests and services." 
              />
              <div className="p-4 sm:p-6 md:p-8">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-m3-surface-container p-4 rounded-2xl mb-6 sm:mb-8 gap-3">
                  <div>
                    <span className="font-bold text-foreground block text-sm sm:text-base">How many people?</span>
                    <span className="text-xs text-muted block mt-0.5">
                      Maximum {maxCapacity} {maxCapacity > 1 ? 'guests' : 'guest'} per appointment
                    </span>
                  </div>
                  <div className="flex items-center bg-white rounded-full p-1 self-start sm:self-auto">
                    <button 
                      type="button"
                      onClick={() => handlePartySizeChange(-1)} 
                      className="w-9 h-9 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-primary flex items-center justify-center font-bold text-base disabled:opacity-30 transition-colors" 
                      disabled={partySize <= 1}
                      aria-label="Decrease party size"
                    >
                      -
                    </button>
                    <span className="px-4 font-bold text-primary min-w-[2.5rem] text-center text-sm sm:text-base">
                      {partySize}
                    </span>
                    <button 
                      type="button"
                      onClick={() => handlePartySizeChange(1)} 
                      className="w-9 h-9 rounded-full bg-m3-surface-container hover:bg-m3-surface-container-high text-primary flex items-center justify-center font-bold text-base disabled:opacity-30 transition-colors" 
                      disabled={partySize >= maxCapacity}
                      aria-label="Increase party size"
                    >
                      +
                    </button>
                  </div>
                </div>

                <GuestTabs 
                  partySize={partySize} 
                  activeGuestIndex={activeGuestTab} 
                  setActiveGuestIndex={setActiveGuestTab} 
                  guestStatuses={guests.reduce((acc, g) => ({ ...acc, [g.guestIndex]: g.services.length > 0 }), {})} 
                />

                <div className="space-y-8 animate-in fade-in duration-300">
                  {categories.filter(cat => cat.services && cat.services.length > 0).map(cat => (
                    <div key={cat.id}>
                      <h3 className="font-bold text-muted uppercase tracking-wider text-xs mb-3 sm:mb-4">{cat.name}</h3>
                      <div className="grid grid-cols-2 gap-2 sm:gap-4">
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
            </div>
          </div>

          {/* STEP 2: DATE & TIME */}
          <div className={`transition-all duration-500 ${step === 2 ? 'block' : 'hidden'}`}>
            <div className="bg-white rounded-3xl overflow-hidden w-full">
              <StepHeader stepNum={2} title="Date & Time" subtitle="Pick a date and choose an available time slot." />
              <div className="p-4 sm:p-6 md:p-8 min-w-0 w-full">
                <DatePicker 
                  startDate={parseISO(salonTodayStr)} 
                  selectedDateStr={selectedDateStr} 
                  onSelectDate={(d) => { setSelectedDateStr(d); setSelectedSlotUtc(null); }} 
                  maxAdvanceDays={businessSettings.maxAdvanceBookingDays}
                />

                <div className="mt-8 pt-2 min-w-0 w-full">
                  <div className="h-1 rounded-full bg-m3-surface-container mb-6" />
                  {isLoadingSlots ? (
                    <div className="flex justify-center items-center py-12">
                      <div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin mr-3"></div>
                      <span className="text-muted text-sm font-medium">Finding available times...</span>
                    </div>
                  ) : availableSlots.length > 0 ? (
                    <TimeSlotGrid 
                      slots={availableSlots} 
                      selectedSlotUtc={selectedSlotUtc} 
                      onSelectSlot={setSelectedSlotUtc} 
                      timezone={businessSettings.timezone}
                    />
                  ) : (
                    <div className="bg-m3-surface-container text-primary p-6 rounded-2xl text-center text-sm font-semibold" role="alert">
                      No available times for this date. Please try another day.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* STEP 3: DETAILS */}
          <div className={`transition-all duration-500 ${step === 3 ? 'block' : 'hidden'}`}>
            <div className="bg-white rounded-3xl overflow-hidden w-full">
              <StepHeader stepNum={3} title="Your Details" subtitle="Let us know who we are expecting." />
              <div className="p-4 sm:p-6 md:p-8">
                <div className="space-y-5">
                  <div>
                    <label htmlFor="booking-customer-name" className="block text-xs font-bold text-muted uppercase tracking-wider mb-2">
                      Full Name <span className="text-error">*</span>
                    </label>
                    <input 
                      id="booking-customer-name"
                      name="customerName"
                      type="text" 
                      placeholder="e.g. Jane Doe"
                      value={customerName} 
                      onChange={e => { setCustomerName(e.target.value); if (formErrors.name) setFormErrors(prev => ({...prev, name: undefined})); }} 
                      className={`w-full px-4 py-3.5 rounded-2xl bg-m3-surface-container text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 transition-all font-medium text-sm sm:text-base ${
                        formErrors.name ? 'bg-red-50 text-error focus:ring-error/30' : 'focus:ring-primary/20'
                      }`}
                    />
                    {formErrors.name && <p className="mt-1.5 text-xs text-error font-medium">{formErrors.name}</p>}
                  </div>
                  <div>
                    <label htmlFor="booking-customer-phone" className="block text-xs font-bold text-muted uppercase tracking-wider mb-2">
                      Phone Number <span className="text-error">*</span>
                    </label>
                    <input 
                      id="booking-customer-phone"
                      name="customerPhone"
                      type="tel" 
                      placeholder="e.g. (555) 123-4567"
                      value={customerPhone} 
                      onChange={handlePhoneChange} 
                      maxLength={14}
                      className={`w-full px-4 py-3.5 rounded-2xl bg-m3-surface-container text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 transition-all font-medium text-sm sm:text-base ${
                        formErrors.phone ? 'bg-red-50 text-error focus:ring-error/30' : 'focus:ring-primary/20'
                      }`}
                    />
                    {formErrors.phone && <p className="mt-1.5 text-xs text-error font-medium">{formErrors.phone}</p>}
                  </div>
                  <div>
                    <label htmlFor="booking-customer-notes" className="block text-xs font-bold text-muted uppercase tracking-wider mb-2">
                      Notes & Special Requests <span className="text-muted/70 font-normal">(Optional)</span>
                    </label>
                    <textarea 
                      id="booking-customer-notes"
                      name="notes"
                      placeholder="e.g. Allergies, gentle handling, etc."
                      value={notes} 
                      onChange={e => setNotes(e.target.value)} 
                      rows={4}
                      className="w-full px-4 py-3.5 rounded-2xl bg-m3-surface-container text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all font-medium text-sm sm:text-base resize-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* STEP 4: REVIEW */}
          <div className={`transition-all duration-500 ${step === 4 ? 'block' : 'hidden'}`}>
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
            <div className="mt-4 sm:mt-6 space-y-4">
              {/* Mandatory Terms of Service Agreement Checkbox */}
              <div className="p-4 sm:p-5 rounded-2xl bg-m3-surface-container border border-default/50 space-y-2">
                <label 
                  htmlFor="booking-terms-checkbox"
                  className="flex items-start gap-3.5 cursor-pointer select-none"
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
                    className="mt-0.5 w-5 h-5 rounded text-primary focus:ring-2 focus:ring-primary/20 accent-primary cursor-pointer shrink-0"
                  />
                  <span className="text-xs sm:text-sm text-foreground leading-relaxed">
                    I have reviewed and agree to the{" "}
                    <Link 
                      href="/terms" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-primary underline hover:text-primary-hover font-semibold focus:outline-none focus:ring-1 focus:ring-primary rounded-sm"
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
                      className="text-primary underline hover:text-primary-hover font-semibold focus:outline-none focus:ring-1 focus:ring-primary rounded-sm"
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
                    className="text-xs font-semibold text-red-500 pl-8.5 animate-in fade-in"
                  >
                    {termsError}
                  </p>
                )}
              </div>

              <div className="flex flex-row items-center justify-between gap-3">
                <button 
                  type="button"
                  onClick={() => setStep(3)} 
                  disabled={isSubmitting}
                  className="px-5 sm:px-7 py-3 sm:py-3.5 rounded-full font-bold text-primary bg-m3-surface-container hover:bg-m3-surface-container-high active:scale-[0.99] transition-all text-xs sm:text-base text-center shrink-0 cursor-pointer"
                >
                  Back
                </button>
                <button 
                  type="button"
                  onClick={submitBooking}
                  disabled={isSubmitting}
                  className="flex-1 sm:flex-initial sm:px-9 py-3 sm:py-3.5 rounded-full font-bold text-white bg-primary hover:bg-primary-hover active:scale-[0.99] transition-all flex justify-center items-center text-xs sm:text-base cursor-pointer shadow-none"
                >
                  {isSubmitting ? (
                    <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2"></div> Confirming...</>
                  ) : 'Confirm Appointment'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* SIDEBAR SUMMARY (Desktop only, visible in Steps 1-3) */}
        {step < 4 && (
          <div className="hidden lg:block w-full lg:w-80 flex-shrink-0">
            <BookingSummary 
              step={step}
              guests={guests}
              totalPrice={totalPrice}
              maxDuration={totalDuration}
              selectedDate={step >= 2 && selectedDateStr ? format(parseISO(selectedDateStr), 'MMM do, yyyy') : null}
              selectedTime={step >= 2 && selectedSlotUtc ? formatInTimeZone(parseISO(selectedSlotUtc), businessSettings.timezone, 'h:mm a') : null}
              onRemoveService={removeServiceForGuest}
              continueLabel={step === 1 ? 'Continue to Date' : step === 2 ? 'Continue to Details' : 'Review Appointment'}
              isContinueDisabled={
                (step === 1 && !isStep1Valid) || 
                (step === 2 && !isStep2Valid)
              }
              onContinue={handleContinueStep}
            />
            {step > 1 && (
              <button 
                onClick={() => setStep(step - 1)} 
                className="w-full mt-4 py-3 text-sm font-bold text-muted hover:text-primary transition-colors text-center"
              >
                ← Back to previous step
              </button>
            )}
          </div>
        )}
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
          continueLabel={step === 1 ? 'Continue to Date' : step === 2 ? 'Continue to Details' : 'Review Appointment'}
          isContinueDisabled={
            (step === 1 && !isStep1Valid) || 
            (step === 2 && !isStep2Valid)
          }
          onContinue={handleContinueStep}
          onBack={() => setStep(step - 1)}
        />
      )}

      {/* Material 3 Center Screen Auto-Dismiss Warning Toast */}
      {toastMessage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none animate-in fade-in zoom-in-95 duration-200"
          role="alert"
          aria-live="assertive"
        >
          <div 
            onClick={() => setToastMessage(null)}
            className="bg-[#1C1917]/95 text-white backdrop-blur-md px-6 py-4.5 rounded-3xl max-w-sm sm:max-w-md text-center flex items-center gap-3.5 pointer-events-auto cursor-pointer shadow-none border-0 transition-transform active:scale-95"
          >
            <div className="w-8 h-8 rounded-full bg-primary/25 text-white flex items-center justify-center text-base flex-shrink-0">
              ⚠️
            </div>
            <p className="text-sm font-semibold leading-snug text-left flex-1">
              {toastMessage}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
