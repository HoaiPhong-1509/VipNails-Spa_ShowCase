"use client";

import React, { useEffect, useRef, useState } from "react";
import { X, FileText, Shield } from "lucide-react";
import { TermsContent } from "../legal/TermsContent";
import { PrivacyContent } from "../legal/PrivacyContent";

export type KioskPolicyType = "terms" | "privacy";

export interface KioskPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialType?: KioskPolicyType;
}

export function KioskPolicyModal({
  isOpen,
  onClose,
  initialType = "terms",
}: KioskPolicyModalProps) {
  const [activePolicy, setActivePolicy] = useState<KioskPolicyType>(initialType);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  const [prevOpenState, setPrevOpenState] = useState({ isOpen, initialType });
  if (isOpen !== prevOpenState.isOpen || initialType !== prevOpenState.initialType) {
    setPrevOpenState({ isOpen, initialType });
    if (isOpen) {
      setActivePolicy(initialType);
    }
  }

  // Focus management, Escape key listener, and body scroll lock
  useEffect(() => {
    if (!isOpen) return;

    previousActiveElementRef.current = document.activeElement as HTMLElement | null;

    // Lock body scroll
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Focus close button on open
    const focusTimer = setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      // Trap focus inside modal
      if (e.key === "Tab" && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
      // Restore focus to trigger element
      previousActiveElementRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isTerms = activePolicy === "terms";
  const title = isTerms ? "Terms of Service" : "Privacy Policy";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 md:p-8 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      aria-hidden={!isOpen}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kiosk-policy-title"
        className="w-full max-w-3xl max-h-[90vh] max-h-[90dvh] bg-surface rounded-[28px] sm:rounded-[36px] shadow-2xl border border-default flex flex-col overflow-hidden text-foreground animate-in zoom-in-95 duration-200"
      >
        {/* Sticky Header with prominent, easy-to-tap Close button */}
        <div className="flex items-center justify-between px-5 sm:px-8 py-4 sm:py-5 border-b border-default bg-surface sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-accent/10 text-accent flex items-center justify-center shrink-0">
              {isTerms ? <FileText size={20} /> : <Shield size={20} />}
            </div>
            <div>
              <h2
                id="kiosk-policy-title"
                className="text-lg sm:text-2xl font-bold font-sans text-primary tracking-tight leading-tight"
              >
                {title}
              </h2>
              <p className="text-xs text-muted">
                VIP Nails &amp; Spa &bull; Shelby, North Carolina
              </p>
            </div>
          </div>

          {/* Close button with large touch target (48x48px) for iPad touch screen */}
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-secondary/20 hover:bg-secondary/40 active:scale-95 text-primary flex items-center justify-center transition-all focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 shrink-0"
          >
            <X size={22} className="stroke-[2.5]" />
          </button>
        </div>

        {/* Tab switcher inside modal for easy toggling between Terms & Privacy */}
        <div className="flex border-b border-default bg-secondary/10 px-5 sm:px-8 py-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActivePolicy("terms")}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all focus:outline-none focus:ring-1 focus:ring-primary ${
              isTerms
                ? "bg-primary text-white shadow-sm"
                : "text-muted hover:text-primary hover:bg-surface"
            }`}
          >
            Terms of Service
          </button>
          <button
            type="button"
            onClick={() => setActivePolicy("privacy")}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all focus:outline-none focus:ring-1 focus:ring-primary ${
              !isTerms
                ? "bg-primary text-white shadow-sm"
                : "text-muted hover:text-primary hover:bg-surface"
            }`}
          >
            Privacy Policy
          </button>
        </div>

        {/* Scrollable Content Body with independent scrolling */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 text-sm sm:text-base leading-relaxed overscroll-contain">
          {isTerms ? (
            <TermsContent
              showHeader={false}
              onNavigatePolicy={(policy) => setActivePolicy(policy)}
            />
          ) : (
            <PrivacyContent
              showHeader={false}
              onNavigatePolicy={(policy) => setActivePolicy(policy)}
            />
          )}
        </div>

        {/* Sticky Footer with a clear Close button */}
        <div className="px-5 sm:px-8 py-3.5 border-t border-default bg-surface/80 backdrop-blur-md flex items-center justify-between shrink-0">
          <span className="text-xs text-muted hidden sm:inline">
            Tap outside or click Close to return to check-in
          </span>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-8 py-3 rounded-full bg-primary text-white font-bold text-sm tracking-wide hover:bg-primary-hover active:scale-98 transition-all focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            CLOSE
          </button>
        </div>
      </div>
    </div>
  );
}
