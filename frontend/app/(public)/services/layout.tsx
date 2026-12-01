import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Service Menu",
  description: "Explore our nail and spa services.",
  alternates: {
    canonical: "/services",
  }
};

export default function ServicesLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
