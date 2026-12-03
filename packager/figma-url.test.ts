import { describe, expect, it } from "vitest";
import { FigmaUrlError, figmaNodeLink, parseFigmaUrl } from "./figma-url";

describe("parseFigmaUrl", () => {
  it("reads a design link with node-id", () => {
    expect(parseFigmaUrl("https://www.figma.com/design/FauD41mOS2voUVbWCswK0q/Internal-WIP?node-id=100-11873&t=x")).toEqual({
      fileKey: "FauD41mOS2voUVbWCswK0q",
      nodeId: "100:11873",
    });
  });
  it("reads legacy /file/ links and encoded colons", () => {
    expect(parseFigmaUrl("https://figma.com/file/ABC123/Name?node-id=1%3A2")).toEqual({ fileKey: "ABC123", nodeId: "1:2" });
  });
  it("uses the branch key for branch links", () => {
    expect(parseFigmaUrl("https://www.figma.com/design/MAIN/branch/BRANCH9/Name?node-id=5-6")).toEqual({ fileKey: "BRANCH9", nodeId: "5:6" });
  });
  it("returns null node id when the link has none", () => {
    expect(parseFigmaUrl("https://www.figma.com/design/ABC/Name").nodeId).toBeNull();
  });
  it("rejects non-Figma and malformed links", () => {
    expect(() => parseFigmaUrl("https://example.com/design/ABC")).toThrow(FigmaUrlError);
    expect(() => parseFigmaUrl("not a link")).toThrow(FigmaUrlError);
    expect(() => parseFigmaUrl("https://www.figma.com/board/ABC/x")).toThrow(FigmaUrlError);
    expect(() => parseFigmaUrl("https://www.figma.com/design/ABC/x?node-id=abc")).toThrow(FigmaUrlError);
  });
  it("builds node links in manifest form", () => {
    expect(figmaNodeLink("ABC", "101:530")).toBe("https://www.figma.com/design/ABC/?node-id=101-530");
  });
});
