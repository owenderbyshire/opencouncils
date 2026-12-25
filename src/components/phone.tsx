import { dialled } from "@/lib/phone";

/** A phone number as the council writes it, as a link where it holds a number to dial. */
export function Phone({ text, className }: { text: string; className?: string }) {
  const number = dialled(text);
  return number ? (
    <a href={`tel:${number}`} className={className}>
      {text}
    </a>
  ) : (
    <span className={className}>{text}</span>
  );
}
