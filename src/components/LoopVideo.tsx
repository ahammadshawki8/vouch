/**
 * A short silent animation that explains a step (public/media). Served as WebM and MP4, a fraction
 * of the size of the GIFs they were made from. With reduced motion it shows its first frame and
 * plays only when asked.
 */
export function LoopVideo({
  name,
  width,
  height,
  label,
  className,
}: {
  name: "story" | "camera" | "upload";
  width: number;
  height: number;
  label: string;
  className?: string;
}) {
  const still = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <video
      className={className}
      width={width}
      height={height}
      poster={`/media/${name}.jpg`}
      autoPlay={!still}
      controls={still}
      loop
      muted
      playsInline
      preload={still ? "none" : "auto"}
      role="img"
      aria-label={label}
    >
      <source src={`/media/${name}.webm`} type="video/webm" />
      <source src={`/media/${name}.mp4`} type="video/mp4" />
    </video>
  );
}
