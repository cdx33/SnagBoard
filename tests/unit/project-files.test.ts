import { describe, expect, it } from "vitest";
import { createLocalStorage } from "@/server/storage/local";
import { isProjectFileUrl } from "@/server/storage/project-files";

const ID = "96e16398-4a76-499a-bc88-ea053d3315ef";
const OTHER = "11111111-2222-4333-8444-555555555555";

describe("isProjectFileUrl (Refresh design data upload check)", () => {
  const storage = createLocalStorage({ driver: "local", dir: "/tmp/unused", publicUrl: "http://localhost:3100/api/storage" });

  it("accepts files under the project's folder without throwing", () => {
    expect(isProjectFileUrl(storage, ID, storage.publicUrl(`projects/${ID}/screens/101-530.r1733900000000.webp`))).toBe(true);
    expect(isProjectFileUrl(storage, ID, storage.publicUrl(`projects/${ID}/annotations/101-530.r1733900000000.json`))).toBe(true);
  });

  it("rejects other projects, other hosts, query strings and traversal", () => {
    expect(isProjectFileUrl(storage, ID, storage.publicUrl(`projects/${OTHER}/screens/101-530.webp`))).toBe(false);
    expect(isProjectFileUrl(storage, ID, `https://evil.example.com/projects/${ID}/screens/101-530.webp`)).toBe(false);
    expect(isProjectFileUrl(storage, ID, `${storage.publicUrl(`projects/${ID}/screens/101-530.webp`)}?x=1`)).toBe(false);
    expect(isProjectFileUrl(storage, ID, `http://localhost:3100/api/storage/projects/${ID}/a%2F..%2Fb.webp`)).toBe(false);
    expect(isProjectFileUrl(storage, ID, "not a url")).toBe(false);
  });
});
