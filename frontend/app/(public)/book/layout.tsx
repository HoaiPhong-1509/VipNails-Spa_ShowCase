import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Book an Appointment",
  description:
    "Book your next manicure, pedicure, or spa appointment online at VIP Nails & Spa in Metropolis, NY. Choose your services, date, and time in a few easy steps.",
  alternates: {
    canonical: "/book",
  },
  openGraph: {
    title: "Book an Appointment | VIP Nails & Spa",
    description:
      "Book your next manicure, pedicure, or spa appointment online at VIP Nails & Spa in Metropolis, NY.",
    url: "/book",
    type: "website",
  },
};

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
