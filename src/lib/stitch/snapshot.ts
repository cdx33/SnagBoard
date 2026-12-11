/**
 * Files from a paste, a drop or the file picker can be temporary: a screenshot thumbnail dragged from macOS or the iOS Simulator,
 * or an image pasted from the clipboard, stops being readable once the event is over ("A requested file or directory could not
 * be found…", NotFoundError). So every file is read into memory *inside the event* and only the in-memory copy is used afterwards
 * (thumbnails, stitching, upload).
 */
export interface Snapshot {
  /** Same order as given; files that could not be read are left out. */
  files: File[];
  /** One message per file that could not be read, with its name. */
  problems: string[];
}

const label = (file: File) => file.name || "Pasted screenshot";

async function copyOf(file: File): Promise<File | string> {
  try {
    // `arrayBuffer()` starts reading as it is called, i.e. before the event handler returns.
    const bytes = await file.arrayBuffer();
    return new File([bytes], file.name, { type: file.type, lastModified: file.lastModified });
  } catch (err) {
    console.error("[stitch] could not read file at add time", err);
    return `Couldn't read ${label(file)}. Add it again, or save it to a folder first.`;
  }
}

/** Call synchronously from the event handler: every read is started before the first `await`. */
export async function snapshotFiles(files: readonly File[]): Promise<Snapshot> {
  const reads = files.map(copyOf);
  const done = await Promise.all(reads);
  return {
    files: done.filter((r): r is File => typeof r !== "string"),
    problems: done.filter((r): r is string => typeof r === "string"),
  };
}
