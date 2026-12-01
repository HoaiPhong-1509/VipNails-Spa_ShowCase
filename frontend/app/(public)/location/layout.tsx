import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Location & Hours",
  description: "Find us and view our opening hours.",
  alternates: {
    canonical: "/location",
  }
};

export default function LocationLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
