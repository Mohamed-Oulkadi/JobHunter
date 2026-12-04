import { Fragment } from "react";
import { tokenizeWithHighlights } from "@/lib/matching/highlight";
import { cn } from "@/lib/utils";

export interface HighlightedTextProps {
  text: string;
  terms: readonly string[];
  className?: string;
  highlightClassName?: string;
}

/**
 * Renders text with matched skill terms wrapped in <mark> elements using React
 * text nodes only (never dangerouslySetInnerHTML), keeping untrusted job text XSS-safe.
 */
export function HighlightedText({
  text,
  terms,
  className,
  highlightClassName,
}: HighlightedTextProps) {
  const segments = tokenizeWithHighlights(text, terms);

  return (
    <span className={className}>
      {segments.map((segment, index) =>
        segment.matched ? (
          <mark
            key={`${index}-${segment.text}`}
            title={
              segment.canonicalTerm && segment.canonicalTerm !== segment.text
                ? `Matched skill: ${segment.canonicalTerm}`
                : undefined
            }
            className={cn(
              "rounded-sm bg-amber-200/80 px-0.5 font-medium text-foreground dark:bg-amber-500/30",
              highlightClassName,
            )}
          >
            {segment.text}
          </mark>
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </span>
  );
}
