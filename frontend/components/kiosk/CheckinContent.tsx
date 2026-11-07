'use client';

import React, { useState, useEffect, useRef } from 'react';
import { fetchApi, ApiError } from '@/lib/api-client';
import { Check, AlertTriangle, Loader2, Sparkles, Gift } from 'lucide-react';
import { KioskPolicyModal, KioskPolicyType } from './KioskPolicyModal';
import { CURRENT_TOS_VERSION, CURRENT_TOS_EFFECTIVE_DATE } from '@/lib/constants/policies';

type Screen = 'welcome' | 'form' | 'result';
type ResultType = 'success' | 'error' | 'already_checked_in';
type AuthState = 'loading' | 'unauthenticated' | 'revoked' | 'authenticated';

interface EventProgress {
  hasEvent: boolean;
  triggerType?: 'VISIT_COUNT' | 'FIRST_VISIT' | 'EVERY_VISIT';
  eventName?: string;
  targetVisits?: number;
  currentVisits?: number;
  remainingVisits?: number;
  isUnlocked?: boolean;
  claimCode?: string;
  rewardSummary?: string;
  message?: string;
}

interface ResultData {
  type: ResultType;
  message?: string;
  customerName?: string;
  eventProgress?: EventProgress;
}

export function CheckinContent() {
  const [authState, setAuthState] = useState<AuthState>('loading');
  const [screen, setScreen] = useState<Screen>('welcome');
  const [resultData, setResultData] = useState<ResultData | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [activeEvent, setActiveEvent] = useState<{
    hasEvent: boolean;
    bannerMessage?: string;
    rewardTitle?: string;
  } | null>(null);

  const [businessName, setBusinessName] = useState('VIP NAILS & SPA');
  const [policyModalType, setPolicyModalType] = useState<KioskPolicyType | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function initKiosk() {
      // 1. Fetch public business settings to get salon name dynamically
      fetchApi<{ settings?: { businessName?: string } }>('/api/public/business')
        .then((res) => {
          if (isMounted && res?.settings?.businessName) {
            setBusinessName(res.settings.businessName);
          }
        })
        .catch(() => {});

      // 2. Fetch active loyalty event
      fetchApi<{ hasEvent: boolean; event?: { bannerMessage?: string; rewardTitle?: string } }>('/api/kiosk/active-event')
        .then((res) => {
          if (isMounted && res?.hasEvent && res.event) {
            setActiveEvent({
              hasEvent: true,
              bannerMessage: res.event.bannerMessage,
              rewardTitle: res.event.rewardTitle,
            });
          }
        })
        .catch(() => {});

      // 3. Check kiosk authentication status
      try {
        await fetchApi('/api/kiosk/status');
        if (isMounted) setAuthState('authenticated');
      } catch (error: unknown) {
        if (!isMounted) return;
        if (error instanceof ApiError && error.status === 401) {
          if (error.message.toLowerCase().includes('revoked')) {
            setAuthState('revoked');
          } else {
            setAuthState('unauthenticated');
          }
        } else {
          setAuthState('unauthenticated');
        }
      }
    }
    initKiosk();
    return () => { isMounted = false; };
  }, []);

  // Transition handler
  const transitionTo = (newScreen: Screen) => {
    setIsAnimating(true);
    setTimeout(() => {
      setScreen(newScreen);
      setIsAnimating(false);
    }, 300); // match CSS transition duration
  };

  const handleWelcomeClick = () => {
    transitionTo('form');
  };

  const handleFormSubmit = async (
    phone: string,
    name: string,
    onFormError?: (err: string) => void,
  ) => {
    try {
      const res = await fetchApi<{
        id: string;
        customerName: string;
        eventProgress?: EventProgress;
      }>('/api/kiosk/check-in/walk-in', {
        method: 'POST',
        body: JSON.stringify({
          customerPhone: phone,
          customerName: name,
          idempotencyKey: crypto.randomUUID(),
          partySize: 1,
          acceptedTerms: true,
          clientPolicyVersion: CURRENT_TOS_VERSION,
        })
      });

      setResultData({
        type: 'success',
        customerName: name,
        eventProgress: res.eventProgress,
      });
      transitionTo('result');
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 409) {
        setResultData({
          type: 'already_checked_in',
        });
        transitionTo('result');
      } else {
        let errorMessage = error instanceof Error ? error.message : 'Check-in failed. Please see the front desk.';
        if (/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(errorMessage)) {
          errorMessage = 'Check-in failed. Please see the front desk.';
        }
        if (error instanceof ApiError && error.status === 401) {
          if (errorMessage.toLowerCase().includes('revoked')) {
             setAuthState('revoked');
             return;
          }
        }
        
        // If error is related to terms/policy verification, keep the user on the form without data loss
        if (
          error instanceof ApiError &&
          error.status === 400 &&
          (errorMessage.toLowerCase().includes('terms') || errorMessage.toLowerCase().includes('policy'))
        ) {
          if (onFormError) {
            onFormError(errorMessage);
            return;
          }
        }

        setResultData({
          type: 'error',
          message: errorMessage,
        });
        transitionTo('result');
      }
    }
  };

  const handleReset = () => {
    if (screen !== 'welcome') {
      transitionTo('welcome');
      setTimeout(() => {
        setResultData(null);
      }, 300);
    }
  };

  if (authState === 'loading') {
    return <div className="relative z-10 flex flex-col items-center justify-center min-h-screen w-full"></div>;
  }

  if (authState === 'unauthenticated') {
    return (
      <div className="relative z-10 flex flex-col items-center justify-center min-h-screen w-full px-4">
        <div className="bg-white/95 backdrop-blur-xl border-0 shadow-none p-8 md:p-12 rounded-[32px] text-center max-w-lg">
          <span className="text-xs font-bold uppercase tracking-wider text-muted">Kiosk Setup Required</span>
          <h2 className="text-3xl font-bold font-sans text-primary mt-2 mb-3">Device Not Enrolled</h2>
          <p className="text-base text-muted mb-8">This tablet is not linked to {businessName} yet.</p>
          <a
            href="/checkin/setup"
            className="inline-block bg-primary text-white rounded-full px-8 py-4 text-base font-bold transition-all hover:bg-primary-hover active:scale-[0.98] border-0 shadow-none"
          >
            Set Up Kiosk
          </a>
        </div>
      </div>
    );
  }

  if (authState === 'revoked') {
    return (
      <div className="relative z-10 flex flex-col items-center justify-center min-h-screen w-full px-4">
        <div className="bg-white/95 backdrop-blur-xl border-0 shadow-none p-8 md:p-12 rounded-[32px] text-center max-w-lg">
          <div className="w-16 h-16 rounded-full bg-red-50 text-error flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-error">Access Revoked</span>
          <h2 className="text-2xl font-bold font-sans text-foreground mt-1 mb-3">Device Disconnected</h2>
          <p className="text-base text-muted mb-8">Please ask salon management to issue a new setup code.</p>
          <a
            href="/checkin/setup"
            className="inline-block bg-m3-surface-container text-primary hover:bg-m3-surface-container-high rounded-full px-8 py-4 text-base font-bold transition-all border-0 shadow-none"
          >
            Reconnect Device
          </a>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="relative z-10 flex flex-col items-center justify-center min-h-screen w-full px-4 sm:px-6 lg:px-8">
        <div
          className={`w-full max-w-lg transition-all duration-300 ease-in-out ${
            isAnimating ? 'opacity-0 scale-95 translate-y-2' : 'opacity-100 scale-100 translate-y-0'
          }`}
        >
          {screen === 'welcome' && (
            <WelcomeScreen
              businessName={businessName}
              activeEvent={activeEvent}
              onClick={handleWelcomeClick}
              onOpenPolicy={setPolicyModalType}
            />
          )}

          {screen === 'form' && (
            <CheckinForm
              onSubmit={handleFormSubmit}
              onCancel={handleReset}
              onOpenPolicy={setPolicyModalType}
            />
          )}

          {screen === 'result' && resultData && (
            <CheckinResult result={resultData} onReset={handleReset} />
          )}
        </div>
      </div>

      <KioskPolicyModal
        isOpen={policyModalType !== null}
        onClose={() => setPolicyModalType(null)}
        initialType={policyModalType || 'terms'}
      />
    </>
  );
}

