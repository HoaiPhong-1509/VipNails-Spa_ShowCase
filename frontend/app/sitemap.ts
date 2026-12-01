import { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const lastModified = new Date();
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
    url: `${siteUrl}${route}`,
    lastModified,
    changeFrequency: "weekly" as const,
    priority: route === "" ? 1 : route === "/terms" || route === "/privacy" || route === "/accessibility" ? 0.5 : 0.8,
  }));

  return routes;
}