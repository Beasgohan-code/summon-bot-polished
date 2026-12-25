// Sticker tools — port of Fiona / Waifu's `plugins/stickers`.
// Metadata commands are exact; file exports download the original bytes through
// the Bot API and re-upload them (no image transcoding exists on the serverless
// runtime, so static stickers go out as their original WebP and video stickers
// as their original WebM instead of PNG/MP4).
import { api, InputFile } from 'sdk';
import { eyebrow } from './rich.js';

export function stickerFromMessage(message) {
  const sticker = message?.reply_to_message?.sticker ?? message?.sticker;
  return sticker ?? null;
}

export function stickerKind(sticker) {
  if (!sticker) return null;
  if (sticker.is_video) return 'video';
  if (sticker.is_animated) return 'animated';
  return 'static';
}

export function stickerInfo(sticker) {
  if (!sticker) return null;
  const kind = stickerKind(sticker);
  return {
    kind,
    fileId: sticker.file_id ?? '',
    fileUniqueId: sticker.file_unique_id ?? '',
    width: Number(sticker.width ?? 0),
    height: Number(sticker.height ?? 0),
    emoji: sticker.emoji ?? '',
    setName: sticker.set_name ?? '',
    isAnimated: Boolean(sticker.is_animated),
    isVideo: Boolean(sticker.is_video),
    mimeType: sticker.mime_type ?? '',
    fileSize: Number(sticker.file_size ?? 0),
    thumbnail: sticker.thumbnail?.file_id ?? '',
  };
}

const KIND_LABEL = { static: 'Static sticker', animated: 'Animated sticker (TGS)', video: 'Video sticker (WebM)' };

/** Nyxa-flavoured info card for a sticker. */
export function stickerInfoCard(info) {
  const rows = [
    ['Format', KIND_LABEL[info.kind] ?? info.kind],
    ['Emoji', info.emoji || '—'],
    ['Size', info.width && info.height ? `${info.width}×${info.height}` : '—'],
    ['File type', info.mimeType || '—'],
    ['File size', info.fileSize ? `${Math.round(info.fileSize / 1024)} KB` : '—'],
    ['Pack', info.setName ? `<a href="https://t.me/addstickers/${info.setName}">${info.setName}</a>` : 'Not in a named pack'],
  ];
  const body = rows.map(([k, v]) => `<b>${k}</b> · ${v}`).join('\n');
  const ids = [
    `<b>file_id</b> · <code>${info.fileId}</code>`,
    `<b>file_unique_id</b> · <code>${info.fileUniqueId}</code>`,
  ].join('\n');
  return [eyebrow('sticker tools'), `## 🏷️ Sticker information`, `<blockquote>${body}</blockquote>`, `<blockquote expandable>${ids}</blockquote>`].join('\n');
}

/** "Open sticker pack" button, mirroring Fiona's pack markup. */
export function stickerPackKeyboard(info) {
  const name = String(info?.setName ?? '');
  if (!/^[A-Za-z0-9_]{1,64}$/.test(name)) return null;
  return { inline_keyboard: [[{ text: '📦 Open sticker pack', url: `https://t.me/addstickers/${name}` }]] };
}

export function stickerIdCard(info) {
  return [eyebrow('sticker tools'), `## 🏷️ Sticker IDs`, `<blockquote><b>File ID</b>\n<code>${info.fileId}</code>\n\n<b>Unique ID</b>\n<code>${info.fileUniqueId}</code></blockquote>`, `<blockquote expandable><b>Pack</b> · ${info.setName || 'Not in a named pack'}</blockquote>`].join('\n');
}

function extensionFor(info) {
  if (info.kind === 'video') return 'webm';
  if (info.kind === 'animated') return 'tgs';
  return 'webp';
}

function mimeFor(info) {
  if (info.mimeType) return info.mimeType;
  if (info.kind === 'video') return 'video/webm';
  if (info.kind === 'animated') return 'application/x-tgsticker';
  return 'image/webp';
}

/** Download the sticker's bytes and re-send them as a document. */
export async function exportStickerFile(chatId, info, { caption } = {}) {
  const bytes = await api.getFileContent(info.fileId);
  const name = `sticker-${info.fileUniqueId}.${extensionFor(info)}`;
  return api.sendDocument({
    chat_id: chatId,
    document: new InputFile(bytes, name, { type: mimeFor(info) }),
    ...(caption ? { caption } : {}),
    ...{ parse_mode: 'HTML', link_preview_options: { is_disabled: true } },
  });
}

