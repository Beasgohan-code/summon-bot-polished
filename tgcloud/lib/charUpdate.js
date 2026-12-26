// Shared character-field update helpers used by /updatechar (wizard and pipe
// form) and /maxupdate (bulk), so the rules live in one place.
import { normalizeName, RARITIES, rarityFromText } from './game.js';

export const UPDATE_FIELDS = ['name', 'series', 'rarity'];

export const FIELD_TITLES = { name: 'Name', series: 'Series', rarity: 'Rarity', photo: 'Image' };

/** Map a user-typed rarity (1–18 or a name) to its catalog key, or null. */
export function parseRarityInput(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const key = /^\d+$/.test(text) ? RARITIES[Number(text) - 1]?.key : rarityFromText(text)?.key;
  return key ?? null;
}

/** Column patch for one field. Returns null when the value is unusable. */
export function fieldPatch(field, value, rarityKey = null) {
  const text = String(value ?? '').trim();
  if (field === 'name') return text ? { name: text, nameKey: normalizeName(text) } : null;
  if (field === 'series') return text ? { series: text } : null;
  if (field === 'photo') return text ? { photo: text } : null;
  if (field === 'rarity') return rarityKey ? { rarity: rarityKey } : null;
  return null;
}

/** Apply one field to one character; keeps the old name as a lookup alias. */
export async function applyFieldUpdate(store, character, field, value, rarityKey = null) {
  const patch = fieldPatch(field, value, rarityKey);
  if (!patch) return null;
  const updated = await store.patchCharacter(character.id, patch);
  if (field === 'name' && updated && patch.nameKey !== character.nameKey) {
    await store.metaSet(`alias:${character.nameKey}`, String(character.id));
  }
  return updated;
}
