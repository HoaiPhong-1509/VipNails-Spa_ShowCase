"use client";

import * as React from "react";
import Image from "next/image";
import { Eye, EyeOff, Move, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "../../ui/Button";
import { Slider } from "../../ui/Slider";

export type CropUsage = "HERO" | "ABOUT";

export interface CropState {
  focusX: number;
  focusY: number;
  zoom: number;
}

export const DEFAULT_CROP_STATE: CropState = {
  focusX: 0.5,
  focusY: 0.5,
  zoom: 1,
};

export interface CropSpec {
  aspect: number;
  maxWidth: number;
  aspectLabel: string;
  aspectClass: string;
  recommendedLabel: string;
  lowResMinWidth: number;
  lowResMinHeight: number;
  targetDescription: string;
}

export const CROP_SPECS: Record<CropUsage, CropSpec> = {
  HERO: {
    aspect: 16 / 9,
    maxWidth: 2560,
    aspectLabel: "16:9",
    aspectClass: "aspect-video",
    recommendedLabel: "1920 × 1080 px (max 2560 × 1440 px)",
    lowResMinWidth: 1280,
    lowResMinHeight: 720,
    targetDescription: "Homepage full-screen hero banner (16:9)",
  },
  ABOUT: {
    aspect: 5 / 4,
    maxWidth: 1600,
    aspectLabel: "5:4",
    aspectClass: "aspect-[5/4]",
    recommendedLabel: "1600 × 1280 px",
    lowResMinWidth: 800,
    lowResMinHeight: 640,
    targetDescription: "About Us showcase frame (5:4)",
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface CropGeometry {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  outW: number;
  outH: number;
  clampedFocusX: number;
  clampedFocusY: number;
  zoom: number;
  isLowRes: boolean;
}

export function computeCropGeometry(
  imgW: number,
  imgH: number,
  usage: CropUsage,
  crop: CropState,
): CropGeometry {
  const spec = CROP_SPECS[usage];
  const safeW = Math.max(1, imgW);
  const safeH = Math.max(1, imgH);
  const zoom = clamp(crop.zoom || 1, 1, 3);

  const srcAspect = safeW / safeH;
  const baseW = srcAspect > spec.aspect ? safeH * spec.aspect : safeW;
  const baseH = srcAspect > spec.aspect ? safeH : safeW / spec.aspect;

  const sw = baseW / zoom;
  const sh = baseH / zoom;

  const halfW = sw / safeW / 2;
  const halfH = sh / safeH / 2;

  const clampedFocusX = clamp(crop.focusX, halfW, Math.max(halfW, 1 - halfW));
  const clampedFocusY = clamp(crop.focusY, halfH, Math.max(halfH, 1 - halfH));

  const sx = Math.max(0, (clampedFocusX - halfW) * safeW);
  const sy = Math.max(0, (clampedFocusY - halfH) * safeH);

  const outW = Math.max(1, Math.min(spec.maxWidth, Math.round(sw)));
  const outH = Math.max(1, Math.round(outW / spec.aspect));

  const isLowRes = sw < spec.lowResMinWidth || sh < spec.lowResMinHeight;

  return {
    sx,
    sy,
    sw,
    sh,
    outW,
    outH,
    clampedFocusX,
    clampedFocusY,
    zoom,
    isLowRes,
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function loadBitmapImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image for cropping."));
    img.src = src;
  });
}

export async function renderCroppedImageFile(
  previewUrl: string,
  originalFile: File,
  usage: CropUsage,
  crop: CropState,
): Promise<File> {
  const img = await loadBitmapImage(previewUrl);
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const geom = computeCropGeometry(imgW, imgH, usage, crop);

  const canvas = document.createElement("canvas");
  canvas.width = geom.outW;
  canvas.height = geom.outH;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize image canvas.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    img,
    geom.sx,
    geom.sy,
    geom.sw,
    geom.sh,
    0,
    0,
    geom.outW,
    geom.outH,
  );

  let blob = await canvasToBlob(canvas, "image/webp", 0.92);
  let mimeType = "image/webp";
  let ext = "webp";

  if (blob && blob.size > 9.5 * 1024 * 1024) {
    blob = await canvasToBlob(canvas, "image/webp", 0.82);
  }

  if (!blob || blob.type !== "image/webp") {
    blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
    mimeType = "image/jpeg";
    ext = "jpg";
  }

  if (!blob) {
    throw new Error("Failed to encode cropped image.");
  }

  const baseName = originalFile.name.replace(/\.[^.]+$/, "") || "media";
  return new File([blob], `${baseName}.${ext}`, {
    type: mimeType,
    lastModified: Date.now(),
  });
}

export interface MediaImageCropperProps {
  previewUrl: string;
  imgWidth: number;
  imgHeight: number;
  usage: CropUsage;
  value: CropState;
  onChange: (next: CropState) => void;
  disabled?: boolean;
}

export function MediaImageCropper({
  previewUrl,
  imgWidth,
  imgHeight,
  usage,
  value,
  onChange,
  disabled = false,
}: MediaImageCropperProps) {
  const spec = CROP_SPECS[usage];
  const geom = computeCropGeometry(imgWidth, imgHeight, usage, value);

  const stageRef = React.useRef<HTMLDivElement>(null);
  const dragRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startFocusX: number;
    startFocusY: number;
    imgDisplayW: number;
    imgDisplayH: number;
  } | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [showHeroGuide, setShowHeroGuide] = React.useState(true);

  const commitCrop = React.useCallback(
    (candidate: CropState) => {
      const clamped = computeCropGeometry(imgWidth, imgHeight, usage, candidate);
      onChange({
        focusX: clamped.clampedFocusX,
        focusY: clamped.clampedFocusY,
        zoom: clamped.zoom,
      });
    },
    [imgWidth, imgHeight, usage, onChange],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0 || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startFocusX: geom.clampedFocusX,
      startFocusY: geom.clampedFocusY,
      imgDisplayW: rect.width * (imgWidth / geom.sw),
      imgDisplayH: rect.height * (imgHeight / geom.sh),
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== e.pointerId || disabled) return;

    const dx = e.clientX - active.startX;
    const dy = e.clientY - active.startY;
    const nextFocusX = active.startFocusX - dx / Math.max(1, active.imgDisplayW);
    const nextFocusY = active.startFocusY - dy / Math.max(1, active.imgDisplayH);

    commitCrop({
      focusX: nextFocusX,
      focusY: nextFocusY,
      zoom: geom.zoom,
    });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      setIsDragging(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const step = e.shiftKey ? 0.08 : 0.02;
    let dx = 0;
    let dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else return;

    e.preventDefault();
    commitCrop({
      focusX: geom.clampedFocusX + dx,
      focusY: geom.clampedFocusY + dy,
      zoom: geom.zoom,
    });
  };

  const imgStyle: React.CSSProperties = {
    position: "absolute",
    width: `${(imgWidth / geom.sw) * 100}%`,
    height: `${(imgHeight / geom.sh) * 100}%`,
    left: `${(-geom.sx / geom.sw) * 100}%`,
    top: `${(-geom.sy / geom.sh) * 100}%`,
  };

  const isModified =
    Math.abs(geom.clampedFocusX - 0.5) > 0.005 ||
    Math.abs(geom.clampedFocusY - 0.5) > 0.005 ||
    Math.abs(geom.zoom - 1) > 0.01;

  return (
    <div className="space-y-3" data-testid="media-image-cropper">
      {/* Framing Viewport */}
      <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-100/80 p-3">
        <div
          ref={stageRef}
          role="application"
          tabIndex={disabled ? -1 : 0}
          aria-label={`${spec.targetDescription}. Drag or use arrow keys to adjust image position.`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onKeyDown={handleKeyDown}
          className={`relative w-full ${
            usage === "ABOUT" ? "max-w-[320px]" : ""
          } ${spec.aspectClass} overflow-hidden rounded-lg border border-slate-300 bg-slate-900 select-none touch-none ${
            disabled
              ? "opacity-60 cursor-not-allowed"
              : isDragging
                ? "cursor-grabbing"
                : "cursor-grab"
          }`}
        >
          <Image
            src={previewUrl}
            alt="Crop preview"
            width={Math.max(1, imgWidth)}
            height={Math.max(1, imgHeight)}
            unoptimized
            draggable={false}
            className="max-w-none pointer-events-none select-none"
            style={imgStyle}
          />

          {/* Rule-of-thirds composition guides */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
              isDragging ? "opacity-80" : "opacity-35"
            }`}
          >
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/60 shadow-2xs" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/60 shadow-2xs" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/60 shadow-2xs" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/60 shadow-2xs" />
          </div>

          {/* Hero full-screen slanted navy panel & headline preview guide */}
          {usage === "HERO" && showHeroGuide && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-[56%] bg-[#00172e]/85 [clip-path:polygon(0_0,100%_0,87%_100%,0_100%)] flex flex-col justify-center pl-4 sm:pl-6 pr-8"
              >
                <div className="space-y-0.5 leading-none font-display font-extrabold tracking-tight">
                  <span className="block text-[11px] sm:text-sm text-white">Premium</span>
                  <span className="block text-xs sm:text-base text-brand">Nail &amp; Spa</span>
                  <span className="block text-[11px] sm:text-sm text-white">Services</span>
                </div>
                <span className="mt-2.5 inline-flex w-fit items-center border border-white/70 px-2 py-0.5 text-[8px] sm:text-[9px] font-semibold text-white">
                  Book Appointment &rarr;
                </span>
                <span className="mt-2 text-[9px] leading-tight text-white/75 hidden sm:block max-w-[190px]">
                  Navy panel covers left side &mdash; position subject on the right
                </span>
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-2 right-2 rounded bg-slate-900/75 px-2 py-0.5 text-[10px] font-medium text-white/95 backdrop-blur-xs"
              >
                Photo showcase area
              </div>
            </>
          )}

          {/* Subtle drag hint */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2.5 py-1 text-[11px] font-medium text-white shadow-xs backdrop-blur-xs"
          >
            <Move className="h-3 w-3" />
            <span>Drag to position</span>
          </div>
        </div>
      </div>

      {/* UIArc Zoom Slider + Reset */}
      <div className="flex items-end gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3">
        <div className="flex-1 min-w-0">
          <Slider
            label="Zoom"
            min={1}
            max={3}
            step={0.05}
            value={geom.zoom}
            onValueChange={(nextZoom) =>
              commitCrop({
                focusX: geom.clampedFocusX,
                focusY: geom.clampedFocusY,
                zoom: nextZoom,
              })
            }
            format={(v) => `${v.toFixed(1)}×`}
            showValue
            disabled={disabled}
            start={<ZoomOut className="h-4 w-4 text-slate-400" aria-hidden="true" />}
            end={<ZoomIn className="h-4 w-4 text-slate-400" aria-hidden="true" />}
          />
        </div>
        {usage === "HERO" && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={() => setShowHeroGuide((prev) => !prev)}
            title={showHeroGuide ? "Hide hero overlay guide" : "Show hero overlay guide"}
            className="shrink-0"
          >
            {showHeroGuide ? (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{showHeroGuide ? "Hide Guide" : "Show Guide"}</span>
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled || !isModified}
          onClick={() => onChange(DEFAULT_CROP_STATE)}
          title="Reset crop position and zoom"
          className="shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset</span>
        </Button>
      </div>

      {/* Crop Dimensions Summary */}
      <div
        className={`rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
          geom.isLowRes
            ? "bg-amber-50 border-amber-200 text-amber-900"
            : "bg-slate-50 border-slate-200 text-slate-700"
        }`}
      >
        <span>
          <strong className="font-semibold">
            {usage === "HERO" ? "Hero Banner" : "About Showcase"} ({spec.aspectLabel}):
          </strong>{" "}
          Output {geom.outW} × {geom.outH} px
          {geom.isLowRes ? " — Low resolution for crop area" : ""}
        </span>
        <span className="text-[11px] text-slate-500">
          Recommended: {spec.recommendedLabel}
        </span>
      </div>
    </div>
  );
}
