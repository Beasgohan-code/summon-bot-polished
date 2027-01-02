// Tiny i18n for the main navigation labels. English is the reference pack;
// hi/ml/es cover the home surfaces. Missing keys fall back to English, so
// adding a language is just adding strings here — no handler changes.
const en = {
    home: "Home", play: "Play", collection: "Collection", wallet: "Wallet",
    shop: "Shop", market: "Market", auctions: "Auctions", top: "Top",
    premium: "Premium", help: "Help", daily: "Daily", quests: "Quests",
    back: "Back", spawn: "Spawn now", profile: "Profile",
};
const packs = {
    en,
    hi: {
        home: "होम", play: "खेलें", collection: "संग्रह", wallet: "बैलेंस",
        shop: "दुकान", market: "बाज़ार", auctions: "नीलामी", top: "टॉप",
        premium: "प्रीमियम", help: "मदद", daily: "रोज़ाना", quests: "क्वेस्ट",
        back: "पीछे", profile: "प्रोफ़ाइल",
    },
    ml: {
        home: "ഹോം", play: "കളി", collection: "ശേഖരം", wallet: "ബാലൻസ്",
        shop: "കട", market: "മാർക്കറ്റ്", auctions: "ലേലം", top: "ടോപ്പ്",
        premium: "പ്രീമിയം", help: "സഹായം", daily: "ദൈനംദിനം", quests: "ക്വസ്റ്റ്",
        back: "പിന്നിലേക്ക്", profile: "പ്രൊഫൈൽ",
    },
    es: {
        home: "Inicio", play: "Jugar", collection: "Colección", wallet: "Saldo",
        shop: "Tienda", market: "Mercado", auctions: "Subastas", top: "Top",
        premium: "Premium", help: "Ayuda", daily: "Diario", quests: "Misiones",
        back: "Atrás", profile: "Perfil",
    },
};
/** Languages a user can pick with the /start Language button. */
export const LANGUAGES = [
    { code: 'en', name: 'English' },
    { code: 'hi', name: 'हिन्दी' },
    { code: 'ml', name: 'മലയാളം' },
    { code: 'es', name: 'Español' },
];
export function languageName(code) {
    const lang = langOf(code);
    return LANGUAGES.find((l) => l.code === lang)?.name ?? 'English';
}
export function langOf(languageCode) {
    const lang = (languageCode ?? "en").slice(0, 2).toLowerCase();
    return packs[lang] ? lang : "en";
}
export function t(languageCode, key) {
    const lang = langOf(languageCode);
    return packs[lang]?.[key] ?? en[key];
}
