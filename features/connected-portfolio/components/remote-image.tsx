"use client";

import { useState, type ComponentProps, type ReactNode } from "react";

/**
 * Plain <img> for images hosted on the candidate's site (favicons, previews). Those hosts are
 * arbitrary and often block hotlinking, so a broken image swaps to `fallback`. The ref check
 * covers images that failed before hydration, when `onError` has already fired.
 */
export function RemoteImage({
  src,
  fallback,
  alt = "",
  ...props
}: Omit<ComponentProps<"img">, "src"> & {
  src: string | null | undefined;
  fallback: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) return <>{fallback}</>;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...props}
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0) setFailedSrc(src);
      }}
      onError={() => setFailedSrc(src)}
    />
  );
}