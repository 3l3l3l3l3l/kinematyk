import React from 'react';

interface CodeSyntaxViewProps {
  code: string;
}

const KEYWORD_RE = /\b(DEF|END|MODULE|ENDMODULE|PROC|ENDPROC|PTP|LIN|CIRC|MoveJ|MoveL|MoveC|MoveAbsJ|movej|movel|movec|WAIT|WaitTime|WaitDI|SetDO|FOR|ENDFOR|IF|THEN|ENDIF|BAS|def|end|while|sleep|sync|set_digital_out|get_digital_in)\b/g;

function highlightLine(line: string, idx: number): React.ReactNode {
  const trimmed = line.trimStart();
  if (
    trimmed.startsWith(';') ||
    trimmed.startsWith('!') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('&')
  ) {
    return (
      <div key={idx} className="text-[#687487]">
        {line || ' '}
      </div>
    );
  }

  const parts: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  KEYWORD_RE.lastIndex = 0;

  while ((match = KEYWORD_RE.exec(line)) !== null) {
    if (match.index > last) {
      parts.push(
        <span key={`t-${last}`} className="text-[#CBD5E1]">
          {line.slice(last, match.index)}
        </span>,
      );
    }
    parts.push(
      <span key={`k-${match.index}`} className="text-[#F97316] font-semibold">
        {match[0]}
      </span>,
    );
    last = match.index + match[0].length;
  }

  const tail = line.slice(last);
  // Highlight numeric literals lightly in sky blue
  const tokens = tail.split(/(-?\d+(?:\.\d+)?)/g);
  tokens.forEach((tok, ti) => {
    if (!tok) return;
    if (/^-?\d+(?:\.\d+)?$/.test(tok)) {
      parts.push(
        <span key={`n-${last}-${ti}`} className="text-[#38BDF8]">
          {tok}
        </span>,
      );
    } else {
      parts.push(
        <span key={`s-${last}-${ti}`} className="text-[#CBD5E1]">
          {tok}
        </span>,
      );
    }
  });

  return <div key={idx}>{parts.length ? parts : ' '}</div>;
}

export function CodeSyntaxView({ code }: CodeSyntaxViewProps) {
  const lines = code.split('\n');
  return (
    <pre className="w-full h-full overflow-auto eng-scroll p-2 bg-[#0D1014] border border-[#262C36] font-mono tabular-nums text-[10.5px] leading-[1.48] whitespace-pre">
      {lines.map((line, i) => (
        <div key={i} className="flex gap-2">
          <span className="text-[#475569] select-none w-[20px] text-right shrink-0">
            {i + 1}
          </span>
          <div className="min-w-0">{highlightLine(line, i)}</div>
        </div>
      ))}
    </pre>
  );
}
