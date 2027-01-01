import type { WebVariant } from "@/lib/web-variant";

export function VariantLabel({ variant }: { variant: WebVariant }) {
  const { compact, full } = variant;
  if (compact === full) return full;
  return (
    <>
      <span className="md:hidden" aria-hidden="true" title={full}>
        {compact}
      </span>
      <span className="sr-only md:not-sr-only">{full}</span>
    </>
  );
}
