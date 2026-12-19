import { Metadata } from "next";
import { PageHero } from "../../../components/public/PageHero";
import GalleryClient from "./GalleryClient";

export const metadata: Metadata = {
  title: "Gallery",
  description: "View our portfolio of premium nail and spa work.",
  alternates: {
    canonical: "/gallery",
  },
};

export default function GalleryPage() {
  return (
    <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-6 py-12 sm:py-16 md:py-20">
      <PageHero
        title="Our Work"
        className="mb-10 sm:mb-12"
      />

      <GalleryClient />
    </div>
  );
}
