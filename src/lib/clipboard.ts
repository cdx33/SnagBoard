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