function WelcomeScreen({
  businessName,
  activeEvent,
  onClick,
  onOpenPolicy,
}: {
  businessName: string;
  activeEvent: { hasEvent: boolean; bannerMessage?: string } | null;
  onClick: () => void;
  onOpenPolicy: (type: KioskPolicyType) => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center">
      <div className="bg-white/90 backdrop-blur-xl rounded-[36px] p-8 md:p-14 border-0 shadow-none flex flex-col items-center max-w-md w-full">
        {activeEvent?.hasEvent && activeEvent.bannerMessage && (
          <div className="mb-7 flex flex-col items-center justify-center gap-2.5 text-center text-primary animate-in fade-in duration-200">
            <Gift className="w-8 h-8 sm:w-9 sm:h-9 text-primary mx-auto shrink-0" />
            <p className="text-base sm:text-lg font-bold tracking-tight text-primary leading-snug max-w-sm text-center">
              {activeEvent.bannerMessage}
            </p>
          </div>
        )}

        <span className="text-xs font-bold tracking-[0.2em] text-muted uppercase mb-3">Welcome to</span>
        <h1 className="text-3xl sm:text-4xl font-bold font-sans text-primary tracking-tight mb-2 uppercase">
          {businessName}
        </h1>
        <p className="text-sm text-muted mb-8">Quick walk-in check-in</p>

        <button
          onClick={onClick}
          className="group relative w-full flex items-center justify-center py-5 px-8 rounded-full bg-primary text-white font-bold text-xl tracking-wider hover:bg-primary-hover active:scale-[0.98] transition-all border-0 shadow-none"
          aria-label="Start Check In"
        >
          <span>TAP TO CHECK IN</span>
        </button>

        <p className="text-xs text-muted mt-5">
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              onOpenPolicy('terms');
            }}
            role="button"
            className="hover:text-primary underline transition-colors focus:outline-none focus:ring-1 focus:ring-primary rounded-sm"
          >
            Terms of Service
          </a>
          <span className="mx-2">&bull;</span>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onOpenPolicy('privacy');
            }}
            role="button"
            className="hover:text-primary underline transition-colors focus:outline-none focus:ring-1 focus:ring-primary rounded-sm"
          >
            Privacy Policy
          </a>
        </p>
      </div>
    </div>
  );
}

