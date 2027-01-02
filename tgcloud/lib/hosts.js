// hosts.js — image and video hosts for character art (Fiona's upload hosts).
//
// Catbox needs no key. ImgBB (images only) and Endtrz (images, GIFs, videos)
// read their keys from owner settings: `imgbb:keys` (comma-separated, tried in
// order) and `endtrz:key`. Keys are never echoed back to chat.
import { api } from 'sdk';

export const HOST_LABELS = { telegram: 'Telegram', imgbb: 'ImgBB', catbox: 'Catbox', endtrz: 'Endtrz' };
export const CHARACTER_MEDIA_HOSTS = new Set(['files.catbox.moe', 'i.ibb.co', 'endtrz.vercel.app']);
const IMGBB_UPLOAD_URL = 'https://api.imgbb.com/1/upload';
const CATBOX_API = 'https://catbox.moe/user/api.php';
const ENDTRZ_API = 'https://endtrz.vercel.app/api';
const CATBOX_MAX_BYTES = 200 * 1024 * 1024;

/** Media kind from a URL's extension: photo, animation (GIF) or video. */
export function mediaKindFromUrl(url) {
  let path = '';
  try { path = new URL(url).pathname.toLowerCase(); } catch { return 'photo'; }
  if (/\.(mp4|webm|mov)$/.test(path)) return 'video';
  if (/\.gif$/.test(path)) return 'animation';
  return 'photo';
}

/**
 * How a stored character photo should be sent. Telegram file ids are photos;
 * hosted links take their kind from the file extension.
 */
export function storedMediaKind(photo) {
  return String(photo ?? '').startsWith('http') ? mediaKindFromUrl(photo) : 'photo';
}

/**
 * Accept only a direct HTTPS link to Catbox, ImgBB or Endtrz.
 * Returns { url, kind } or throws an Error whose message is safe to show.
 */
export function requireCharacterMediaUrl(raw) {
  const value = String(raw ?? '').trim();
  let parsed;
  try { parsed = new URL(value); } catch { parsed = null; }
  const ok = parsed && parsed.protocol === 'https:' && CHARACTER_MEDIA_HOSTS.has(parsed.hostname)
    && parsed.pathname.replace(/\//g, '') !== '' && !parsed.username && !parsed.password;
  if (!ok) throw new Error('Use a direct HTTPS link from files.catbox.moe, i.ibb.co, or endtrz.vercel.app.');
  return { url: value, kind: mediaKindFromUrl(value) };
}

/** Parse the comma-separated ImgBB key setting. */
export function parseImgbbKeys(raw) {
  return String(raw ?? '').split(',').map((k) => k.trim()).filter(Boolean);
}

/**
 * Hosts this owner can use for a media kind. Photos may stay on Telegram or go
 * to ImgBB; videos and GIFs need a host that serves the file itself (Catbox, Endtrz).
 */
export function hostsForKind(kind, { imgbbKeys = [], endtrzKey = '' } = {}) {
  const hosts = kind === 'photo' ? ['telegram'] : [];
  if (kind === 'photo' && imgbbKeys.length) hosts.push('imgbb');
  hosts.push('catbox');
  if (endtrzKey) hosts.push('endtrz');
  return hosts;
}

/** Read the owner's host keys from settings. */
export async function hostKeys(store) {
  const imgbbKeys = parseImgbbKeys(await store.metaGet('imgbb:keys').catch(() => ''));
  const endtrzKey = String((await store.metaGet('endtrz:key').catch(() => '')) ?? '').trim();
  return { imgbbKeys, endtrzKey };
}

function asBlob(bytes, kind) {
  const type = kind === 'video' ? 'video/mp4' : kind === 'animation' ? 'video/mp4' : 'image/jpeg';
  return new Blob([bytes], { type });
}

function fileName(kind) {
  return kind === 'photo' ? 'image.jpg' : kind === 'animation' ? 'animation.mp4' : 'video.mp4';
}

export async function uploadToImgbb(bytes, keys) {
  if (!keys.length) throw new Error('ImgBB keys are not set. Add them in /settings.');
  const errors = [];
  for (const [index, key] of keys.entries()) {
    try {
      const form = new FormData();
      form.append('key', key);
      form.append('image', asBlob(bytes, 'photo'), 'image.jpg');
      const res = await fetch(IMGBB_UPLOAD_URL, { method: 'POST', body: form });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data?.data?.url) return { url: data.data.url, kind: 'photo' };
      errors.push(`key #${index + 1}: ${data?.error?.message ?? `HTTP ${res.status}`}`);
    } catch (err) {
      errors.push(`key #${index + 1}: ${String(err?.message ?? err).slice(0, 200)}`);
    }
  }
  throw new Error(`ImgBB upload failed: ${errors.join(' | ')}`);
}

export async function uploadToCatbox(bytes, kind) {
  if (bytes.byteLength > CATBOX_MAX_BYTES) throw new Error('Catbox accepts files up to 200 MB.');
  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('fileToUpload', asBlob(bytes, kind), fileName(kind));
  const res = await fetch(CATBOX_API, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Catbox upload failed: HTTP ${res.status}`);
  const url = (await res.text()).trim();
  let parsed = null;
  try { parsed = new URL(url); } catch { parsed = null; }
  if (!parsed || parsed.protocol !== 'https:' || parsed.hostname !== 'files.catbox.moe' || !parsed.pathname.replace(/\//g, '')) {
    throw new Error('Catbox returned an invalid file URL.');
  }
  return { url, kind };
}

export async function uploadToEndtrz(bytes, kind, key) {
  if (!key || !/^[A-Za-z0-9_-]+$/.test(key)) throw new Error('Endtrz key is not set. Add it in /settings.');
  const form = new FormData();
  form.append('file', asBlob(bytes, kind), fileName(kind));
  const res = await fetch(`${ENDTRZ_API}/${key}/upload`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Endtrz upload failed: HTTP ${res.status}`);
  const data = await res.json().catch(() => null);
  const url = String(data?.url ?? '').trim();
  let parsed = null;
  try { parsed = new URL(url); } catch { parsed = null; }
  if (!parsed || parsed.protocol !== 'https:' || parsed.hostname !== 'endtrz.vercel.app' || !parsed.pathname.replace(/\//g, '')) {
    throw new Error('Endtrz returned an unexpected URL.');
  }
  return { url, kind };
}

/**
 * Download a Telegram file and upload it to the chosen host.
 * Returns { url, kind } with the kind the host actually serves.
 */
export async function uploadToHost(host, { fileId, kind, store }) {
  if (host === 'telegram') throw new Error('Telegram keeps the file, nothing to upload.');
  const bytes = await api.getFileContent(fileId);
  const { imgbbKeys, endtrzKey } = await hostKeys(store);
  if (host === 'imgbb') {
    if (kind !== 'photo') throw new Error('ImgBB takes images only.');
    return uploadToImgbb(bytes, imgbbKeys);
  }
  if (host === 'catbox') return uploadToCatbox(bytes, kind);
  if (host === 'endtrz') return uploadToEndtrz(bytes, kind, endtrzKey);
  throw new Error(`Unknown host: ${host}`);
}
