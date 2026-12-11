/** Errors of the browser-side stitching (SPEC §6.1 Stitch). `message` is what the dialog / toast shows. */

export class StitchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StitchError";
  }
}

/** One way of decoding a file that did not work: the method and the browser's own error (`DOMException` name + message). */
export interface DecodeAttempt {
  method: string;
  name: string;
  message: string;
}

export interface DecodeFailure {
  /** 0-based position in the tray (undefined for a single upload). */
  index?: number;
  name: string;
  type: string;
  size: number;
  /** What the content looks like ("16-bit PNG with a colour profile"). */
  looksLike: string;
  attempts: DecodeAttempt[];
}

/** A file that can't be turned into pixels. `message` names the file (and its place in the tray) and the reason. */
export class StitchDecodeError extends StitchError {
  constructor(
    message: string,
    readonly failure: DecodeFailure,
  ) {
    super(message);
    this.name = "StitchDecodeError";
  }
}

/** "Screenshot 3 (IMG_0003.png)"; a part with no real name is just "Screenshot 3". */
export function partLabel(index: number, name: string): string {
  const n = index + 1;
  return !name || name === `Screenshot ${n}` ? `Screenshot ${n}` : `Screenshot ${n} (${name})`;
}

export function describeError(e: unknown): { name: string; message: string } {
  if (e instanceof Error) return { name: e.name, message: e.message };
  return { name: typeof e, message: String(e) };
}
