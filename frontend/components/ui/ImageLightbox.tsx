"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { X } from "lucide-react";

export interface ImageLightboxProps {
  src: string | null;
  alt?: string;
  width?: number;
  height?: number;
  onClose: () => void;
}

export function ImageLightbox({
  src,
  alt = "Image preview",
  width,
  height,
  onClose,
}: ImageLightboxProps) {
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const isMounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  React.useEffect(() => {
    if (!src) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [src, onClose]);

  if (!src || !isMounted || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-8 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative inline-flex max-w-[92vw] max-h-[86vh] items-center justify-center">
        <Image
          src={src}
          alt={alt}
          width={width || 1200}
          height={height || 900}
          unoptimized
          className="block max-w-[92vw] max-h-[86vh] w-auto h-auto object-contain rounded-xl shadow-2xl select-none"
        />
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Close image preview"
          className="absolute top-2.5 right-2.5 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white border border-white/20 hover:bg-black/90 transition-colors cursor-pointer shadow-md"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>,
    document.body,
  );
}
