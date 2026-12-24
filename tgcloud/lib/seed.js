// Starter catalogue. Original characters with placeholder art (an emoji per
// character) — the Mini App and spawn cards render those until an admin adds
// real artwork with /addchar (reply to a photo). Seeding is idempotent.
import { RARITIES, normalizeName } from "./game.js";
export const CATALOGUE = [
    // Road Lanterns — commons
    { name: "Pebble Scout", series: "Road Lanterns", rarity: "common", art: "🪨", aliases: ["pebble"] },
    { name: "Lantern Moth", series: "Road Lanterns", rarity: "common", art: "🦋" },
    { name: "Milepost Imp", series: "Road Lanterns", rarity: "common", art: "👺" },
    { name: "Dust Cartographer", series: "Road Lanterns", rarity: "common", art: "🧭" },
    // River Mile
    { name: "Brook Finch", series: "River Mile", rarity: "common", art: "🐦" },
    { name: "Copper Imp", series: "River Mile", rarity: "common", art: "👹" },
    { name: "Tide Warden", series: "River Mile", rarity: "rare", art: "🌊" },
    { name: "Pond Oracle", series: "River Mile", rarity: "rare", art: "🔮" },
    // Glass Market
    { name: "Velvet Fox", series: "Glass Market", rarity: "rare", art: "🦊" },
    { name: "Mirror Merchant", series: "Glass Market", rarity: "rare", art: "🪞" },
    { name: "Coin Magpie", series: "Glass Market", rarity: "common", art: "🐧" },
    // Cinder Court
    { name: "Amber Knight", series: "Cinder Court", rarity: "rare", art: "⚔️" },
    { name: "Glass Owl", series: "Cinder Court", rarity: "rare", art: "🦉" },
    { name: "Crown of Embers", series: "Cinder Court", rarity: "legendary", art: "👑", aliases: ["crown"] },
    { name: "Ashen Herald", series: "Cinder Court", rarity: "special", art: "📯" },
    // Night Stacks
    { name: "Moon Librarian", series: "Night Stacks", rarity: "special", art: "🌙", aliases: ["librarian"] },
    { name: "Storm Piper", series: "Night Stacks", rarity: "special", art: "🎵" },
    { name: "Silk Oracle", series: "Night Stacks", rarity: "special", art: "🧵", aliases: ["oracle"] },
    { name: "Index Keeper", series: "Night Stacks", rarity: "common", art: "📚" },
    // Black Harbor
    { name: "Night Admiral", series: "Black Harbor", rarity: "legendary", art: "⚓" },
    { name: "Void Gardener", series: "Black Harbor", rarity: "mythic", art: "🌑" },
    { name: "Harbor Bell", series: "Black Harbor", rarity: "rare", art: "🔔" },
    // Daybreak
    { name: "Solar Hart", series: "Daybreak", rarity: "legendary", art: "🦌" },
    { name: "Eclipse Saint", series: "Daybreak", rarity: "mythic", art: "🌒", aliases: ["saint"] },
    { name: "Dawn Chorister", series: "Daybreak", rarity: "special", art: "🎶" },
    // Starforge (legendary/mythic chase set)
    { name: "Anvil Comet", series: "Starforge", rarity: "legendary", art: "☄️" },
    { name: "Forge Widow", series: "Starforge", rarity: "mythic", art: "🕷️" },
    { name: "Spark Smith", series: "Starforge", rarity: "rare", art: "🔥" },
    { name: "Meteor Squire", series: "Starforge", rarity: "common", art: "🌠" },
    // Paper Sea
    { name: "Ink Kraken", series: "Paper Sea", rarity: "special", art: "🦑" },
    { name: "Origami Duelist", series: "Paper Sea", rarity: "rare", art: "⚔️" },
    { name: "Margin Scribe", series: "Paper Sea", rarity: "common", art: "✒️" },
    // Festival Week — event rarities (spawn-only, never in shop)
    { name: "Heart Smith", series: "Festival Week", rarity: "valentine", art: "💝" },
    { name: "Tide Dancer", series: "Festival Week", rarity: "summer", art: "🏖️" },
    { name: "Lantern Reaper", series: "Festival Week", rarity: "halloween", art: "🎃", aliases: ["reaper"] },
    { name: "Snow Warden", series: "Festival Week", rarity: "christmas", art: "🎄" },
    // Fiona canonical rarities (rainy/winter/newyear/festival/amv/ecchi/luxury)
    { name: "Puddle Sprite", series: "River Mile", rarity: "rainy", art: "🌧️" },
    { name: "Storm Kite", series: "Daybreak", rarity: "rainy", art: "🪁" },
    { name: "Frost Archivist", series: "Night Stacks", rarity: "winter", art: "❄️" },
    { name: "Glacier Mule", series: "River Mile", rarity: "winter", art: "🧊" },
    { name: "Confetti Oracle", series: "Festival Week", rarity: "newyear", art: "🎇", aliases: ["confetti"] },
    { name: "Midnight Bell", series: "Black Harbor", rarity: "newyear", art: "🔔" },
    { name: "Lantern Dancer", series: "Festival Week", rarity: "festival", art: "🏮" },
    { name: "Paper Kite Knight", series: "Festival Week", rarity: "festival", art: "🪁" },
    { name: "Reel Ronin", series: "Cinder Court", rarity: "amv", art: "🎥" },
    { name: "Frame Witch", series: "Night Stacks", rarity: "amv", art: "🎞️" },
    { name: "Silk Muse", series: "Glass Market", rarity: "ecchi", art: "🔞" },
    { name: "Velvet Ribbon", series: "Glass Market", rarity: "ecchi", art: "🎀" },
    { name: "Gilded Heir", series: "Glass Market", rarity: "luxury", art: "💎" },
    { name: "Obsidian Duchess", series: "Cinder Court", rarity: "luxury", art: "🖤" },
    // High Arc — rarest chase cards
    { name: "Star Cartographer", series: "High Arc", rarity: "celestial", art: "🌌", aliases: ["cartographer"] },
    { name: "Last Witness", series: "High Arc", rarity: "limited", art: "🔮", aliases: ["witness"] },
    { name: "Orbit Pilgrim", series: "High Arc", rarity: "celestial", art: "🛰️" },
];
export async function ensureSeeded(store) {
    if ((await store.metaGet("seeded_v3")) === "1")
        return;
    for (const entry of CATALOGUE) {
        const nameKey = normalizeName(entry.name);
        if (await store.getCharacterByKey(nameKey))
            continue;
        const character = await store.addCharacter({
            name: entry.name,
            nameKey,
            series: entry.series,
            rarity: entry.rarity,
            photo: null,
            catchCount: 0,
            art: entry.art,
        });
        for (const alias of entry.aliases ?? []) {
            await store.metaSet(`alias:${normalizeName(alias)}`, String(character.id));
        }
    }
    const weights = await store.getWeights(0);
    for (const rarity of RARITIES) {
        if (weights[rarity.key] === undefined) {
            await store.setWeight(0, rarity.key, rarity.weight);
        }
    }
    await store.metaSet("seeded_v2", "1");
    await store.metaSet("seeded_v3", "1");
}
