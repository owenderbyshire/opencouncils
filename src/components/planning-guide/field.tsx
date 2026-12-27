/** What a box to type in and a list to choose from both wear: one height, so that they line up side by side. */
export const FIELD = "field h-11";

/** One of them, under its name. */
export function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-small font-semibold">{label}</span>
      {children}
    </label>
  );
}
