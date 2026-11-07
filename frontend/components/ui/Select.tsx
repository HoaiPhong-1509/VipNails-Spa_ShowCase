"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check, X } from "lucide-react";

export interface SelectOption {
  value: string | number;
  label: React.ReactNode;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  name?: string;
  label?: string;
  error?: string;
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (
    event: React.ChangeEvent<HTMLSelectElement> | { target: { value: string; name?: string } }
  ) => void;
  onValueChange?: (value: string) => void;
  options?: SelectOption[];
  children?: React.ReactNode;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  containerClassName?: string;
  dropdownPosition?: "top" | "bottom";
  menuClassName?: string;
  icon?: React.ElementType;
  required?: boolean;
}

export const Select = React.forwardRef<HTMLButtonElement, SelectProps>(
  (
    {
      id,
      name,
      label,
      error,
      value: controlledValue,
      defaultValue,
      onChange,
      onValueChange,
      options,
      children,
      placeholder = "Select an option",
      disabled = false,
      className = "",
      containerClassName = "",
      dropdownPosition = "bottom",
      menuClassName = "",
      icon: Icon,
      required,
    },
    ref
  ) => {
    const generatedId = React.useId();
    const selectId = id || generatedId;

    // Parse options from either `options` prop or `<option>` JSX children
    const parsedOptions = React.useMemo<SelectOption[]>(() => {
      if (options && options.length > 0) {
        return options;
      }
      const opts: SelectOption[] = [];
      React.Children.forEach(children, (child) => {
        if (
          React.isValidElement<{
            value?: string | number;
            children?: React.ReactNode;
            disabled?: boolean;
          }>(child)
        ) {
          const p = child.props;
          opts.push({
            value: p.value !== undefined ? p.value : "",
            label:
              p.children !== undefined
                ? p.children
                : String(p.value ?? ""),
            disabled: p.disabled,
          });
        }
      });
      return opts;
    }, [options, children]);

    const [uncontrolledValue, setUncontrolledValue] = React.useState<string | number>(() => {
      if (defaultValue !== undefined) return defaultValue;
      return parsedOptions[0]?.value ?? "";
    });

    const isControlled = controlledValue !== undefined;
    const currentValue = isControlled ? controlledValue : uncontrolledValue;

    const selectedOption = parsedOptions.find(
      (opt) => String(opt.value) === String(currentValue)
    ) || parsedOptions[0];

    const [isOpen, setIsOpen] = React.useState(false);
    const containerRef = React.useRef<HTMLDivElement>(null);
    const sheetRef = React.useRef<HTMLDivElement>(null);
    const [mounted, setMounted] = React.useState(false);

    React.useEffect(() => {
      setMounted(true);
    }, []);

    // Close on click outside (for desktop dropdown and mobile sheet)
    React.useEffect(() => {
      function handleClickOutside(event: MouseEvent) {
        const target = event.target as Node;
        if (
          containerRef.current &&
          !containerRef.current.contains(target) &&
          (!sheetRef.current || !sheetRef.current.contains(target))
        ) {
          setIsOpen(false);
        }
      }
      if (isOpen) {
        document.addEventListener("mousedown", handleClickOutside);
      }
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }, [isOpen]);

    // Close on escape key
    React.useEffect(() => {
      function handleKeyDown(e: KeyboardEvent) {
        if (e.key === "Escape") {
          e.stopPropagation();
          setIsOpen(false);
        }
      }
      if (isOpen) {
        document.addEventListener("keydown", handleKeyDown, true);
      }
      return () => {
        document.removeEventListener("keydown", handleKeyDown, true);
      };
    }, [isOpen]);

    // Prevent background scroll on mobile when sheet is open
    React.useEffect(() => {
      if (!isOpen) return;
      const originalOverflow = document.body.style.overflow;
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        document.body.style.overflow = "hidden";
      }
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }, [isOpen]);

    const handleSelect = (opt: SelectOption) => {
      if (opt.disabled || disabled) return;

      if (!isControlled) {
        setUncontrolledValue(opt.value);
      }

      if (onValueChange) {
        onValueChange(String(opt.value));
      }

      if (onChange) {
        const syntheticEvent = {
          target: { value: String(opt.value), name: name || selectId },
          currentTarget: { value: String(opt.value), name: name || selectId },
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }

      setIsOpen(false);
    };

    const renderOptions = (isMobile: boolean) => {
      if (parsedOptions.length === 0) {
        return (
          <div className="py-4 px-4 text-xs font-semibold text-muted text-center">
            No options available
          </div>
        );
      }

      return parsedOptions.map((opt) => {
        const isSelected = String(opt.value) === String(currentValue);
        return (
          <button
            type="button"
            key={String(opt.value)}
            role="option"
            aria-selected={isSelected}
            disabled={opt.disabled}
            onClick={() => handleSelect(opt)}
            className={`w-full flex items-center justify-between ${
              isMobile ? "px-4 py-3" : "px-3.5 py-2.5"
            } rounded-xl text-sm font-medium transition-colors text-left ${
              opt.disabled
                ? "opacity-40 cursor-not-allowed"
                : isSelected
                ? "bg-m3-primary-container text-primary font-bold"
                : "text-foreground hover:bg-m3-surface-container-low hover:text-primary cursor-pointer active:bg-m3-surface-container"
            }`}
          >
            <span className="truncate mr-2">{opt.label}</span>
            {isSelected && (
              <Check size={16} className="text-primary shrink-0" />
            )}
          </button>
        );
      });
    };

    const hasCustomBg = className.includes("bg-");
    const bgClass = hasCustomBg ? "" : "bg-m3-surface-container";
    const hasCustomPadding = className.includes("py-") || className.includes("p-");
    const paddingClass = hasCustomPadding
      ? ""
      : `${Icon ? "pl-11" : "pl-4"} pr-4 py-2.5 sm:py-3`;

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName || "w-full"}`} ref={containerRef}>
        {label && (
          <label
            htmlFor={selectId}
            className="text-xs font-bold uppercase tracking-wider text-muted select-none"
          >
            {label}
            {required && <span className="text-error ml-1">*</span>}
          </label>
        )}

        <div className={`relative w-full ${isOpen ? "z-30" : ""}`}>
          {/* Hidden input for form submission */}
          <input
            type="hidden"
            name={name}
            value={currentValue !== undefined ? String(currentValue) : ""}
            required={required}
            disabled={disabled}
          />

          {/* Trigger Button */}
          <button
            type="button"
            id={selectId}
            ref={ref}
            disabled={disabled}
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            onClick={() => !disabled && setIsOpen((prev) => !prev)}
            className={`w-full flex items-center justify-between text-left rounded-2xl border-0 ${bgClass} ${paddingClass} text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-none transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
              isOpen
                ? hasCustomBg
                  ? "ring-2 ring-primary/20"
                  : "ring-2 ring-primary/20 bg-m3-surface-container-high/60"
                : ""
            } ${
              error ? "bg-red-50 text-error focus:ring-error/30" : ""
            } ${className}`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1 mr-2">
              {Icon && (
                <div className="text-muted shrink-0">
                  <Icon size={16} />
                </div>
              )}
              <span className="truncate">
                {selectedOption ? selectedOption.label : placeholder}
              </span>
            </div>

            <ChevronDown
              size={16}
              className={`shrink-0 text-primary/70 transition-transform duration-200 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {/* Desktop Dropdown: Rendered locally relative to trigger */}
          {isOpen && (
            <div
              role="listbox"
              className={`hidden md:flex absolute z-[60] ${
                dropdownPosition === "top"
                  ? "bottom-full left-0 mb-2 slide-in-from-bottom-2"
                  : "top-full left-0 mt-2 slide-in-from-top-2"
              } ${
                menuClassName?.includes("min-w-") || menuClassName?.includes("w-")
                  ? ""
                  : "w-full min-w-[180px]"
              } bg-white rounded-2xl shadow-xl shadow-stone-900/10 border border-m3-surface-container-high/80 animate-in fade-in duration-150 zoom-in-95 max-h-64 flex-col p-1.5 ${menuClassName}`}
            >
              <div className="overflow-y-auto max-h-56 space-y-0.5 flex-grow">
                {renderOptions(false)}
              </div>
            </div>
          )}

          {/* Mobile Bottom Sheet: Portaled to document.body to avoid parent modal clipping/containing block */}
          {isOpen && mounted && typeof document !== "undefined" && createPortal(
            <div className="md:hidden fixed inset-0 z-[100] flex flex-col justify-end">
              {/* Backdrop Overlay */}
              <div
                className="fixed inset-0 bg-black/40 backdrop-blur-xs animate-in fade-in duration-200"
                onClick={() => setIsOpen(false)}
                aria-hidden="true"
              />

              {/* Bottom Sheet Panel */}
              <div
                ref={sheetRef}
                role="listbox"
                className="relative z-10 w-full bg-white rounded-t-[32px] shadow-2xl animate-in slide-in-from-bottom duration-300 max-h-[85vh] flex flex-col p-4 pb-8"
              >
                {/* Drag Handle & Header */}
                <div className="pt-1 pb-3 px-1 flex flex-col items-center shrink-0">
                  <div className="w-12 h-1.5 bg-m3-surface-container-highest rounded-full mb-3" />
                  <div className="w-full flex justify-between items-center">
                    <h3 className="font-bold text-foreground text-sm">
                      {label || placeholder || "Select Option"}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className="w-7 h-7 rounded-full bg-m3-surface-container text-muted hover:text-primary flex items-center justify-center text-xs transition-colors cursor-pointer"
                      aria-label="Close"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                {/* Options List */}
                <div className="overflow-y-auto max-h-[60vh] space-y-1 flex-grow">
                  {renderOptions(true)}
                </div>
              </div>
            </div>,
            document.body
          )}
        </div>

        {error && <span className="text-xs font-medium text-error mt-0.5">{error}</span>}
      </div>
    );
  }
);
Select.displayName = "Select";
