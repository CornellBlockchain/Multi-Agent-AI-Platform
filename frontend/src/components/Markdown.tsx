import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { plainMath } from "../lib/markdown";

/** Links in model-written Markdown open in a new tab. */
export const markdownComponents: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};

/**
 * Model-written Markdown (an answer or an agent's findings). Memoized on its
 * text: the dashboard re-renders every second while a run is live, and
 * re-parsing long Markdown each time would cost frames during animations.
 */
export const Markdown = memo(function Markdown({ text, className }: { text: string; className: string }) {
  return (
    <div className={className}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {plainMath(text)}
      </ReactMarkdown>
    </div>
  );
});
