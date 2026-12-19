import React from 'react';

interface MarkdownReportProps {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-900 dark:text-zinc-50">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-mono text-[12px] text-zinc-800 dark:text-zinc-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return (
        <em key={idx} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

export default function MarkdownReport({ content }: MarkdownReportProps) {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      i++;
      continue;
    }

    // Headings
    if (line.startsWith('### ')) {
      blocks.push(
        <h4
          key={i}
          className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mt-4 first:mt-0 mb-1.5"
        >
          {renderInline(line.slice(4))}
        </h4>
      );
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push(
        <h3
          key={i}
          className="text-base font-semibold text-zinc-900 dark:text-zinc-50 mt-5 first:mt-0 mb-2"
        >
          {renderInline(line.slice(3))}
        </h3>
      );
      i++;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push(
        <h2
          key={i}
          className="text-lg font-semibold text-zinc-900 dark:text-zinc-50 mt-5 first:mt-0 mb-2"
        >
          {renderInline(line.slice(2))}
        </h2>
      );
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(
          <li key={i} className="leading-relaxed">
            {renderInline(lines[i].trim().replace(/^[-*•]\s+/, ''))}
          </li>
        );
        i++;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className="list-disc pl-5 space-y-1 text-sm text-zinc-700 dark:text-zinc-300 my-2"
        >
          {items}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(
          <li key={i} className="leading-relaxed">
            {renderInline(lines[i].trim().replace(/^\d+\.\s+/, ''))}
          </li>
        );
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className="list-decimal pl-5 space-y-1 text-sm text-zinc-700 dark:text-zinc-300 my-2"
        >
          {items}
        </ol>
      );
      continue;
    }

    // Horizontal rule
    if (/^-{3,}$/.test(line)) {
      blocks.push(
        <hr key={i} className="border-zinc-200/80 dark:border-white/10 my-4" />
      );
      i++;
      continue;
    }

    // Paragraph (group consecutive non-empty plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^-{3,}$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p
        key={`p-${i}`}
        className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed my-2"
      >
        {renderInline(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="space-y-0.5">{blocks}</div>;
}
