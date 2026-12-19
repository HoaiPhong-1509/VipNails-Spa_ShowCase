"use client";

import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { TermsContent } from "../legal/TermsContent";
import { PrivacyContent } from "../legal/PrivacyContent";
import { Button } from "../ui/Button";
import { SegmentedControl } from "../ui/SegmentedControl";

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
      className="arc-ui-ops fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 md:p-8 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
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
        className="w-full max-w-3xl max-h-[90vh] max-h-[90dvh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-slate-900 animate-in zoom-in-95 duration-200"
      >
        <h2 id="kiosk-policy-title" className="sr-only">
          {title}
        </h2>

        {/* Sticky Tab Switcher & Close Button Row */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 sm:px-8 py-3 sticky top-0 z-20 shrink-0">
          <SegmentedControl
            label="Policy document"
            value={activePolicy}
            onValueChange={(next) => setActivePolicy(next as KioskPolicyType)}
            options={[
              { value: "terms", label: "Terms of Service" },
              { value: "privacy", label: "Privacy Policy" },
            ]}
          />

          {/* Close button with large touch target (>= 44px) for touch screens */}
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="w-11 h-11 rounded-lg bg-white border border-slate-200 hover:border-slate-900 active:scale-95 text-slate-900 flex items-center justify-center transition-all focus:outline-none shrink-0 cursor-pointer"
          >
            <X size={20} className="stroke-[2]" />
          </button>
        </div>

        {/* Scrollable Content Body with independent scrolling */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 text-sm sm:text-base leading-relaxed overscroll-contain bg-white">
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
        <div className="px-5 sm:px-8 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
          <span className="text-xs text-slate-600 hidden sm:inline">
            Tap outside or click Close to return to check-in
          </span>
          <Button
            type="button"
            variant="primary"
            size="lg"
            onClick={onClose}
            className="w-full sm:w-auto px-8 uppercase tracking-wider"
          >
            CLOSE
          </Button>
        </div>
      </div>
    </div>
  );
}
