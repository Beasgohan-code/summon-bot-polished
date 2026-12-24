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
