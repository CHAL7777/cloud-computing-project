import { photos, type PhotoName } from "@/lib/photos";

/**
 * Responsive, lazy-loaded photo. `sizes` tells the browser how wide the photo is drawn,
 * so phones download the 640px file and only large high-density screens the 1200px one.
 * Static export: no image server, so the variants are pre-built in public/images.
 */
export function Photo({
  name,
  sizes = "(min-width: 1024px) 560px, 320px",
  className = "",
  position,
  priority = false,
  decorative = false,
}: {
  name: PhotoName;
  sizes?: string;
  className?: string;
  /** CSS object-position, to keep the face in frame when the photo is cropped. */
  position?: string;
  /** Above the fold: load immediately instead of lazily. */
  priority?: boolean;
  decorative?: boolean;
}) {
  const photo = photos[name];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static export, variants pre-built
    <img
      src={`${photo.base}-${photo.widths[0]}.webp`}
      srcSet={photo.widths.map((w) => `${photo.base}-${w}.webp ${w}w`).join(", ")}
      sizes={sizes}
      width={photo.width}
      height={photo.height}
      alt={decorative ? "" : photo.alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={className}
      style={position ? { objectPosition: position } : undefined}
    />
  );
}
