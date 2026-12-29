export type TextBlock = { type: "text"; text: string } | { type: "list"; items: string[] };

const BULLET = /^\s*(?:[-•*]|\d+[.)])\s+/;

/**
 * Splits saved job text into paragraphs and lists. Text with no bullets of its
 * own is a list when `lines` is set, for fields written one item per line.
 */
export function textBlocks(text: string | null | undefined, options?: { lines?: boolean }) {
  const lines = (text ?? "")
    .split(/\n+/)
    // Markdown hard breaks leave a trailing backslash.
    .map((line) => line.replace(/\s*\\+$/, "").trim())
    .filter(Boolean);
  const asList =
    options?.lines && lines.length > 1 && !lines.some((line) => BULLET.test(line));
  const blocks: TextBlock[] = [];
  for (const line of lines) {
    if (!asList && !BULLET.test(line)) {
      blocks.push({ type: "text", text: line });
      continue;
    }
    const item = line.replace(BULLET, "");
    const last = blocks.at(-1);
    if (last?.type === "list") last.items.push(item);
    else blocks.push({ type: "list", items: [item] });
  }
  return blocks;
}
