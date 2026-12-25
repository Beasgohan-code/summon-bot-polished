// handlers/inline_query.js — inline character search (@SummonBot <name>).
import { api } from 'sdk';
import { searchCharacters } from '../lib/services.js';
import { store, prepare } from '../lib/core.js';
import { btn, characterInfoRich, rarityLabel } from '../lib/ui.js';

export default async function (inlineQuery, ctx) {
  const boot = await prepare(ctx.update, inlineQuery.from, null);
  if (!boot) return;
  const query = String(inlineQuery.query ?? '').trim();
  const results = await searchCharacters(store, query, 20);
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
