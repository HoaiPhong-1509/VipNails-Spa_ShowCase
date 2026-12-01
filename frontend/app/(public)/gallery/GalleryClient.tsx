"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import { fetchApi } from "../../../lib/api-client";
import { ScrollReveal } from "../../../components/public/ScrollReveal";

interface PublicMedia {
  id: string;
  filename: string;
  altText: string | null;
  width: number;
  height: number;
}

export default function GalleryClient() {
  const [images, setImages] = useState<PublicMedia[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchApi<PublicMedia[]>("/api/public/media/gallery", { cache: 'no-store' })
      .then((data) => {
        setImages(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="text-center py-20 text-muted">Loading gallery...</div>;
  }

  if (images.length === 0) {
    return (
      <div className="text-center py-20 bg-secondary/20 rounded-md">
        <p className="text-muted">More photos coming soon!</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
      {images.map((img, idx) => (
        <ScrollReveal
          key={img.id}
          delay={(idx % 4) * 100}
          className="relative bg-stone-100 rounded-md overflow-hidden group w-full shadow-sm hover:shadow-md transition-shadow duration-300"
        >
          <Image
            src={`/media/${img.filename}`}
            alt={img.altText || "Nail art gallery"}
            width={img.width}
            height={img.height}
            unoptimized
            className="w-full h-auto object-cover rounded-md group-hover:scale-[1.02] transition-transform duration-500 ease-out"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          />
        </ScrollReveal>
      ))}
    </div>
  );
}