function CheckinForm({
  onSubmit,
  onCancel,
  onOpenPolicy,
}: {
  onSubmit: (phone: string, name: string, onFormError?: (err: string) => void) => void;
  onCancel: () => void;
  onOpenPolicy: (type: KioskPolicyType) => void;
}) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [hasActiveConsent, setHasActiveConsent] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [formApiError, setFormApiError] = useState<string | null>(null);
  const [isCheckingPhone, setIsCheckingPhone] = useState(false);
  const [isReturningCustomer, setIsReturningCustomer] = useState<boolean | null>(null);
  const [existingCustomerName, setExistingCustomerName] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '');
    let formatted = val;
    if (val.length > 3 && val.length <= 6) {
      formatted = `(${val.slice(0, 3)}) ${val.slice(3)}`;
    } else if (val.length > 6) {
      formatted = `(${val.slice(0, 3)}) ${val.slice(3, 6)}-${val.slice(6, 10)}`;
    }
    setPhone(formatted);
    if (phoneError) setPhoneError(null);
    if (nameError) setNameError(null);
    if (formApiError) setFormApiError(null);

    if (val.length === 10) {
      setIsCheckingPhone(true);
      fetchApi<{ isExisting: boolean; customerName: string | null; hasActiveConsent?: boolean }>(
        `/api/kiosk/customer-lookup?phone=${val}`
      )
        .then((res) => {
          setIsCheckingPhone(false);
          if (res?.isExisting && res?.customerName) {
            setIsReturningCustomer(true);
            setExistingCustomerName(res.customerName);
            const activeConsent = !!res.hasActiveConsent;
            setHasActiveConsent(activeConsent);
            setAcceptedTerms(activeConsent);
          } else {
            setIsReturningCustomer(false);
            setHasActiveConsent(false);
            setAcceptedTerms(false);
            setTimeout(() => {
              nameInputRef.current?.focus();
            }, 100);
          }
        })
        .catch(() => {
          setIsCheckingPhone(false);
          setIsReturningCustomer(false);
          setHasActiveConsent(false);
          setAcceptedTerms(false);
          setTimeout(() => {
            nameInputRef.current?.focus();
          }, 100);
        });
    } else {
      setIsReturningCustomer(null);
      setExistingCustomerName(null);
      setHasActiveConsent(false);
      setAcceptedTerms(false);
      setIsCheckingPhone(false);
    }
  };

  const rawPhoneDigits = phone.replace(/\D/g, '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isCheckingPhone) return;

    if (rawPhoneDigits.length < 10) {
      setPhoneError('Please enter a valid 10-digit phone number');
      return;
    }

    if (!acceptedTerms) {
      setTermsError('You must review and agree to the Terms of Service to check in.');
      return;
    }

    setFormApiError(null);
    setTermsError(null);

    if (isReturningCustomer === true && existingCustomerName) {
      setIsSubmitting(true);
      onSubmit(phone, existingCustomerName, (err) => {
        setIsSubmitting(false);
        setFormApiError(err);
      });
    } else {
      if (!name.trim()) {
        setNameError('Please enter your full name to complete check-in');
        nameInputRef.current?.focus();
        return;
      }
      setIsSubmitting(true);
      onSubmit(phone, name.trim(), (err) => {
        setIsSubmitting(false);
        setFormApiError(err);
      });
    }
  };

  return (
    <div className="bg-white/95 backdrop-blur-xl border-0 shadow-none p-8 md:p-12 rounded-[32px] w-full">
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="phone" className="text-xs font-bold uppercase tracking-wider text-muted">
            Phone Number
          </label>
          <div className="relative">
            <input
              id="phone"
              type="tel"
              value={phone}
              onChange={handlePhoneChange}
              placeholder="(555) 555-5555"
              className={`w-full rounded-2xl border ${
                phoneError ? 'border-red-400 bg-red-50/20' : 'border-0 bg-m3-surface-container'
              } px-5 py-4 text-lg font-medium text-foreground placeholder:text-muted/40 focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-none transition-all`}
              required
              autoFocus
              disabled={isSubmitting || isReturningCustomer === true}
            />
            {isCheckingPhone && (
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs text-primary font-semibold">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking...</span>
              </div>
            )}
          </div>
          {phoneError && (
            <p className="text-xs font-semibold text-red-500 px-1 mt-0.5 animate-in fade-in">
              {phoneError}
            </p>
          )}
        </div>

        {/* RETURNING CUSTOMER: Friendly Welcome Screen */}
        {isReturningCustomer === true && existingCustomerName && (
          <div className="rounded-2xl bg-m3-surface-container/60 p-6 text-center space-y-2 animate-in fade-in zoom-in-95 duration-200">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-primary">
                Returning Customer
              </span>
              <h3 className="text-xl font-bold font-sans text-foreground mt-1">
                Welcome back, {existingCustomerName}!
              </h3>
              <p className="text-xs text-muted mt-1">
                {hasActiveConsent
                  ? "Tap confirm below to complete your check-in."
                  : "We've updated our Terms of Service. Please review and agree below to continue."}
              </p>
            </div>
          </div>
        )}

        {/* NEW CUSTOMER: Name input appears */}
        {isReturningCustomer === false && (
          <div className="flex flex-col gap-1.5 animate-in fade-in duration-200">
            <label htmlFor="name" className="text-xs font-bold uppercase tracking-wider text-muted">
              Full Name
            </label>
            <input
              ref={nameInputRef}
              id="name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="e.g. Jane Doe"
              className={`w-full rounded-2xl border ${
                nameError ? 'border-red-400 bg-red-50/20' : 'border-0 bg-m3-surface-container'
              } px-5 py-4 text-lg font-medium text-foreground placeholder:text-muted/40 focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-none transition-all`}
              required
              disabled={isSubmitting}
            />
            {nameError && (
              <p className="text-xs font-semibold text-red-500 px-1 mt-0.5 animate-in fade-in">
                {nameError}
              </p>
            )}
          </div>
        )}

        {/* Mandatory Terms of Service Agreement Checkbox (shown for new customers or when policy updated) */}
        {!hasActiveConsent ? (
          <div className="flex flex-col gap-1.5 pt-1">
            <label
              htmlFor="kiosk-terms-checkbox"
              className="flex items-start gap-3.5 cursor-pointer p-4 rounded-2xl bg-m3-surface-container/60 hover:bg-m3-surface-container/90 transition-colors select-none border border-default/40"
            >
              <input
                id="kiosk-terms-checkbox"
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  if (e.target.checked) {
                    setTermsError(null);
                    setFormApiError(null);
                  }
                }}
                aria-required="true"
                aria-invalid={!!termsError}
                aria-describedby={termsError ? "kiosk-terms-error" : undefined}
                className="mt-0.5 w-6 h-6 rounded-lg text-primary focus:ring-2 focus:ring-primary/20 accent-primary cursor-pointer shrink-0"
                disabled={isSubmitting}
              />
              <span className="text-xs sm:text-sm text-foreground leading-relaxed">
                I have reviewed and agree to the{" "}
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenPolicy('terms');
                  }}
                  role="button"
                  className="text-primary font-semibold underline hover:text-primary-hover focus:outline-none focus:ring-1 focus:ring-primary rounded-sm"
                >
                  Terms of Service
                </a>{" "}
                <span className="text-[11px] text-muted block sm:inline">
                  (Version: {CURRENT_TOS_VERSION} &bull; Effective: {CURRENT_TOS_EFFECTIVE_DATE})
                </span>{" "}
                and acknowledge the{" "}
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenPolicy('privacy');
                  }}
                  role="button"
                  className="text-primary font-semibold underline hover:text-primary-hover focus:outline-none focus:ring-1 focus:ring-primary rounded-sm"
                >
                  Privacy Policy
                </a>
                .
              </span>
            </label>
            {termsError && (
              <p
                id="kiosk-terms-error"
                role="alert"
                className="text-xs font-semibold text-red-500 px-1 mt-0.5 animate-in fade-in"
              >
                {termsError}
              </p>
            )}
            {formApiError && (
              <div
                id="kiosk-form-api-error"
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-medium text-red-600 flex items-start gap-2 animate-in fade-in"
              >
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p>{formApiError}</p>
                  <button
                    type="button"
                    onClick={() => onOpenPolicy('terms')}
                    className="mt-1 text-primary underline font-semibold text-xs inline-block"
                  >
                    Review current Terms of Service
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center pt-1 text-xs text-muted">
            <span>
              By confirming, you agree to our{" "}
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenPolicy('terms');
                }}
                role="button"
                className="text-primary underline hover:text-primary-hover"
              >
                Terms of Service
              </a>{" "}
              &bull;{" "}
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenPolicy('privacy');
                }}
                role="button"
                className="text-primary underline hover:text-primary-hover"
              >
                Privacy Policy
              </a>
            </span>
          </div>
        )}

        <div className="flex flex-col gap-3 mt-4">
          <button
            type="submit"
            disabled={isSubmitting || isCheckingPhone}
            className="w-full bg-primary text-white rounded-full py-4 text-base font-bold tracking-wide transition-all hover:bg-primary-hover active:scale-[0.98] disabled:opacity-50 border-0 shadow-none"
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Checking in...</span>
              </span>
            ) : isCheckingPhone ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Checking details...</span>
              </span>
            ) : isReturningCustomer === true ? (
              'CONFIRM CHECK IN'
            ) : (
              'CHECK IN'
            )}
          </button>

          {isReturningCustomer === true ? (
            <button
              type="button"
              onClick={() => {
                setPhone('');
                setIsReturningCustomer(null);
                setExistingCustomerName(null);
                setPhoneError(null);
                setNameError(null);
              }}
              disabled={isSubmitting}
              className="w-full bg-m3-surface-container text-primary hover:bg-m3-surface-container-high transition-all rounded-full py-4 text-base font-bold tracking-wide border-0 shadow-none active:scale-[0.98]"
            >
              Different Number
            </button>
          ) : (
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="w-full bg-m3-surface-container text-primary hover:bg-m3-surface-container-high transition-all rounded-full py-4 text-base font-bold tracking-wide border-0 shadow-none active:scale-[0.98]"
            >
              CANCEL
            </button>
          )}
        </div>

        <div className="pt-2 text-center">
          <p className="text-xs text-muted leading-relaxed">
            Guest check-in guidelines apply. You may review our{" "}
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onOpenPolicy('terms');
              }}
              role="button"
              className="text-primary underline hover:text-primary-hover font-medium focus:outline-none focus:ring-1 focus:ring-primary rounded-sm"
            >
              Terms of Service
            </a>{" "}
            and{" "}
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onOpenPolicy('privacy');
              }}
              role="button"
              className="text-primary underline hover:text-primary-hover font-medium focus:outline-none focus:ring-1 focus:ring-primary rounded-sm"
            >
              Privacy Policy
            </a>
            .
          </p>
        </div>
      </form>
    </div>
  );
}

