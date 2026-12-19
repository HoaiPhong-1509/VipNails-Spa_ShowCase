"use client";

import React, { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import Image from "next/image";
import { fetchApi } from "../../../lib/api-client";
import { ScrollReveal } from "../../../components/public/ScrollReveal";
import { ActionLink } from "../../../components/public/ActionLink";
import { ImageLightbox } from "../../../components/ui/ImageLightbox";

interface PublicMedia {
  id: string;
  filename: string;
  altText: string | null;
  width: number;
  height: number;
}

function subscribeGalleryColumns(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const sm = window.matchMedia("(min-width: 640px)");
  const lg = window.matchMedia("(min-width: 1024px)");
  sm.addEventListener("change", callback);
  lg.addEventListener("change", callback);
  return () => {
    sm.removeEventListener("change", callback);
    lg.removeEventListener("change", callback);
  };
}

function getGalleryColumnCount() {
  if (typeof window === "undefined") return 4;
  if (window.matchMedia("(min-width: 1024px)").matches) return 4;
  if (window.matchMedia("(min-width: 640px)").matches) return 3;
  return 2;
}

function getServerColumnCount() {
  return 4;
}

export default function GalleryClient() {
  const [images, setImages] = useState<PublicMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewImage, setPreviewImage] = useState<PublicMedia | null>(null);
  const columnCount = useSyncExternalStore(
    subscribeGalleryColumns,
    getGalleryColumnCount,
    getServerColumnCount,
  );

  useEffect(() => {
    fetchApi<PublicMedia[]>("/api/public/media/gallery", { cache: "no-store" })
      .then((data) => {
        setImages(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const columns = useMemo(() => {
    const buckets: Array<Array<{ img: PublicMedia; order: number }>> = Array.from(
      { length: columnCount },
      () => [],
    );
    const heights = new Array<number>(columnCount).fill(0);

    images.forEach((img, order) => {
      let shortest = 0;
      for (let i = 1; i < columnCount; i++) {
        if (heights[i] < heights[shortest]) {
          shortest = i;
        }
      }
      const ratio =
        img.width > 0 && img.height > 0 ? img.height / img.width : 1.25;
      buckets[shortest].push({ img, order });
      heights[shortest] += ratio;
    });

    return buckets;
  }, [images, columnCount]);

  if (loading) {
    return (
      <div aria-label="Loading gallery" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={idx}
            className="aspect-[4/5] rounded-xl bg-surface-subtle border border-default animate-pulse"
          />
        ))}
        <span className="sr-only">Loading gallery...</span>
      </div>
    );
  }

  if (images.length === 0) {
    return (
      <div className="text-center py-16 px-6 bg-surface-subtle border border-default rounded-xl max-w-xl mx-auto">
        <p className="text-base font-medium text-muted mb-5">More photos coming soon!</p>
        <ActionLink href="/book" variant="brand" size="md">
          Book Appointment
        </ActionLink>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5 items-start">
        {columns.map((col, colIndex) => (
          <div key={colIndex} className="flex flex-col gap-4 sm:gap-5 min-w-0">
            {col.map(({ img, order }) => (
              <ScrollReveal
                key={img.id}
                delay={(order % 4) * 80}
                className="relative bg-surface-subtle border border-default rounded-xl overflow-hidden group w-full"
              >
                <button
                  type="button"
                  onClick={() => setPreviewImage(img)}
                  aria-label={`View ${img.altText || "nail art gallery image"}`}
                  className="block w-full text-left cursor-zoom-in"
                >
                  <Image
                    src={`/media/${img.filename}`}
                    alt={img.altText || "Nail art gallery"}
                    width={img.width}
                    height={img.height}
                    unoptimized
                    className="block w-full h-auto group-hover:scale-[1.02] transition-transform duration-500 ease-out"
                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                  />
                </button>
              </ScrollReveal>
            ))}
          </div>
        ))}
      </div>

      <ImageLightbox
        src={previewImage ? `/media/${previewImage.filename}` : null}
        alt={previewImage?.altText || "Nail art gallery"}
        width={previewImage?.width}
        height={previewImage?.height}
        onClose={() => setPreviewImage(null)}
      />
    </>
  );
}
