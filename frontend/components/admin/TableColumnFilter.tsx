"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ChevronsUpDown, Check, X } from "lucide-react";

export interface TableColumnFilterOption {
  value: string;
  label: string;
}

export interface TableColumnFilterProps {
  title: string;
  value: string;
  onChange: (value: string) => void;
  options: TableColumnFilterOption[];
  align?: "left" | "right";
  className?: string;
  /** Whether to show a compact active value badge beside the title */
  showActiveBadge?: boolean;
}

export function TableColumnFilter({
  title,
  value,
  onChange,
  options,
  align = "left",
  className = "",
  showActiveBadge = true,
}: TableColumnFilterProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [menuCoords, setMenuCoords] = React.useState<{ top: number; left: number; right?: number } | null>(null);

  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const sheetRef = React.useRef<HTMLDivElement>(null);

  const isActive = value !== "ALL" && value !== "" && value !== undefined;
  const activeOption = options.find((opt) => String(opt.value) === String(value));

  // Compute popup position relative to viewport
  const updatePosition = React.useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const dropdownWidth = 170;

    let left = rect.left;
    if (align === "right" || rect.left + dropdownWidth > window.innerWidth - 12) {
      left = Math.max(12, rect.right - dropdownWidth);
    }

    setMenuCoords({
      top: rect.bottom + 6,
      left,
    });
  }, [align]);

  const toggleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isOpen) {
      updatePosition();
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  // Close on outside click
  React.useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    }

    function handleScrollOrResize() {
      setIsOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen]);

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div className={`inline-flex items-center gap-1.5 select-none ${className}`}>
      {/* Title */}
      <span
        onClick={toggleOpen}
        className={`text-[10px] font-medium cursor-pointer transition-colors ${
          isActive ? "text-blue-600 font-semibold" : "text-slate-500 hover:text-slate-700"
        }`}
      >
        {title}
      </span>

      {/* Up/Down Trigger Icon */}
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Filter by ${title}`}
        className={`p-0.5 rounded transition-all cursor-pointer inline-flex items-center justify-center ${
          isActive
            ? "bg-blue-100/90 text-blue-700 hover:bg-blue-200"
            : isOpen
            ? "bg-slate-200 text-slate-800"
            : "text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
        }`}
      >
        <ChevronsUpDown size={10} className="shrink-0" />
      </button>

      {/* Active Filter Badge */}
      {showActiveBadge && isActive && activeOption && (
        <span
          onClick={toggleOpen}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-medium bg-blue-50 text-blue-700 border border-blue-200/70 normal-case cursor-pointer hover:bg-blue-100 transition-colors"
          title={`Filtered by: ${activeOption.label}. Click to change.`}
        >
          <span className="truncate max-w-[90px]">{activeOption.label}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleSelect("ALL");
            }}
            className="text-blue-500 hover:text-blue-800 p-0.2"
            aria-label="Clear filter"
          >
            <X size={9} />
          </button>
        </span>
      )}

      {/* 1. Desktop Dropdown Popup Menu Portaled to document.body */}
      {isOpen && menuCoords && typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              top: `${menuCoords.top}px`,
              left: `${menuCoords.left}px`,
            }}
            className="hidden md:block fixed z-[999] min-w-[170px] max-w-[240px] bg-white rounded-xl shadow-xl shadow-slate-900/10 border border-slate-200/90 py-1.5 px-1 text-xs normal-case font-normal text-slate-700 animate-in fade-in zoom-in-95 duration-100 focus:outline-none"
          >
            <div className="flex items-center justify-between px-2.5 py-1 mb-1 border-b border-slate-100">
              <span className="text-[10px] font-semibold text-slate-500">
                Filter: {title}
              </span>
              {isActive && (
                <button
                  type="button"
                  onClick={() => handleSelect("ALL")}
                  className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="max-h-56 overflow-y-auto space-y-0.5 thin-scrollbar pr-0.5">
              {options.map((opt) => {
                const isSelected = String(opt.value) === String(value);
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(String(opt.value))}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-blue-50 text-blue-600 font-semibold"
                        : "text-slate-700 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100"
                    }`}
                  >
                    <span className="truncate mr-2">{opt.label}</span>
                    {isSelected && (
                      <Check size={13} className="text-blue-600 shrink-0 ml-1.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}

      {/* 2. Mobile Bottom Sheet Panel Portaled to document.body (Eliminates popup in user's Image 2) */}
      {isOpen && typeof document !== "undefined" &&
        createPortal(
          <div className="md:hidden fixed inset-0 z-[100] flex flex-col justify-end">
            {/* Backdrop Overlay */}
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
              onClick={() => setIsOpen(false)}
              aria-hidden="true"
            />

            {/* Bottom Sheet Panel Container */}
            <div
              ref={sheetRef}
              role="dialog"
              aria-modal="true"
              aria-label={`Filter by ${title}`}
              className="relative z-10 w-full bg-slate-50 rounded-t-3xl shadow-2xl border-t border-slate-200/80 animate-in slide-in-from-bottom duration-300 max-h-[80vh] flex flex-col p-4 pb-8"
            >
              {/* Drag Handle & Header */}
              <div className="pt-1 pb-3 px-1 flex flex-col items-center shrink-0 border-b border-slate-200/60">
                <div className="w-10 h-1 bg-slate-300 rounded-full mb-3" />
                <div className="w-full flex justify-between items-center">
                  <h3 className="font-semibold text-slate-900 text-sm">
                    Filter: {title}
                  </h3>
                  <div className="flex items-center gap-2">
                    {isActive && (
                      <button
                        type="button"
                        onClick={() => handleSelect("ALL")}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer px-2 py-1 rounded hover:bg-blue-50"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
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
                  {options.map((opt) => {
                    const isSelected = String(opt.value) === String(value);
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelect(String(opt.value))}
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
