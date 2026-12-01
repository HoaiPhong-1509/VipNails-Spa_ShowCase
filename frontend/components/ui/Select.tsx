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
  dropdownAlign?: "left" | "right";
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
      dropdownAlign = "left",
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

    const selectedOption =
      parsedOptions.find((opt) => String(opt.value) === String(currentValue)) ||
      (placeholder ? undefined : parsedOptions[0]);

    const [isOpen, setIsOpen] = React.useState(false);
    const containerRef = React.useRef<HTMLDivElement>(null);
    const sheetRef = React.useRef<HTMLDivElement>(null);
    const isMounted = React.useSyncExternalStore(
      () => () => {},
      () => true,
      () => false,
    );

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
          <div className="py-4 px-4 text-xs font-semibold text-slate-400 text-center">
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
            className={`w-full flex items-center justify-between text-left transition-colors ${
              isMobile
                ? "px-4 py-3 rounded-xl text-sm font-medium"
                : "px-3 py-2 rounded-lg text-xs sm:text-sm font-medium"
            } ${
              opt.disabled
                ? "opacity-40 cursor-not-allowed text-slate-400"
                : isSelected
                ? isMobile
                  ? "bg-blue-50 text-blue-600 font-semibold border border-blue-200/60"
                  : "bg-blue-50/90 text-blue-600 font-semibold"
                : isMobile
                ? "text-slate-700 hover:bg-slate-50 active:bg-slate-100 border border-transparent cursor-pointer"
                : "text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer active:bg-slate-100"
            }`}
          >
            <span className="truncate mr-2">{opt.label}</span>
            {isSelected && (
              <Check
                size={isMobile ? 18 : 14}
                className="text-blue-600 shrink-0"
              />
            )}
          </button>
        );
      });
    };

    const hasCustomBg = className.includes("bg-");
    const bgClass = hasCustomBg ? "" : "bg-slate-50 hover:bg-white";

    const hasCustomBorder = className.includes("border");
    const borderClass = hasCustomBorder ? "" : "border border-slate-200/80 hover:border-slate-300";

    const hasCustomRounded = className.includes("rounded-");
    const roundedClass = hasCustomRounded ? "" : "rounded-lg";

    const hasCustomPadding =
      className.includes("py-") ||
      className.includes("p-") ||
      className.includes("px-") ||
      className.includes("pl-");
    const paddingClass = hasCustomPadding
      ? ""
      : "px-3 py-2 text-xs sm:text-sm";

    const hasCustomText = className.includes("text-");
    const textClass = hasCustomText ? "" : "text-slate-700 hover:text-slate-900 font-medium";

    const hasCustomShadow = className.includes("shadow-");
    const shadowClass = hasCustomShadow ? "" : "shadow-2xs";

    const openClass = isOpen
      ? hasCustomBg
        ? "ring-2 ring-blue-500/20 border-blue-500 text-slate-900"
        : "ring-2 ring-blue-500/20 border-blue-500 bg-white text-slate-900"
      : "";

    const errorClass = error
      ? "border-rose-400 bg-rose-50/50 text-rose-900 ring-2 ring-rose-400/20"
      : "";

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName || "w-full"}`} ref={containerRef}>
        {label && (
          <label
            htmlFor={selectId}
            className="text-xs font-semibold text-slate-700 select-none flex items-center justify-between"
          >
            <span>{label}</span>
            {required && <span className="text-rose-500 font-bold ml-1">*</span>}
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
            className={`group w-full flex items-center justify-between text-left ${roundedClass} ${borderClass} ${bgClass} ${paddingClass} ${textClass} focus:outline-none ${shadowClass} transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-slate-100 disabled:border-slate-200 ${openClass} ${errorClass} ${className}`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1 mr-1.5">
              {Icon && (
                <div className="text-slate-400 shrink-0">
                  <Icon size={14} />
                </div>
              )}
              <span className="truncate">
                {selectedOption ? selectedOption.label : placeholder}
              </span>
            </div>

            <ChevronDown
              size={14}
              className={`shrink-0 transition-transform duration-200 ${
                isOpen
                  ? "rotate-180 text-blue-500"
                  : "text-slate-400 group-hover:text-slate-600"
              }`}
            />
          </button>

          {/* Desktop Dropdown: Rendered locally relative to trigger */}
          {isOpen && (
            <div
              role="listbox"
              className={`hidden md:flex absolute z-[60] ${
                dropdownPosition === "top"
                  ? `bottom-full ${dropdownAlign === "right" ? "right-0 left-auto" : "left-0"} mb-1.5 slide-in-from-bottom-2`
                  : `top-full ${dropdownAlign === "right" ? "right-0 left-auto" : "left-0"} mt-1.5 slide-in-from-top-2`
              } ${
                menuClassName?.includes("min-w-") || menuClassName?.includes("w-")
                  ? ""
                  : "w-full min-w-[160px]"
              } bg-white rounded-xl shadow-lg shadow-slate-900/10 border border-slate-200/90 animate-in fade-in duration-150 zoom-in-95 max-h-64 flex-col p-1 ${menuClassName}`}
            >
              <div className="overflow-y-auto max-h-56 space-y-0.5 flex-grow thin-scrollbar pr-0.5">
                {renderOptions(false)}
              </div>
            </div>
          )}

          {/* Mobile Bottom Sheet: Portaled to document.body to avoid parent modal clipping/containing block */}
          {isOpen && isMounted && typeof document !== "undefined" && createPortal(
            <div className="md:hidden fixed inset-0 z-[100] flex flex-col justify-end">
              {/* Backdrop Overlay */}
              <div
                className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200"
                onClick={() => setIsOpen(false)}
                aria-hidden="true"
              />

              {/* Bottom Sheet Panel */}
              <div
                ref={sheetRef}
                role="listbox"
                className="relative z-10 w-full bg-white rounded-t-3xl shadow-2xl border-t border-slate-200 animate-in slide-in-from-bottom duration-300 max-h-[85vh] flex flex-col p-4 pb-8"
              >
                {/* Drag Handle & Header */}
                <div className="pt-1 pb-3 px-1 flex flex-col items-center shrink-0 border-b border-slate-100">
                  <div className="w-10 h-1 bg-slate-300 rounded-full mb-3" />
                  <div className="w-full flex justify-between items-center">
                    <h3 className="font-semibold text-slate-900 text-sm">
                      {label || placeholder || "Select Option"}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center text-xs transition-colors cursor-pointer active:scale-95"
                      aria-label="Close"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                {/* Options List */}
                <div className="overflow-y-auto max-h-[60vh] space-y-1 flex-grow thin-scrollbar py-2">
                  {renderOptions(true)}
                </div>
              </div>
            </div>,
            document.body
          )}
        </div>

        {error && <span className="text-xs font-medium text-rose-500 mt-0.5">{error}</span>}
      </div>
    );
  }
);
Select.displayName = "Select";
