'use client';

import React, { useState, useEffect, useRef } from 'react';
import { fetchApi, ApiError } from '@/lib/api-client';
import {
  Check,
  CircleCheckBig,
  AlertTriangle,
  Loader2,
  Award,
  Gift,
  ArrowRight,
  Phone,
  User,
} from 'lucide-react';
import { KioskPolicyModal, KioskPolicyType } from './KioskPolicyModal';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Progress } from '@/components/ui/Progress';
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

const KIOSK_CARD_CLASS =
  'bg-white/65 backdrop-blur-md border border-slate-200/80 rounded-2xl shadow-[0_24px_60px_-15px_rgba(17,17,17,0.14)]';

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

  const [businessName, setBusinessName] = useState('VIP Nails & Spa');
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
    return <div className="relative z-10 flex flex-col items-center justify-center min-h-screen w-full" />;
  }

  if (authState === 'unauthenticated') {
    return (
      <div className="arc-ui-ops relative z-10 flex flex-col items-center justify-center min-h-screen w-full px-4 sm:px-8">
        <div className={`${KIOSK_CARD_CLASS} p-10 sm:p-14 text-center max-w-xl w-full`}>
          <span className="text-xs sm:text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">
            Kiosk Setup Required
          </span>
          <h2 className="text-3xl sm:text-4xl font-display font-semibold text-slate-900 mt-2.5 mb-3">
            Device Not Enrolled
          </h2>
          <p className="text-base sm:text-lg text-slate-600 mb-9">
            This tablet is not linked to {businessName} yet.
          </p>
          <a
            href="/checkin/setup"
            className="inline-flex items-center justify-center bg-slate-900 text-white rounded-lg px-9 py-4 text-base sm:text-lg font-semibold uppercase tracking-wider transition-all hover:bg-black active:scale-[0.99]"
          >
            Set Up Kiosk
          </a>
        </div>
      </div>
    );
  }

  if (authState === 'revoked') {
    return (
      <div className="arc-ui-ops relative z-10 flex flex-col items-center justify-center min-h-screen w-full px-4 sm:px-8">
        <div className={`${KIOSK_CARD_CLASS} p-10 sm:p-14 text-center max-w-xl w-full`}>
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto mb-5">
            <AlertTriangle className="w-7 h-7 sm:w-8 sm:h-8" />
          </div>
          <span className="text-xs sm:text-sm font-semibold uppercase tracking-[0.2em] text-red-600">
            Access Revoked
          </span>
          <h2 className="text-3xl sm:text-4xl font-display font-semibold text-slate-900 mt-2 mb-3">
            Device Disconnected
          </h2>
          <p className="text-base sm:text-lg text-slate-600 mb-9">
            Please ask salon management to issue a new setup code.
          </p>
          <a
            href="/checkin/setup"
            className="inline-flex items-center justify-center bg-white border border-slate-300 text-slate-900 hover:bg-slate-50 hover:border-slate-900 rounded-lg px-9 py-4 text-base sm:text-lg font-semibold uppercase tracking-wider transition-all"
          >
            Reconnect Device
          </a>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="arc-ui-ops relative z-10 flex flex-col items-center justify-center min-h-screen w-full px-4 sm:px-8 lg:px-10 py-3 sm:py-5">
        <div
          className={`w-full max-w-2xl transition-all duration-300 ease-in-out ${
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
            <CheckinResult
              result={resultData}
              onReset={handleReset}
            />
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
      <div className={`${KIOSK_CARD_CLASS} overflow-hidden max-w-xl w-full`}>
        <div className="p-10 sm:p-14 md:p-16 flex flex-col items-center">
          <span className="text-xs sm:text-sm font-semibold tracking-[0.28em] text-blue-600 uppercase">
            Welcome to
          </span>
          <h1 className="text-4xl sm:text-5xl md:text-[52px] font-display font-semibold text-slate-900 tracking-wide mt-2.5 uppercase leading-tight">
            {businessName}
          </h1>
          <div className="w-16 h-px bg-blue-600/35 mt-5 mb-8" />

          {activeEvent?.hasEvent && activeEvent.bannerMessage && (
            <div className="mb-8 flex items-center justify-center gap-2.5 text-center animate-in fade-in duration-200">
              <Gift className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
              <p className="text-sm sm:text-base font-medium text-slate-900 leading-snug">
                {activeEvent.bannerMessage}
              </p>
            </div>
          )}

          <Button
            type="button"
            variant="primary"
            size="xl"
            onClick={onClick}
            className="group w-full uppercase tracking-[0.1em]"
            aria-label="Start Check In"
          >
            <span>TAP TO CHECK IN</span>
            <ArrowRight className="w-6 h-6 text-blue-400 transition-transform group-hover:translate-x-0.5" />
          </Button>

          <p className="text-xs sm:text-sm text-slate-600 mt-7">
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onOpenPolicy('terms');
              }}
              role="button"
              className="hover:text-slate-900 underline underline-offset-2 transition-colors focus:outline-none rounded-sm"
            >
              Terms of Service
            </a>
            <span className="mx-2 text-slate-300">&bull;</span>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onOpenPolicy('privacy');
              }}
              role="button"
              className="hover:text-slate-900 underline underline-offset-2 transition-colors focus:outline-none rounded-sm"
            >
              Privacy Policy
            </a>
          </p>
        </div>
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
    <div className={`${KIOSK_CARD_CLASS} overflow-hidden w-full`}>
      <div className="p-5 sm:p-7">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="phone" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Phone Number
            </label>
            <div className="relative">
              <Phone className="w-5 h-5 text-slate-500 absolute left-4 top-3.5 sm:top-4 pointer-events-none z-10" />
              <Input
                id="phone"
                type="tel"
                value={phone}
                onChange={handlePhoneChange}
                placeholder="(555) 555-5555"
                error={phoneError ?? undefined}
                className="pl-11 py-2.5 sm:py-3 h-auto text-lg sm:text-xl font-medium"
                required
                autoFocus
                disabled={isSubmitting || isReturningCustomer === true}
              />
              {isCheckingPhone && (
                <div className="absolute right-3 top-2.5 sm:top-3 flex items-center gap-2 text-xs text-slate-900 font-semibold bg-white px-2.5 py-1.5 rounded-md border border-slate-200 z-10">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  <span>Looking up...</span>
                </div>
              )}
            </div>
          </div>

          {/* RETURNING CUSTOMER: Refined Concierge Recognition Banner */}
          {isReturningCustomer === true && existingCustomerName && (
            <div className="rounded-lg bg-white/85 backdrop-blur-sm border border-slate-200 p-3.5 sm:p-4 text-left animate-in fade-in zoom-in-95 duration-200">
              <div className="min-w-0">
                <Badge tone="info" size="sm" className="uppercase tracking-[0.14em]">
                  Returning Guest
                </Badge>
                <h3 className="text-xl sm:text-2xl font-sans font-semibold text-slate-900 mt-1.5 tracking-tight">
                  Welcome back, {existingCustomerName}
                </h3>
                {!hasActiveConsent && (
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-snug">
                    We&apos;ve updated our Terms of Service. Please review and agree below to continue.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* NEW CUSTOMER: Name input appears */}
          {isReturningCustomer === false && (
            <div className="flex flex-col gap-1.5 animate-in fade-in duration-200">
              <label htmlFor="name" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Full Name
              </label>
              <div className="relative">
                <User className="w-5 h-5 text-slate-500 absolute left-4 top-3.5 sm:top-4 pointer-events-none z-10" />
                <Input
                  ref={nameInputRef}
                  id="name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder="e.g. Jane Doe"
                  error={nameError ?? undefined}
                  className="pl-11 py-2.5 sm:py-3 h-auto text-lg sm:text-xl font-medium"
                  required
                  disabled={isSubmitting}
                />
              </div>
            </div>
          )}

          {/* Mandatory Terms of Service Agreement Checkbox */}
          {!hasActiveConsent ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-start gap-2 p-2.5 sm:p-3 rounded-lg bg-white/80 hover:bg-white backdrop-blur-sm transition-colors border border-slate-200">
                <Checkbox
                  id="kiosk-terms-checkbox"
                  checked={acceptedTerms}
                  onCheckedChange={(checkedState) => {
                    const isChecked = checkedState === true;
                    setAcceptedTerms(isChecked);
                    if (isChecked) {
                      setTermsError(null);
                      setFormApiError(null);
                    }
                  }}
                  aria-required="true"
                  aria-invalid={!!termsError}
                  aria-describedby={termsError ? "kiosk-terms-error" : undefined}
                  disabled={isSubmitting}
                />
                <label
                  htmlFor="kiosk-terms-checkbox"
                  className="pt-2 text-xs sm:text-sm text-slate-900 leading-snug cursor-pointer select-none"
                >
                  I have reviewed and agree to the{' '}
                  <a
                    href="/terms"
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenPolicy('terms');
                    }}
                    role="button"
                    className="text-slate-900 font-semibold underline underline-offset-2 hover:text-blue-600 focus:outline-none rounded-sm"
                  >
                    Terms of Service
                  </a>{' '}
                  <span className="text-[11px] text-slate-600 block sm:inline">
                    (Version: {CURRENT_TOS_VERSION} &bull; Effective: {CURRENT_TOS_EFFECTIVE_DATE})
                  </span>{' '}
                  and acknowledge the{' '}
                  <a
                    href="/privacy"
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenPolicy('privacy');
                    }}
                    role="button"
                    className="text-slate-900 font-semibold underline underline-offset-2 hover:text-blue-600 focus:outline-none rounded-sm"
                  >
                    Privacy Policy
                  </a>
                  .
                </label>
              </div>
              {termsError && (
                <p
                  id="kiosk-terms-error"
                  role="alert"
                  className="text-xs font-semibold text-red-600 px-0.5 mt-0.5 animate-in fade-in"
                >
                  {termsError}
                </p>
              )}
              {formApiError && (
                <div id="kiosk-form-api-error">
                  <Alert
                    type="error"
                    message={formApiError}
                    action={
                      <button
                        type="button"
                        onClick={() => onOpenPolicy('terms')}
                        className="mt-1 text-slate-900 underline font-semibold text-xs inline-block cursor-pointer"
                      >
                        Review current Terms of Service
                      </button>
                    }
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="text-center pt-1 text-xs text-slate-600">
              <span>
                By confirming, you agree to our{' '}
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenPolicy('terms');
                  }}
                  role="button"
                  className="text-slate-900 underline underline-offset-2 hover:text-blue-600"
                >
                  Terms of Service
                </a>{' '}
                &bull;{' '}
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenPolicy('privacy');
                  }}
                  role="button"
                  className="text-slate-900 underline underline-offset-2 hover:text-blue-600"
                >
                  Privacy Policy
                </a>
              </span>
            </div>
          )}

          <div className="flex flex-col gap-2.5 mt-0.5">
            <Button
              type="submit"
              variant="primary"
              size="xl"
              isLoading={isSubmitting}
              disabled={isSubmitting || isCheckingPhone}
              className="w-full uppercase tracking-wider"
            >
              {isSubmitting ? (
                'Checking in...'
              ) : isCheckingPhone ? (
                <span className="inline-flex items-center gap-2.5">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Checking details...</span>
                </span>
              ) : isReturningCustomer === true ? (
                'CONFIRM CHECK IN'
              ) : (
                'CHECK IN'
              )}
            </Button>

            {isReturningCustomer === true ? (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => {
                  setPhone('');
                  setIsReturningCustomer(null);
                  setExistingCustomerName(null);
                  setPhoneError(null);
                  setNameError(null);
                }}
                disabled={isSubmitting}
                className="w-full min-h-14 text-base sm:text-lg font-semibold tracking-wide"
              >
                Use Different Number
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={onCancel}
                disabled={isSubmitting}
                className="w-full min-h-14 text-base sm:text-lg font-semibold uppercase tracking-wider"
              >
                CANCEL
              </Button>
            )}
          </div>

          <div className="pt-0.5 text-center">
            <p className="text-xs text-slate-600 leading-snug">
              Guest check-in guidelines apply. Review our{' '}
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenPolicy('terms');
                }}
                role="button"
                className="text-slate-900 underline underline-offset-2 hover:text-blue-600 font-medium focus:outline-none rounded-sm"
              >
                Terms of Service
              </a>{' '}
              and{' '}
              <a
                href="/privacy"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenPolicy('privacy');
                }}
                role="button"
                className="text-slate-900 underline underline-offset-2 hover:text-blue-600 font-medium focus:outline-none rounded-sm"
              >
                Privacy Policy
              </a>
              .
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}

function CheckinResult({
  result,
  onReset,
}: {
  result: ResultData;
  onReset: () => void;
}) {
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

  const targetVisits = result.eventProgress?.targetVisits || 5;
  const currentVisits = result.eventProgress?.currentVisits || 0;
  const visitProgressPct = Math.min(100, Math.round((currentVisits / targetVisits) * 100));

  return (
    <div
      className={`relative ${KIOSK_CARD_CLASS} overflow-hidden w-full`}
      role="alert"
      aria-live="assertive"
    >
      <style>{`
        @keyframes circleSweep1s {
          0% { stroke-dashoffset: 113.1; }
          100% { stroke-dashoffset: 0; }
        }
      `}</style>

      {/* Top-right Countdown Overlay */}
      <div
        className="absolute top-4 right-4 sm:top-5 sm:right-5 flex items-center gap-2 shrink-0"
        title={`Auto-closing in ${timeLeft}s`}
      >
        <div className="relative w-9 h-9 flex items-center justify-center">
          <svg className="w-9 h-9 -rotate-90" viewBox="0 0 44 44">
            <circle
              cx="22"
              cy="22"
              r="18"
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="3.5"
            />
            <circle
              key={timeLeft}
              cx="22"
              cy="22"
              r="18"
              fill="none"
              stroke="#111111"
              className="animate-circle-sweep"
              strokeWidth="3.5"
              strokeDasharray="113.1"
              strokeDashoffset="113.1"
              strokeLinecap="round"
              style={{
                animation: 'circleSweep1s 1000ms linear forwards',
              }}
            />
          </svg>
          <span className="absolute font-mono font-bold text-xs tabular-nums text-slate-900 select-none">
            {timeLeft}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="px-6 py-6 sm:px-8 sm:py-7 flex flex-col items-center text-center">
        {result.type === 'success' && (
          <>
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-emerald-500/15 border border-emerald-500/30 p-1.5 flex items-center justify-center mb-3 animate-in zoom-in-90 duration-300">
              <div className="w-full h-full rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/25">
                <CircleCheckBig className="w-8 h-8 sm:w-9 sm:h-9 stroke-[2]" />
              </div>
            </div>

            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-blue-600">
              Check-In Confirmed
            </span>
            <h2 className="text-2xl sm:text-3xl font-sans font-semibold text-slate-900 tracking-tight mt-1">
              Welcome, {result.customerName}
            </h2>

            {/* LOYALTY EVENT PROGRESS OR UNLOCKED REWARD */}
            {result.eventProgress && result.eventProgress.hasEvent && (
              <div className="w-full mt-5">
                {result.eventProgress.isUnlocked ? (
                  <div className="w-full rounded-xl bg-slate-950 text-white border border-blue-500/30 p-4 sm:p-5 text-left animate-in zoom-in-95">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-blue-400">
                        <Award className="w-4 h-4 text-blue-400" />
                        <span>VIP Reward Unlocked</span>
                      </span>
                      <Badge tone="info" size="sm" className="uppercase tracking-wider">
                        Ready to Redeem
                      </Badge>
                    </div>

                    <h3 className="text-xl sm:text-2xl font-display font-semibold text-white mt-2 leading-snug">
                      {result.eventProgress.rewardSummary}
                    </h3>
                    {result.eventProgress.message && (
                      <p className="text-xs sm:text-sm text-white/75 mt-1 leading-snug">
                        {result.eventProgress.message}
                      </p>
                    )}

                    {result.eventProgress.claimCode && (
                      <div className="mt-3 rounded-lg bg-white/10 border border-blue-500/35 px-3.5 py-2 flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-white/70">
                          Claim Code
                        </span>
                        <span className="font-mono text-base sm:text-lg font-bold tracking-[0.2em] text-blue-400">
                          {result.eventProgress.claimCode}
                        </span>
                      </div>
                    )}

                    <p className="text-xs text-white/65 mt-2.5">
                      Present this code or your phone number at checkout to claim.
                    </p>
                  </div>
                ) : result.eventProgress.triggerType === 'VISIT_COUNT' ? (
                  <div className="w-full rounded-xl bg-white/85 border border-slate-200/80 px-4 py-3.5 sm:px-5 sm:py-4 text-left">
                    <div className="flex items-center justify-between gap-3 mb-2.5">
                      <span className="inline-flex items-center gap-2 min-w-0 text-sm font-semibold text-slate-900">
                        <Gift className="w-4 h-4 text-blue-600 shrink-0" />
                        <span className="truncate">{result.eventProgress.eventName}</span>
                      </span>
                      <Badge tone="info" size="sm" className="shrink-0 tabular-nums">
                        {currentVisits} / {targetVisits} visits
                      </Badge>
                    </div>

                    <Progress
                      value={visitProgressPct}
                      max={100}
                      aria-label={result.eventProgress.eventName ?? 'Visit progress'}
                    />

                    {result.eventProgress.message && (
                      <p className="text-xs sm:text-sm text-slate-600 mt-2.5 leading-snug">
                        {result.eventProgress.message}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="w-full rounded-xl bg-white/85 border border-slate-200/80 px-4 py-3.5 text-left flex items-start gap-3">
                    <div className="w-9 h-9 rounded-md bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                      <Gift className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">
                        {result.eventProgress.eventName}
                      </div>
                      {result.eventProgress.message && (
                        <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-snug">
                          {result.eventProgress.message}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {result.type === 'already_checked_in' && (
          <>
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg bg-slate-900 text-blue-400 flex items-center justify-center mb-4">
              <Check className="w-7 h-7 sm:w-8 sm:h-8 stroke-[2.5]" />
            </div>
            <Badge tone="info" size="md" className="uppercase tracking-[0.18em]">
              Active Queue
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-display font-semibold text-slate-900 mt-2 mb-2">
              Already Checked In
            </h2>
            <p className="text-sm sm:text-base text-slate-600 max-w-md leading-relaxed">
              Your check-in is already confirmed. Please relax and our team will call your name shortly.
            </p>
          </>
        )}

        {result.type === 'error' && (
          <>
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-7 h-7 sm:w-8 sm:h-8" />
            </div>
            <span className="text-xs sm:text-sm font-semibold uppercase tracking-[0.22em] text-red-600">
              Check-In Notice
            </span>
            <h2 className="text-2xl sm:text-3xl font-display font-semibold text-slate-900 mt-2 mb-2">
              Unable to Check In
            </h2>
            <p className="text-sm sm:text-base text-slate-600 max-w-md leading-relaxed">
              {result.message}
            </p>
          </>
        )}

        <Button
          type="button"
          variant="primary"
          size="lg"
          onClick={() => {
            if (!hasResetRef.current) {
              hasResetRef.current = true;
              onReset();
            }
          }}
          className="w-full mt-4 uppercase tracking-[0.12em]"
        >
          Done
        </Button>

        <p className="text-xs text-slate-500 mt-2.5 tabular-nums">
          Returning to welcome screen in {timeLeft}s
        </p>
      </div>
    </div>
  );
}
