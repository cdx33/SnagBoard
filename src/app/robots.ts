import type { MetadataRoute } from "next";
import { ROBOTS_RULES } from "@/lib/hub/robots";

export default function robots(): MetadataRoute.Robots {
  return { rules: ROBOTS_RULES };
}
