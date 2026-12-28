// handlers/inline_query.js — inline character search (@SummonBot <name>).
import { api } from 'sdk';
import { searchCharacters } from '../lib/services.js';
import { store, prepare } from '../lib/core.js';
import { btn, characterInfoRich, rarityLabel, esc } from '../lib/ui.js';
import { storedMediaKind } from '../lib/hosts.js';

async function collectionCharacters(ownerId, rarity) {
  const ids = [...new Set((await store.cardsByUser(ownerId)).map((c) => c.characterId))];
  const out = [];
  for (const id of ids) {
    const character = await store.getCharacter(id);
    if (character && (!rarity || character.rarity === rarity)) out.push(character);
    if (out.length >= 50) break;
  }
  return out;
}

export default async function (inlineQuery, ctx) {
  const boot = await prepare(ctx.update, inlineQuery.from, null);
  if (!boot) return;
  const query = String(inlineQuery.query ?? '').trim();
  // Fiona's harem buttons: "collection.<id>" lists that collector's characters,
  // "collection.<id>.AMV" only the AMV rarity.
  const collection = query.match(/^collection\.(\d+)(?:\.([a-z]+))?$/i);
  const results = collection
    ? await collectionCharacters(Number(collection[1]), collection[2]?.toLowerCase())
    : await searchCharacters(store, query, 20);
  const collectorsMarkup = (characterId) => ({
    inline_keyboard: [[btn('Find collectors', `whohaveit_${characterId}`, { style: 'primary', icon: 'USERS_GROUP' })]],
  });
  const out = results.map((character) => {
    // Fiona's inline character card.
    const text = characterInfoRich({
      name: character.name,
      anime: character.series,
      rarity: rarityLabel(character.rarity),
      id: character.id,
      heading: 'Waifu Character Card',
      icon: '🎴',
    });
    // The caption is classic HTML — inline results take an HTML caption.
    const description = `🌸 ${character.series} | 💎 ${rarityLabel(character.rarity)}`;
    const markup = collectorsMarkup(character.id);
    // Photos are inline photo results. GIFs and videos need a thumbnail we do not
    // store, so they come back as a text card that links to the file.
    const kind = storedMediaKind(character.photo);
    if (character.photo && kind !== 'photo') {
      return {
        type: 'article', id: String(character.id),
        title: character.name, description,
        input_message_content: { message_text: `${text}\n\n🎞️ <a href="${esc(character.photo)}">Watch the ${kind === 'animation' ? 'GIF' : 'video'}</a>`, parse_mode: 'HTML' },
        reply_markup: markup,
      };
    }
    if (character.photo?.startsWith('http')) {
      return {
        type: 'photo', id: String(character.id),
        photo_url: character.photo, thumb_url: character.photo,
        title: character.name, description,
        caption: text, parse_mode: 'HTML', reply_markup: markup,
      };
    }
    if (character.photo) {
      return {
        type: 'photo', id: String(character.id),
        photo_file_id: character.photo,
        title: character.name, description,
        caption: text, parse_mode: 'HTML', reply_markup: markup,
      };
    }
    return {
      type: 'article', id: String(character.id),
      title: `${character.art} ${character.name}`,
      description,
      input_message_content: { message_text: text, parse_mode: 'HTML' },
      reply_markup: markup,
    };
  });
  await api.answerInlineQuery({
    inline_query_id: inlineQuery.id, results: out, cache_time: 60,
  }).catch(() => undefined);
}
