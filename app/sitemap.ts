import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Repo pages are left out on purpose: robots.ts blocks /repo/.
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/github", "/diagram"].map((path) => ({ url: `${SITE_URL}${path}` }));
}
