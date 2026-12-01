import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact Us",
  description: "Get in touch with VIP Nails & Spa in Metropolis, NY. Call, email, or visit our salon for relaxing, professional nail care and spa services.",
  alternates: {
    canonical: "/contact",
  },
  openGraph: {
    title: "Contact Us | VIP Nails & Spa",
    description: "Get in touch with VIP Nails & Spa in Metropolis, NY. Call, email, or visit our salon.",
    url: "/contact",
    type: "website",
  },
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
