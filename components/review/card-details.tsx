"use client";

import type { ReactNode } from "react";
import type { ReviewSymbol } from "@/lib/types";
import { kindLabel } from "@/lib/client/review";
import { CodeBlock } from "./code-block";

/** Read-only context shown when a card is expanded. Generous on purpose. */
export function CardDetails({ symbol }: { symbol: ReviewSymbol }) {
  const rows: Array<[string, ReactNode]> = [];
  const add = (label: string, value: ReactNode | undefined | null) => {
    if (value !== undefined && value !== null && value !== "") rows.push([label, value]);
  };

  add(
    "Change",
    symbol.changeKind === "renamed" ? (
      <>
        Renamed from <Mono>{symbol.previousName}</Mono>
      </>
    ) : (
      "New"
    ),
  );
  add("Kind", kindLabel(symbol));
  add("Accessibility", symbol.accessibility);
  add("Namespace", symbol.namespace ? <Mono>{symbol.namespace}</Mono> : "(global namespace)");
  add("Containing type", symbol.containingType && <Mono>{symbol.containingType}</Mono>);
  add("Fully qualified name", <Mono>{symbol.qualifiedName}</Mono>);
  add("Previous qualified name", symbol.previousQualifiedName && <Mono>{symbol.previousQualifiedName}</Mono>);
  add(
    "File",
    <Mono>
      {symbol.filePath}:{symbol.lineNumber}
    </Mono>,
  );
  add("Previous file", symbol.previousFilePath && <Mono>{symbol.previousFilePath}</Mono>);
  add("Other parts", symbol.otherFilePaths && <List items={symbol.otherFilePaths} />);
  add("Base type", symbol.baseType && <Mono>{symbol.baseType}</Mono>);
  add(symbol.kind === "method" ? "Implements" : "Interfaces", symbol.interfaces && <List items={symbol.interfaces} />);
  add("Return type", symbol.returnType && <Mono>{symbol.returnType}</Mono>);
  add("Parameters", symbol.parameters && <List items={symbol.parameters} />);
  add("Generic parameters", symbol.genericParameters && <List items={symbol.genericParameters} />);
  add("Attributes", symbol.attributes && <List items={symbol.attributes} />);
  add("Modifiers", symbol.modifiers?.join(" "));

  return (
    <div className="space-y-6 text-sm">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-[10rem_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-zinc-500">{label}</dt>
            <dd className="min-w-0 break-words text-zinc-200">{value}</dd>
          </div>
        ))}
      </dl>

      {symbol.signature && (
        <Section title="Declaration">
          <CodeBlock code={symbol.signature} language="csharp" />
        </Section>
      )}
      {symbol.documentation && (
        <Section title="Documentation">
          <pre className="rounded-xl bg-zinc-950/80 p-3 font-mono text-xs whitespace-pre-wrap text-zinc-300">{symbol.documentation}</pre>
        </Section>
      )}
      {symbol.sourceCode && (
        <Section title="Source">
          <CodeBlock code={symbol.sourceCode} language="csharp" />
        </Section>
      )}
      {symbol.gitDiff && (
        <Section title="Git diff">
          <CodeBlock code={symbol.gitDiff} language="diff" />
        </Section>
      )}
      {symbol.members && (
        <Section title="Members">
          <CodeList items={symbol.members} />
        </Section>
      )}
      {symbol.siblingMembers && (
        <Section title={`Other members of ${symbol.containingType ?? "the containing type"}`}>
          <CodeList items={symbol.siblingMembers} />
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold tracking-wider text-zinc-500 uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono text-[0.8rem]">{children}</span>;
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="space-y-0.5">
      {items.map((item) => (
        <li key={item} className="font-mono text-[0.8rem]">
          {item}
        </li>
      ))}
    </ul>
  );
}

function CodeList({ items }: { items: string[] }) {
  return <CodeBlock code={items.join("\n")} language="csharp" />;
}
