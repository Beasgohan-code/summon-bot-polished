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
    ['Pack', info.setName ? `https://t.me/addstickers/${info.setName}` : '—'],
  ];
  const body = rows.map(([k, v]) => `<b>${k}</b> · ${v}`).join('\n');
  const ids = [
    `<b>file_id</b> · <code>${info.fileId}</code>`,
    `<b>file_unique_id</b> · <code>${info.fileUniqueId}</code>`,
  ].join('\n');
  return [eyebrow('sticker tools'), `## 🏷️ Sticker info`, `<blockquote>${body}</blockquote>`, `<blockquote expandable>${ids}</blockquote>`].join('\n');
}

/** "Open sticker pack" button, mirroring Fiona's pack markup. */
export function stickerPackKeyboard(info) {
  const name = String(info?.setName ?? '');
  if (!/^[A-Za-z0-9_]{1,64}$/.test(name)) return null;
  return { inline_keyboard: [[{ text: '📦 Open sticker pack', url: `https://t.me/addstickers/${name}` }]] };
}

export function stickerIdCard(info) {
  return [eyebrow('sticker tools'), `## 🏷️ Sticker IDs`, `<blockquote><b>file_id</b> · <code>${info.fileId}</code>\n<b>file_unique_id</b> · <code>${info.fileUniqueId}</code>\n<b>Pack</b> · ${info.setName || '—'}</blockquote>`].join('\n');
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

/**
 * Best-effort quote cards. The original renders the quote onto an image with
 * Pillow; the serverless runtime has no rasteriser, so these are rich-text
 * quote cards carrying the same content.
 */
export function quoteCard({ text, author, nested }) {
  const lines = [`<blockquote>${escapeHtml(text)}</blockquote>`];
  if (nested) lines.push(`<blockquote><b>In reply to</b> · ${escapeHtml(nested)}</blockquote>`);
  lines.push(`— <b>${escapeHtml(author)}</b>`);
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