/** Colours Fiona accepts for a quote background. */
const QUOTE_COLORS = {
  black: { hex: '#1c202b', chip: '⬛' },
  navy: { hex: '#281f42', chip: '🟪' },
  teal: { hex: '#1a3947', chip: '🟦' },
  wine: { hex: '#412330', chip: '🟥' },
  forest: { hex: '#273a31', chip: '🟩' },
  white: { hex: '#ffffff', chip: '⬜' },
  red: { hex: '#ff0000', chip: '🟥' },
  orange: { hex: '#ff7f00', chip: '🟧' },
  yellow: { hex: '#ffff00', chip: '🟨' },
  green: { hex: '#00ff00', chip: '🟩' },
  blue: { hex: '#0000ff', chip: '🟦' },
  purple: { hex: '#800080', chip: '🟪' },
  pink: { hex: '#ffc0cb', chip: '🩷' },
  cyan: { hex: '#00ffff', chip: '🩵' },
  magenta: { hex: '#ff00ff', chip: '🩷' },
  brown: { hex: '#8b4513', chip: '🟫' },
  gray: { hex: '#808080', chip: '🩶' },
  grey: { hex: '#808080', chip: '🩶' },
};

/** The five backgrounds Fiona picks from for `random`. */
const QUOTE_RANDOM = ['black', 'navy', 'teal', 'wine', 'forest'];

/**
 * Parse Fiona's quote options: `/q [r] [colour]`.
 *
 * `r` (or `reply`) nests the previous message, the colour is a hex value, a
 * colour name or `random`. Anything else is an error the caller turns into a
 * card — never a silent fallback.
 */
export function parseQuoteOptions(tokens = []) {
  const args = [...tokens].map((value) => String(value ?? '').trim()).filter(Boolean);
  let nested = false;
  if (args.length && ['r', 'reply'].includes(args[0].toLowerCase())) {
    nested = true;
    args.shift();
  }
  if (args.length > 1) throw new Error('Too many quote options');
  if (!args.length) return { nested, color: null };
  const raw = args[0];
  if (/^\d+$/.test(raw)) throw new Error('Multiple-message quotes are not supported yet');
  if (raw.toLowerCase() === 'random') {
    return { nested, color: QUOTE_RANDOM[Math.floor(Math.random() * QUOTE_RANDOM.length)] };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(raw) && !/^[A-Za-z]{1,20}$/.test(raw)) throw new Error('Invalid color');
  const named = QUOTE_COLORS[raw.toLowerCase()];
  if (named) return { nested, color: raw.toLowerCase() };
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return { nested, color: raw.toLowerCase() };
  throw new Error('Invalid color');
}

/** The chip + hex value behind a parsed quote colour name. */
export function quoteColor(value) {
  const key = String(value ?? '').toLowerCase();
  const named = QUOTE_COLORS[key];
  if (named) return named;
  if (/^#[0-9a-fA-F]{6}$/.test(key)) {
    return { hex: key, chip: '🎨' };
  }
  return null;
}

/**
 * Best-effort quote cards. The original renders the quote onto an image with
 * Pillow; the serverless runtime has no rasteriser, so these are rich-text
 * quote cards carrying the same content.
 */
export function quoteCard({ text, author, nested, color }) {
  const lines = [`<blockquote>${escapeHtml(text)}</blockquote>`];
  if (nested) lines.push(`<blockquote><b>In reply to</b> · ${escapeHtml(nested)}</blockquote>`);
  lines.push(`— <b>${escapeHtml(author)}</b>`);
  const tone = quoteColor(color);
  if (tone) lines.push(`<i>Background</i> · ${tone.chip} <code>${tone.hex}</code>`);
  return [eyebrow('quote'), '## 💬 Quote', lines.join('\n')].join('\n');
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

/** `/mmf` fallback: send the photo back with the caption text attached. */
export async function captionPhoto(chatId, photo, caption) {
  const bytes = await api.getFileContent(photo.file_id);
  const mime = photo.mime_type ?? 'image/jpeg';
  return api.sendPhoto({
    chat_id: chatId,
    photo: new InputFile(bytes, `captioned.${mime.includes('png') ? 'png' : 'jpg'}`, { type: mime }),
    caption,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
  });
}
