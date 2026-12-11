"use client";

import hljs from "highlight.js/lib/core";
import csharp from "highlight.js/lib/languages/csharp";
import diff from "highlight.js/lib/languages/diff";
import { useMemo } from "react";

hljs.registerLanguage("csharp", csharp);
hljs.registerLanguage("diff", diff);

export function CodeBlock({ code, language }: { code: string; language: "csharp" | "diff" }) {
  // highlight.js escapes the source, so the generated markup is safe to inject.
  const html = useMemo(() => hljs.highlight(code, { language, ignoreIllegals: true }).value, [code, language]);
  return (
    <pre
      // Allow selecting code without starting a card swipe.
      onPointerDown={(e) => e.stopPropagation()}
      className="scroll-panel cursor-text overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 font-mono text-xs leading-relaxed text-zinc-300"
    >
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}
