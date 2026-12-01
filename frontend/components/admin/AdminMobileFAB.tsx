"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Plus, X, Check, ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";

export interface MobileFabFilterOption {
  value: string;
  label: string;
}

export interface MobileFabFilterGroup {
  id: string;
  title: string;
  value: string;
  activeLabel?: string;
  options: MobileFabFilterOption[];
  onChange: (value: string) => void;
}

export interface MobileFabAction {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; size?: number }>;
  onClick?: () => void;
  variant?: "primary" | "secondary";
}

export interface AdminMobileFABProps {
  /** Individual page actions such as "+ Add Admin", "Refresh" */
  actions?: MobileFabAction[];
  /** Grouped page filters. Automatically consolidated into ONE single "Filters" pill */
  filters?: MobileFabFilterGroup[];
  /** Optional callback to reset all filters at once */
  onResetAllFilters?: () => void;
}

export function AdminMobileFAB({
  actions = [],
  filters = [],
  onResetAllFilters,
}: AdminMobileFABProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [isFilterListOpen, setIsFilterListOpen] = React.useState(false);
  const [selectedFilterGroup, setSelectedFilterGroup] = React.useState<MobileFabFilterGroup | null>(null);

  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  // Close menus on Escape key
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedFilterGroup) {
          setSelectedFilterGroup(null);
        } else if (isFilterListOpen) {
          setIsFilterListOpen(false);
        } else if (isOpen) {
          setIsOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isFilterListOpen, selectedFilterGroup]);

  // Lock body scroll when any Bottom Sheet panel is open
  React.useEffect(() => {
    if (isFilterListOpen || selectedFilterGroup) {
      const originalStyle = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalStyle;
      };
    }
  }, [isFilterListOpen, selectedFilterGroup]);

  if (!mounted) return null;

  const hasFilters = filters.length > 0;
  const activeFiltersCount = filters.filter((f) => f.value !== "ALL" && f.value !== "").length;
  const hasAnyActiveFilter = activeFiltersCount > 0;

  if (actions.length === 0 && !hasFilters) return null;

  const handleResetAll = () => {
    if (onResetAllFilters) {
      onResetAllFilters();
    } else {
      filters.forEach((f) => f.onChange("ALL"));
    }
    setSelectedFilterGroup(null);
    setIsFilterListOpen(false);
    setIsOpen(false);
  };

  return (
    <div className="md:hidden">
      {/* 1. Backdrop Overlay when Speed Dial is open */}
      {isOpen && !isFilterListOpen && !selectedFilterGroup && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* 2. Speed Dial Menu Items (Stacked vertically above the FAB) */}
      {isOpen && !isFilterListOpen && !selectedFilterGroup && (
        <div
          role="menu"
          aria-label="Mobile Quick Actions"
          className="fixed bottom-36 right-4 z-40 flex flex-col-reverse items-end gap-2.5 animate-in fade-in slide-in-from-bottom-3 duration-150"
        >
          {/* A. Single Consolidated "Filters" Pill (If filters exist on this page) */}
          {hasFilters && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                setIsFilterListOpen(true);
              }}
              className="group flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold bg-blue-200 hover:bg-blue-300/80 text-blue-950 active:scale-95 transition-all cursor-pointer select-none"
            >
              <SlidersHorizontal size={15} className="text-blue-600 shrink-0 stroke-[2.2]" />
              <span className="tracking-tight">Filters</span>
              {hasAnyActiveFilter && (
                <span className="w-5 h-5 min-w-5 rounded-full bg-red-600 text-white text-[11px] font-bold inline-flex items-center justify-center leading-none text-center select-none shrink-0 ml-0.5 shadow-2xs">
                  <span className="translate-y-[1.5px] tabular-nums">{activeFiltersCount}</span>
                </span>
              )}
            </button>
          )}

          {/* B. Action Pills (Create, Refresh, etc.) */}
          {actions.map((act) => {
            const Icon = act.icon;

            return (
              <button
                key={act.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  if (act.onClick) {
                    act.onClick();
                    setIsOpen(false);
                  }
                }}
                className="group flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold bg-blue-200 hover:bg-blue-300/80 text-blue-950 active:scale-95 transition-all cursor-pointer select-none"
              >
                <Icon size={15} className="text-blue-600 shrink-0 stroke-[2.2]" />
                <span className="tracking-tight">{act.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. Main Floating Action Button (FAB) — Always keeps original blue background */}
      <button
        type="button"
        aria-label={isOpen ? "Close actions menu" : "Open actions menu"}
        aria-expanded={isOpen}
        onClick={() => {
          if (isFilterListOpen || selectedFilterGroup) {
            setIsFilterListOpen(false);
            setSelectedFilterGroup(null);
          } else {
            setIsOpen((prev) => !prev);
          }
        }}
        className="fixed bottom-20 right-4 z-40 w-13 h-13 rounded-full flex items-center justify-center cursor-pointer transition-all duration-200 active:scale-95 shadow-lg select-none bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/35"
      >
        <Plus
          size={22}
          className={`stroke-[2.4] transition-transform duration-200 ${
            isOpen ? "rotate-45" : ""
          }`}
        />

        {/* Active Filter Count Badge on FAB (Red Circle with Centered White Number) */}
        {!isOpen && hasAnyActiveFilter && (
          <span
            className="absolute -top-1 -right-1 w-5 h-5 min-w-5 rounded-full bg-red-600 text-white text-[11px] font-bold inline-flex items-center justify-center leading-none text-center ring-2 ring-white shadow-xs pointer-events-none select-none"
            title={`${activeFiltersCount} active filter(s)`}
          >
            <span className="translate-y-[1.5px] tabular-nums">{activeFiltersCount}</span>
          </span>
        )}
      </button>

      {/* 4. PANEL 1: Filter Categories List (Slides up from bottom when "Filters" pill is tapped) */}
      {isFilterListOpen &&
        !selectedFilterGroup &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
            {/* Backdrop Overlay */}
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
              onClick={() => setIsFilterListOpen(false)}
              aria-hidden="true"
            />

            {/* Bottom Sheet Panel Container */}
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Filter Categories"
              className="relative z-10 w-full bg-slate-50 rounded-t-3xl shadow-2xl border-t border-slate-200/80 animate-in slide-in-from-bottom duration-300 max-h-[80vh] flex flex-col p-4 pb-8"
            >
              {/* Drag Handle & Header */}
              <div className="pt-1 pb-3 px-1 flex flex-col items-center shrink-0 border-b border-slate-200/60">
                <div className="w-10 h-1 bg-slate-300 rounded-full mb-3" />
                <div className="w-full flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-900 text-sm">Filters</h3>
                    {hasAnyActiveFilter && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700">
                        {activeFiltersCount} active
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {hasAnyActiveFilter && (
                      <button
                        type="button"
                        onClick={handleResetAll}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer px-2 py-1 rounded hover:bg-blue-50"
                      >
                        Reset all
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsFilterListOpen(false)}
                      className="w-7 h-7 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center text-xs transition-colors cursor-pointer active:scale-95"
                      aria-label="Close"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* List of filter categories (iOS Inset Grouped Table View like More page) */}
              <div className="overflow-y-auto max-h-[60vh] flex-grow thin-scrollbar py-3">
                <div className="bg-white rounded-2xl overflow-hidden divide-y divide-slate-100">
                  {filters.map((fg) => {
                    const isFgActive = fg.value !== "ALL" && fg.value !== "";
                    const currentLabel =
                      fg.activeLabel ||
                      fg.options.find((o) => String(o.value) === String(fg.value))?.label ||
                      "All";

                    return (
                      <button
                        key={fg.id}
                        type="button"
                        onClick={() => setSelectedFilterGroup(fg)}
                        className="group w-full flex items-center justify-between px-4 h-13 bg-white hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer text-left"
                      >
                        <span className="text-[15px] font-normal text-slate-900 group-hover:text-blue-600 transition-colors truncate pr-2">
                          {fg.title}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                          <span
                            className={`text-sm truncate max-w-[150px] ${
                              isFgActive ? "text-blue-600 font-medium" : "text-slate-400 font-normal"
                            }`}
                          >
                            {currentLabel}
                          </span>
                          <ChevronRight
                            className="h-4 w-4 text-slate-300 group-hover:text-slate-500 transition-colors shrink-0"
                            aria-hidden="true"
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 5. PANEL 2: Specific Filter Options (Slides up from bottom when a filter category is tapped) */}
      {selectedFilterGroup &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
            {/* Backdrop Overlay */}
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
              onClick={() => {
                setSelectedFilterGroup(null);
                setIsFilterListOpen(false);
              }}
              aria-hidden="true"
            />

            {/* Bottom Sheet Panel Container */}
            <div
              role="dialog"
              aria-modal="true"
              aria-label={selectedFilterGroup.title}
              className="relative z-10 w-full bg-slate-50 rounded-t-3xl shadow-2xl border-t border-slate-200/80 animate-in slide-in-from-bottom duration-300 max-h-[80vh] flex flex-col p-4 pb-8"
            >
              {/* Drag Handle & Header */}
              <div className="pt-1 pb-3 px-1 flex flex-col items-center shrink-0 border-b border-slate-200/60">
                <div className="w-10 h-1 bg-slate-300 rounded-full mb-3" />
                <div className="w-full flex justify-between items-center">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedFilterGroup(null)}
                      className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer pr-1"
                      aria-label="Back to filters list"
                    >
                      <ChevronLeft size={16} />
                      <span>Back</span>
                    </button>
                    <span className="text-slate-300">|</span>
                    <h3 className="font-semibold text-slate-900 text-sm truncate max-w-[170px]">
                      {selectedFilterGroup.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedFilterGroup.value !== "ALL" && selectedFilterGroup.value !== "" && (
                      <button
                        type="button"
                        onClick={() => {
                          selectedFilterGroup.onChange("ALL");
                          setSelectedFilterGroup(null);
                          setIsFilterListOpen(false);
                        }}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer px-2 py-1 rounded hover:bg-blue-50"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFilterGroup(null);
                        setIsFilterListOpen(false);
                      }}
                      className="w-7 h-7 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center text-xs transition-colors cursor-pointer active:scale-95"
                      aria-label="Close"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Dynamic Options List: iOS Inset Grouped Table View */}
              <div className="overflow-y-auto max-h-[60vh] flex-grow thin-scrollbar py-3">
                <div className="bg-white rounded-2xl overflow-hidden divide-y divide-slate-100">
                  {selectedFilterGroup.options.map((opt) => {
                    const isSelected = String(opt.value) === String(selectedFilterGroup?.value);

                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          selectedFilterGroup.onChange(String(opt.value));
                          setSelectedFilterGroup(null);
                          setIsFilterListOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-4 h-12 text-left transition-colors bg-white hover:bg-slate-50 active:bg-slate-100 cursor-pointer"
                      >
                        <span
                          className={`truncate text-[15px] ${
                            isSelected ? "text-blue-600 font-semibold" : "text-slate-900 font-normal"
                          }`}
                        >
                          {opt.label}
                        </span>
                        {isSelected && (
                          <Check size={16} className="text-blue-600 stroke-[2.2] shrink-0 ml-2" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
