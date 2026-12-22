/** Points down. Turn it with a rotate class. */
export function Arrow({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      className={`size-[0.8em] shrink-0 ${className ?? ""}`}
    >
      <path d="M8 2v11.5M3 8.75 8 13.75l5-5" />
    </svg>
  );
}
