import { cn } from "cn";

/** Package thumbnail (object URL from the zip), cropped to the top for long screens. */
export function ScreenThumb({ src, alt, width, className }: { src: string | undefined; alt: string; width: number; className?: string }) {
  return (
    <div
      className={cn("shrink-0 overflow-hidden rounded-md border bg-neutral-100", className)}
      style={{ width, height: Math.round(width * 1.6) }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- local blob: URL from the package
        <img src={src} alt={alt} width={width} crossOrigin="anonymous" className="block w-full object-cover object-top" />
      ) : null}
    </div>
  );
}