function CheckinResult({ result, onReset }: { result: ResultData, onReset: () => void }) {
  const [timeLeft, setTimeLeft] = useState(20);
  const onResetRef = useRef(onReset);
  useEffect(() => {
    onResetRef.current = onReset;
  }, [onReset]);
  const hasResetRef = useRef(false);

  useEffect(() => {
    if (timeLeft <= 0) {
      if (!hasResetRef.current) {
        hasResetRef.current = true;
        onResetRef.current();
      }
      return;
    }

    const timer = setTimeout(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [timeLeft]);

  return (
    <div className="relative bg-white/95 backdrop-blur-xl border-0 shadow-none p-8 md:p-12 rounded-[36px] flex flex-col items-center justify-center text-center w-full" role="alert" aria-live="assertive">
      <style>{`
        @keyframes circleSweep1s {
          0% { stroke-dashoffset: 113.1; }
          100% { stroke-dashoffset: 0; }
        }
      `}</style>

      {/* Small Circular Countdown in Top-Right Corner */}
      <div
        className="absolute top-5 right-5 sm:top-6 sm:right-6 flex items-center justify-center"
        title={`Auto-closing in ${timeLeft}s`}
      >
        <div className="relative w-8 h-8 flex items-center justify-center">
          <svg className="w-8 h-8 -rotate-90" viewBox="0 0 44 44">
            {/* Background Track Circle */}
            <circle
              cx="22"
              cy="22"
              r="18"
              fill="none"
              stroke="currentColor"
              className="text-m3-surface-container"
              strokeWidth="4"
            />
            {/* Sweeping Animated Circle that resets each second */}
            <circle
              key={timeLeft}
              cx="22"
              cy="22"
              r="18"
              fill="none"
              stroke="currentColor"
              className="text-primary animate-circle-sweep"
              strokeWidth="4"
              strokeDasharray="113.1"
              strokeDashoffset="113.1"
              strokeLinecap="round"
              style={{
                animation: 'circleSweep1s 1000ms linear forwards',
              }}
            />
          </svg>
          <span className="absolute font-mono font-black text-xs text-primary select-none">
            {timeLeft}
          </span>
        </div>
      </div>

      {result.type === 'success' && (
        <>
          <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
            <Check className="w-8 h-8" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">All Set</span>
          <h2 className="text-2xl sm:text-3xl font-bold font-sans text-primary mt-1 mb-2">Check-in Complete</h2>
          <p className="text-base text-muted mb-5">
            Thank you, <span className="font-bold text-foreground">{result.customerName}</span>. Please take a seat, our technician will be with you shortly.
          </p>

          {/* LOYALTY EVENT PROGRESS OR UNLOCKED REWARD */}
          {result.eventProgress && result.eventProgress.hasEvent && (
            <div className="w-full mb-6">
              {result.eventProgress.isUnlocked ? (
                <div className="w-full bg-gradient-to-br from-amber-50 via-purple-50 to-pink-50 border border-amber-300/80 rounded-3xl p-5 text-center space-y-2.5 animate-in zoom-in-95">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-extrabold uppercase tracking-wider">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span>Reward Unlocked</span>
                  </div>
                  <h3 className="text-xl font-extrabold text-foreground">
                    {result.eventProgress.rewardSummary}
                  </h3>
                  <p className="text-xs text-muted font-medium">
                    {result.eventProgress.message}
                  </p>
                  {result.eventProgress.claimCode && (
                    <div className="pt-1">
                      <div className="font-mono text-base font-black text-primary bg-white py-2 px-5 rounded-2xl border border-primary/20 inline-block tracking-widest shadow-2xs">
                        CLAIM CODE: {result.eventProgress.claimCode}
                      </div>
                    </div>
                  )}
                  <p className="text-[11px] text-muted pt-1">
                    Show this screen or give your phone number to the front desk at checkout to claim!
                  </p>
                </div>
              ) : result.eventProgress.triggerType === 'VISIT_COUNT' ? (
                <div className="w-full bg-m3-surface-container/50 rounded-3xl p-4 sm:p-5 text-center space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1 text-primary">
                      <Gift className="w-3.5 h-3.5" />
                      <span>{result.eventProgress.eventName}</span>
                    </span>
                    <span className="text-muted">
                      {result.eventProgress.currentVisits} of {result.eventProgress.targetVisits} visits
                    </span>
                  </div>

                  {/* Stamp Dots */}
                  <div className="flex items-center justify-center gap-2 py-1">
                    {Array.from({ length: result.eventProgress.targetVisits || 5 }).map((_, i) => {
                      const isFilled = i < (result.eventProgress?.currentVisits || 0);
                      return (
                        <div
                          key={i}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                            isFilled
                              ? 'bg-primary text-white scale-105 shadow-2xs'
                              : 'bg-white text-muted border border-m3-surface-container'
                          }`}
                        >
                          {isFilled ? '★' : i + 1}
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-xs font-medium text-foreground">
                    {result.eventProgress.message}
                  </p>
                </div>
              ) : (
                <div className="w-full bg-m3-surface-container/50 rounded-3xl p-4 sm:p-5 text-center space-y-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
                    <Gift className="w-3.5 h-3.5" />
                    <span>{result.eventProgress.eventName}</span>
                  </div>
                  <p className="text-xs font-medium text-muted">
                    {result.eventProgress.message}
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {result.type === 'already_checked_in' && (
        <>
          <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
            <Check className="w-8 h-8" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">Notice</span>
          <h2 className="text-2xl sm:text-3xl font-bold font-sans text-primary mt-1 mb-8">Already Checked In</h2>
        </>
      )}

      {result.type === 'error' && (
        <>
          <div className="w-16 h-16 rounded-full bg-red-50 text-error flex items-center justify-center mb-4">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-error">Unsuccessful</span>
          <h2 className="text-2xl sm:text-3xl font-bold font-sans text-foreground mt-1 mb-2">Check-in Failed</h2>
          <p className="text-base text-muted max-w-sm mb-8">{result.message}</p>
        </>
      )}

      <button
        type="button"
        onClick={() => {
          if (!hasResetRef.current) {
            hasResetRef.current = true;
            onReset();
          }
        }}
        className="rounded-full bg-primary text-white hover:bg-primary-hover px-10 py-3.5 text-sm font-bold border-0 shadow-none transition-all active:scale-[0.98] mt-2"
      >
        Done
      </button>
    </div>
  );
}

