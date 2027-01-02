// Rich message helpers (Bot API 10.x rich messages via markdown mode).
//
// sendRichMessage accepts exactly one of html / markdown / blocks. Markdown
// (a GitHub-flavoured dialect) is the most portable: headings, tables, lists,
// blockquotes and inline **bold** / *italic* / `code` all render, and the same
// source can degrade to a classic HTML message if rich sending ever fails
// (core.js falls back automatically). Limits: 32,768 UTF-8 chars, 500 blocks.

export function md(text) {
  return String(text ?? '');
}

export function heading(level, text) {
  const hashes = '#'.repeat(Math.min(6, Math.max(1, level || 1)));
  return `${hashes} ${text}`;
}

export function quote(text) {
  return String(text).split('\n').map((line) => `> ${line}`).join('\n');
}

export function bulletList(items) {
  return items.map((item) => `- ${item}`).join('\n');
}

export function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
  return [head, sep, body].filter(Boolean).join('\n');
}

export function divider() {
  return '---';
}

/** Escape characters that are special in Telegram's markdown dialect. */
export function mdEscape(text) {
  return String(text ?? '').replace(/([\\`*_[\]()>#+.!=-])/g, '\\$1');
}

/**
 * In-card section label — Fiona's `rich_section`.
 *
 * The reference bot marks a section with a bold line (`<b>🌸 Title</b>`), not
 * with another heading: a card has exactly ONE heading, and everything below
 * it is a bold label.
 */
export function section(title, emoji = '🌸') {
  return `**${emoji ? `${emoji} ` : ''}${title}**`;
}

/**
 * Text progress bar with counts, e.g. `████░░░░░░ 4/10`.
 * Width is clamped; counts are clamped to [0, max].
 */
export function progressBar(current, maximum, width = 12) {
  const max = Math.max(1, Number(maximum) || 0);
  const cur = Math.min(max, Math.max(0, Number(current) || 0));
  const w = Math.min(24, Math.max(2, Math.floor(Number(width) || 12)));
  const filled = Math.round((cur / max) * w);
  return `${'█'.repeat(filled)}${'░'.repeat(w - filled)} ${cur}/${max}`;
}

/** Two-column Metric|Value table from [label, value] pairs. */
export function statTable(pairs) {
  return table(['Metric', 'Value'], pairs.map(([k, v]) => [String(k), String(v)]));
}

/** Card: bold title line followed by a blockquote body. */
export function card(title, lines) {
  const body = (Array.isArray(lines) ? lines : [lines]).map((l) => `> ${l}`).join('\n');
  return `**${title}**\n${body}`;
}

// ---------------------------------------------------------------- Summon Bot kit
// Shared with the Fiona / Waifu web UI: a small, deliberate set of typographic
// helpers so every panel opens the same way and reads the same way.

/** Map ASCII letters/digits to Unicode Mathematical Sans-Serif Bold glyphs. */
export function sansBold(text) {
  let out = '';
  for (const ch of String(text ?? '')) {
    const o = ch.codePointAt(0);
    if (ch >= 'A' && ch <= 'Z') out += String.fromCodePoint(0x1d5d4 + o - 65);
    else if (ch >= 'a' && ch <= 'z') out += String.fromCodePoint(0x1d5ee + o - 97);
    else if (ch >= '0' && ch <= '9') out += String.fromCodePoint(0x1d7ec + o - 48);
    else out += ch;
  }
  return out;
}

/** Small tracked label, e.g. `C O L L E C T I O N` — used inside a card body. */
export function eyebrow(text) {
  return String(text ?? '').toUpperCase().split('').join(' ');
}

/**
 * Spark-framed progress bar: `✨●●●●◦◦◦◦✨` — Fiona's `rich_progress_bar`.
 * The empty cells are the faint circle Fiona uses, not the hollow circle.
 */
export function sparkBar(current, maximum, width = 12) {
  const max = Number(maximum) || 0;
  const cur = Math.max(0, Number(current) || 0);
  const w = Math.min(24, Math.max(4, Math.floor(Number(width) || 12)));
  const filled = max <= 0 ? w : Math.min(w, Math.round((cur / max) * w));
  return `✨${'●'.repeat(filled)}${'◦'.repeat(w - filled)}✨`;
}

/**
 * Canonical card heading: `#### ✨ Title`.
 *
 * The reference bot opens every card with an `<h4>` heading, which is the
 * fourth heading level — the same level every card in the reference bot
 * uses. A card has exactly one heading; the bold labels below it are
 * sections, not headings.
 */
export function cardHeading(title, emoji = '✨') {
  return `#### ${emoji ? `${emoji} ` : ''}${title}`;
}

/** A labelled callout line used for tips and footers. */
export function note(text) {
  return `> ${text}`;
}
