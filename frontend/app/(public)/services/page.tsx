export const revalidate = 60;
import { Metadata } from "next";
import { fetchApi } from "../../../lib/api-client";
import { ServicesCatalog, type ServiceCategoryItem } from "./_components/ServicesCatalog";

export const metadata: Metadata = {
  title: "Service Menu",
  description:
    "Explore our full menu of manicures, pedicures, nail enhancements, add-on treatments, and kid services at VIP Nails & Spa.",
  alternates: {
    canonical: "/services",
  },
  openGraph: {
    title: "Service Menu | VIP Nails & Spa",
    description:
      "Explore our full menu of manicures, pedicures, nail enhancements, add-on treatments, and kid services.",
    url: "/services",
    type: "website",
  },
};

export default async function ServicesPage() {
  let categories: ServiceCategoryItem[] = [];
  try {
    categories = await fetchApi<ServiceCategoryItem[]>("/api/public/services", {
      next: { revalidate: 60 },
    });
  } catch {
    // Fallback to empty menu state handled by ServicesCatalog
  }

  return <ServicesCatalog categories={categories} />;
}
