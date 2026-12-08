/**
 * Tiny, safe markup for footers: **bold**, *italic*, ***both*** and line breaks.
 * Produces plain data (rendered as React text nodes), never HTML.
 */

export interface TextRun {
  readonly text: string;
  readonly bold: boolean;
  readonly italic: boolean;
}

export type RichLine = readonly TextRun[];

const TOKEN = /\*\*\*([^*]+?)\*\*\*|\*\*([^*]+?)\*\*|\*([^*\s][^*]*?)\*/g;

function parseLine(line: string): RichLine {
  const runs: TextRun[] = [];
  const pushText = (text: string, bold: boolean, italic: boolean): void => {
    if (text === "") return;
    const last = runs.at(-1);
    if (last && last.bold === bold && last.italic === italic) {
      runs[runs.length - 1] = { ...last, text: last.text + text };
    } else {
      runs.push({ text, bold, italic });
    }
  };

  let cursor = 0;
  for (const match of line.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    pushText(line.slice(cursor, index), false, false);
    if (match[1] !== undefined) pushText(match[1], true, true);
    else if (match[2] !== undefined) pushText(match[2], true, false);
    else pushText(match[3], false, true);
    cursor = index + match[0].length;
  }
  pushText(line.slice(cursor), false, false);
  return runs;
}

export function parseRichText(source: string): readonly RichLine[] {
  return source.replace(/\r\n?/g, "\n").split("\n").map(parseLine);
}
