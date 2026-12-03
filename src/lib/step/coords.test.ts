import { describe, expect, it } from "vitest";
import {
  clientToNormalized,
  frameToNormalized,
  imageRectInPane,
  isInside,
  normalizedToClient,
  normalizedToFrame,
  scrollForZoomAnchor,
} from "./coords";

const pane = { paneLeft: 300, paneTop: 48, padding: 32, frameWidth: 430, aspect: 2000 / 430 };

describe("canvas coordinates", () => {
  for (const zoom of [0.5, 1, 1.5, 2]) {
    for (const [scrollLeft, scrollTop] of [
      [0, 0],
      [40, 1200],
    ] as const) {
      it(`round-trips at zoom ${zoom} with scroll ${scrollLeft}/${scrollTop}`, () => {
        const rect = imageRectInPane({ ...pane, zoom, scrollLeft, scrollTop });
        expect(rect.width).toBeCloseTo(430 * zoom);
        expect(rect.height).toBeCloseTo(2000 * zoom);
        for (const n of [
          { x: 0, y: 0 },
          { x: 0.41, y: 0.12 },
          { x: 1, y: 1 },
        ]) {
          const c = normalizedToClient(n, rect);
          const back = clientToNormalized(c, rect);
          expect(back.x).toBeCloseTo(n.x, 10);
          expect(back.y).toBeCloseTo(n.y, 10);
        }
      });
    }
  }

  it("maps a frame point to the same normalised point at every zoom", () => {
    // Price label at frame (40, 624) on a 430×2000 frame.
    const n = { x: 40 / 430, y: 624 / 2000 };
    for (const zoom of [0.5, 1, 2]) {
      const rect = imageRectInPane({ ...pane, zoom, scrollLeft: 0, scrollTop: 100 });
      const client = { x: pane.paneLeft + pane.padding + 40 * zoom, y: pane.paneTop + pane.padding - 100 + 624 * zoom };
      const got = clientToNormalized(client, rect);
      expect(got.x).toBeCloseTo(n.x, 10);
      expect(got.y).toBeCloseTo(n.y, 10);
    }
  });

  it("clamps points outside the image unless asked not to", () => {
    const rect = { left: 0, top: 0, width: 100, height: 200 };
    expect(clientToNormalized({ x: -10, y: 300 }, rect)).toEqual({ x: 0, y: 1 });
    expect(clientToNormalized({ x: -10, y: 300 }, rect, false)).toEqual({ x: -0.1, y: 1.5 });
    expect(isInside({ x: 50, y: 50 }, rect)).toBe(true);
    expect(isInside({ x: 150, y: 50 }, rect)).toBe(false);
  });

  it("converts frame boxes and points", () => {
    const frame = { width: 430, height: 2000 };
    expect(frameToNormalized({ x: 43, y: 200, w: 215, h: 100 }, frame)).toEqual({ x: 0.1, y: 0.1, w: 0.5, h: 0.05 });
    expect(normalizedToFrame({ x: 0.5, y: 0.25 }, frame)).toEqual({ x: 215, y: 500 });
  });

  it("keeps the anchor over the same image point when zooming", () => {
    const anchor = { x: 500, y: 400 };
    const before = imageRectInPane({ ...pane, zoom: 1, scrollLeft: 0, scrollTop: 300 });
    const n = clientToNormalized(anchor, before);
    const { scrollLeft, scrollTop } = scrollForZoomAnchor({
      anchor,
      paneLeft: pane.paneLeft,
      paneTop: pane.paneTop,
      scrollLeft: 0,
      scrollTop: 300,
      padding: pane.padding,
      fromZoom: 1,
      toZoom: 2,
    });
    const after = imageRectInPane({ ...pane, zoom: 2, scrollLeft, scrollTop });
    const n2 = clientToNormalized(anchor, after);
    expect(n2.x).toBeCloseTo(n.x, 10);
    expect(n2.y).toBeCloseTo(n.y, 10);
  });
});
