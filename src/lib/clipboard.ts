import { toast } from "sonner";

/**
 * Copies text and toasts the result. Call it straight from the click handler (Safari only allows clipboard
 * writes during the click), with the text already prepared.
 */
export async function copyText(
  text: string,
  /** Success toast; null = the caller shows its own. */
  done: string | null = "Copied",
  failed = "Couldn't copy. Try again or use Download.",
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    if (done) toast.success(done);
    return true;
  } catch {
    toast.error(failed);
    return false;
  }
}

/**
 * Copies an image (PNG from `url`) to the clipboard (SPEC §6.2 "Copy card for Claude"). The `ClipboardItem` gets a
 * promise so the write starts inside the click (Safari). When the browser can't write images, downloads the file
 * instead and says so. Returns how it ended.
 */
export async function copyImage(url: string, fileName: string, label = "Card", app = "Claude"): Promise<"copied" | "downloaded" | "failed"> {
  const blob = () =>
    fetch(url, { cache: "no-cache" }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.blob();
    });
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("no image clipboard");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob() })]);
    toast.success(`${label} copied — paste it into ${app}`);
    return "copied";
  } catch {
    try {
      const file = await blob();
      const href = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = href;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
      toast.success(`This browser can't copy images — downloaded ${fileName} instead. Attach it in ${app}.`);
      return "downloaded";
    } catch {
      toast.error(`Couldn't get the ${label.toLowerCase()}. Try again.`);
      return "failed";
    }
  }
}
