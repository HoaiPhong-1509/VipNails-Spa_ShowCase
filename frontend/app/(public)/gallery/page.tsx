import { Metadata } from "next";

import { ScrollReveal } from "../../../components/public/ScrollReveal";
import GalleryClient from "./GalleryClient";

export const metadata: Metadata = {
  title: "Gallery",
  description: "View our portfolio of premium nail and spa work.",
  alternates: {
    canonical: "/gallery",
  }
};

export default function GalleryPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
      <ScrollReveal className="max-w-2xl mb-12">
        <h1 className="text-4xl md:text-5xl font-sans text-primary font-bold">Our Work</h1>
      </ScrollReveal>

      <GalleryClient />
    </div>
  );
}
