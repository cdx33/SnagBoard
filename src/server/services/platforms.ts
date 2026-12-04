import "server-only";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import type { Project } from "../db/schema";
import { ApiError } from "../http";

/** Platform rules shared by the write routes (SPEC §5). */

/** The platform a write is for: the one asked for (must be enabled), or the project's only platform. */
export function requirePlatform(project: Pick<Project, "platforms">, wanted: Platform | undefined | null): Platform {
  if (wanted) {
    if (!project.platforms.includes(wanted)) {
      throw new ApiError("unprocessable", `This project doesn't check ${PLATFORM_LABEL[wanted]}.`);
    }
    return wanted;
  }
  if (project.platforms.length === 1) return project.platforms[0];
  throw new ApiError("bad_request", "Say which platform: platform must be \"ios\" or \"android\".");
}
