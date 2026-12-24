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

/** Section heading (###) with optional leading emoji — Fiona rich_section parity. */
export function section(title, emoji = '') {
  return `### ${emoji ? `${emoji} ` : ''}${title}`;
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
