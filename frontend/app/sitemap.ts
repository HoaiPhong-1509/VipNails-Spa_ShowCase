import { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/constants/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = [
    "",
    "/about",
    "/services",
    "/gallery",
    "/location",
    "/contact",
    "/reviews",
    "/book",
    "/terms",
    "/privacy",
    "/accessibility",
  ].map((route) => ({
    // Next.js normalizes the resolved `/` canonical to the bare origin, so the
    // sitemap uses the same no-trailing-slash form for the homepage.
    url: route === "" ? SITE_ORIGIN : `${SITE_ORIGIN}${route}`,
    changeFrequency: "weekly" as const,
    priority: route === "" ? 1 : route === "/terms" || route === "/privacy" || route === "/accessibility" ? 0.5 : 0.8,
  }));

  return routes;
}
