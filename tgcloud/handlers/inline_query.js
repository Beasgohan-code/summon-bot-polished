// handlers/inline_query.js — inline character search (@SummonBot <name>).
import { api } from 'sdk';
import { searchCharacters } from '../lib/services.js';
import { store, prepare } from '../lib/core.js';
import { esc, characterLine, rarityLabel } from '../lib/ui.js';

export default async function (inlineQuery, ctx) {
  const boot = await prepare(ctx.update, inlineQuery.from, null);
  if (!boot) return;
  const query = String(inlineQuery.query ?? '').trim();
  const results = await searchCharacters(store, query, 20);
  const out = results.map((character) => {
    const text = characterLine(character);
    if (character.photo?.startsWith('http')) {
      return {
        type: 'photo', id: String(character.id),
        photo_url: character.photo, thumb_url: character.photo,
        title: character.name, description: `${character.series} · ${rarityLabel(character.rarity)}`,
        caption: text, parse_mode: 'HTML',
      };
    }
    if (character.photo) {
      return {
        type: 'photo', id: String(character.id),
        photo_file_id: character.photo,
        title: character.name, description: `${character.series} · ${rarityLabel(character.rarity)}`,
        caption: text, parse_mode: 'HTML',
      };
    }
    return {
      type: 'article', id: String(character.id),
      title: `${character.art} ${character.name}`,
      description: `${character.series} · ${rarityLabel(character.rarity)}`,
      input_message_content: { message_text: text, parse_mode: 'HTML' },
    };
  });
  await api.answerInlineQuery({
    inline_query_id: inlineQuery.id, results: out, cache_time: 60,
  }).catch(() => undefined);
  void esc;
}
