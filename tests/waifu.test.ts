// @ts-nocheck — pure logic from the ported Fiona / Waifu plugins.
import { describe, expect, it } from "vitest";
import { STYLE_LABELS, applyStyle, fontStyleNames } from "../tgcloud/lib/fonts.js";
import {
  WORDSEEK_MAX_GUESSES, isWordseekGuess, normalizeGuess, wordseekAnswer, wordseekFeedback,
  wordseekLevel, wordseekPoints, WORDSEEK_VALID_GUESSES,
} from "../tgcloud/lib/wordseek.js";
import {
  DIRECT_ACTIONS, IMAGE_CATEGORIES, REQUESTED_ACTIONS, compatibilityScore, coupleCard,
  personalCouple, pickCouple,
} from "../tgcloud/lib/fun.js";
import { stickerInfo } from "../tgcloud/lib/stickers.js";

// Byte-for-byte expectations taken from Fiona's `unit/font_styles.py`
// (`apply_style("abc XYZ 123", style)`), so the port cannot drift.
const FONT_SAMPLES = {
  bold: "\u{1d41a}\u{1d41b}\u{1d41c} \u{1d417}\u{1d418}\u{1d419} \u{1d7cf}\u{1d7d0}\u{1d7d1}",
  italic: "\u{1d44e}\u{1d44f}\u{1d450} \u{1d44b}\u{1d44c}\u{1d44d} 123",
  bold_italic: "\u{1d482}\u{1d483}\u{1d484} \u{1d47f}\u{1d480}\u{1d481} 123",
  script: "\u{1d4b6}\u{1d4b7}\u{1d4b8} \u{1d4b3}\u{1d4b4}\u{1d4b5} 123",
  bold_script: "\u{1d4ea}\u{1d4eb}\u{1d4ec} \u{1d4e7}\u{1d4e8}\u{1d4e9} 123",
  fraktur: "\u{1d51e}\u{1d51f}\u{1d520} \u{1d51b}\u{1d51c}\u{2128} 123",
  double: "\u{1d552}\u{1d553}\u{1d554} \u{1d54f}\u{1d550}\u{2124} \u{1d7d9}\u{1d7da}\u{1d7db}",
  sans: "\u{1d5ba}\u{1d5bb}\u{1d5bc} \u{1d5b7}\u{1d5b8}\u{1d5b9} \u{1d7e3}\u{1d7e4}\u{1d7e5}",
  sans_bold: "\u{1d5ee}\u{1d5ef}\u{1d5f0} \u{1d5eb}\u{1d5ec}\u{1d5ed} \u{1d7ed}\u{1d7ee}\u{1d7ef}",
  monospace: "\u{1d68a}\u{1d68b}\u{1d68c} \u{1d687}\u{1d688}\u{1d689} \u{1d7f7}\u{1d7f8}\u{1d7f9}",
  fullwidth: "\u{ff41}\u{ff42}\u{ff43}\u{3000}\u{ff38}\u{ff39}\u{ff3a}\u{3000}\u{ff11}\u{ff12}\u{ff13}",
  circled: "\u{24d0}\u{24d1}\u{24d2} \u{24cd}\u{24ce}\u{24cf} \u{2460}\u{2461}\u{2462}",
  small_caps: "\u{1d00}\u{0299}\u{1d04} XYZ 123",
  sans_italic: "\u{1d622}\u{1d623}\u{1d624} \u{1d61f}\u{1d620}\u{1d621} 123",
  sans_bold_italic: "\u{1d656}\u{1d657}\u{1d658} \u{1d653}\u{1d654}\u{1d655} 123",
  bold_fraktur: "\u{1d586}\u{1d587}\u{1d588} \u{1d583}\u{1d584}\u{1d585} 123",
  dark_circled: "\u{1f150}\u{1f151}\u{1f152} \u{1f167}\u{1f168}\u{1f169} 123",
  squared: "\u{1f130}\u{1f131}\u{1f132} \u{1f147}\u{1f148}\u{1f149} 123",
  dark_squared: "\u{1f170}\u{1f171}\u{1f172} \u{1f187}\u{1f188}\u{1f189} 123",
  regional: "\u{1f1e6}\u{1f1e7}\u{1f1e8} \u{1f1fd}\u{1f1fe}\u{1f1ff} 123",
  cloud: "a\u{0361}\u{035c}b\u{0361}\u{035c}c\u{0361}\u{035c} X\u{0361}\u{035c}Y\u{0361}\u{035c}Z\u{0361}\u{035c} 123",
  happy: "a\u{0306}\u{0308}b\u{0306}\u{0308}c\u{0306}\u{0308} X\u{0306}\u{0308}Y\u{0306}\u{0308}Z\u{0306}\u{0308} 123",
  sad: "a\u{0311}\u{0308}b\u{0311}\u{0308}c\u{0311}\u{0308} X\u{0311}\u{0308}Y\u{0311}\u{0308}Z\u{0311}\u{0308} 123",
  stinky: "a\u{033e}b\u{033e}c\u{033e} X\u{033e}Y\u{033e}Z\u{033e} 123",
  bubbles: "a\u{0366}\u{0325}b\u{0366}\u{0325}c\u{0366}\u{0325} X\u{0366}\u{0325}Y\u{0366}\u{0325}Z\u{0366}\u{0325} 123",
  underline: "a\u{035f}b\u{035f}c\u{035f} X\u{035f}Y\u{035f}Z\u{035f} 123",
  rays: "a\u{0489}b\u{0489}c\u{0489} X\u{0489}Y\u{0489}Z\u{0489} 123",
  birds: "a\u{0488}b\u{0488}c\u{0488} X\u{0488}Y\u{0488}Z\u{0488} 123",
  slash: "a\u{0338}b\u{0338}c\u{0338} X\u{0338}Y\u{0338}Z\u{0338} 123",
  stop: "a\u{20e0}b\u{20e0}c\u{20e0} X\u{20e0}Y\u{20e0}Z\u{20e0} 123",
  skyline: "a\u{0346}\u{033a}b\u{0346}\u{033a}c\u{0346}\u{033a} X\u{0346}\u{033a}Y\u{0346}\u{033a}Z\u{0346}\u{033a} 123",
  arrows: "a\u{034e}b\u{034e}c\u{034e} X\u{034e}Y\u{034e}Z\u{034e} 123",
  strike: "a\u{0336}b\u{0336}c\u{0336} X\u{0336}Y\u{0336}Z\u{0336} 123",
  frozen: "a\u{0f19}b\u{0f19}c\u{0f19} X\u{0f19}Y\u{0f19}Z\u{0f19} 123",
};
describe("font styler (Fiona /font)", () => {
  it("reproduces Fiona's glyph output for every style", () => {
    for (const [style, expected] of Object.entries(FONT_SAMPLES)) {
      expect(applyStyle("abc XYZ 123", style)).toBe(expected);
    }
  });

  it("leaves emoji and other scripts untouched", () => {
    for (const name of fontStyleNames()) {
      expect(applyStyle("a✨🔥", name)).toContain("✨🔥");
    }
  });

  it("resolves aliases and rejects unknown styles", () => {
    expect(applyStyle("hello", "typewriter")).toBe(applyStyle("hello", "monospace"));
    expect(applyStyle("hello", "bold")).toBe(applyStyle("hello", "serif"));
    expect(() => applyStyle("hello", "nope")).toThrow();
  });

  it("keeps Fiona's 34 labels", () => {
    expect(fontStyleNames()).toHaveLength(34);
    expect(STYLE_LABELS.frozen).toBe("Frozen");
    expect(STYLE_LABELS.sans_bold).toBe("Sans bold");
  });
});

describe("WordSeek mechanics", () => {
  it("normalises guesses and rejects non-dictionary words", () => {
    expect(normalizeGuess("  Hello!! ")).toBe("hello");
    expect(isWordseekGuess("apple", 5)).toBe(true);
    expect(isWordseekGuess("zzzz", 5)).toBe(false);
    expect(isWordseekGuess("apple", 4)).toBe(false);
    expect(isWordseekGuess("apple!", 5)).toBe(false);
  });

  it("gives duplicate-safe letter feedback", () => {
    expect(wordseekFeedback("allay", "apple")).toEqual(["correct", "present", "absent", "absent", "absent"]);
    expect(wordseekFeedback("apple", "apple")).toEqual(["correct", "correct", "correct", "correct", "correct"]);
    expect(() => wordseekFeedback("abc", "abcd")).toThrow();
  });

  it("scores fast solves higher and charges for hints", () => {
    expect(wordseekPoints(1, 0)).toBe(29);
    expect(wordseekPoints(1, 1)).toBe(24);
    expect(wordseekPoints(99, 9)).toBe(1);
  });

  it("advances difficulty after 3 and 7 solves", () => {
    expect(wordseekLevel(0)).toBe(1);
    expect(wordseekLevel(2)).toBe(1);
    expect(wordseekLevel(3)).toBe(2);
    expect(wordseekLevel(6)).toBe(2);
    expect(wordseekLevel(7)).toBe(3);
  });

  it("picks answers of the requested length, avoiding recent words", () => {
    const answer = wordseekAnswer(5, 1, ["apple", "beach"]);
    expect(answer).toHaveLength(5);
    expect(["apple", "beach"]).not.toContain(answer);
    expect(() => wordseekAnswer(7, 1, [])).toThrow();
  });

  it("falls back to the full bank when every candidate is recent", () => {
    const bank = [...WORDSEEK_VALID_GUESSES[5]].filter((w) => w.length === 5);
    const answer = wordseekAnswer(5, 1, bank);
    expect(bank).toContain(answer);
  });

  it("keeps Fiona's 30-guess cap", () => {
    expect(WORDSEEK_MAX_GUESSES).toBe(30);
  });
});

describe("fun plugin", () => {
  it("covers Fiona's reaction and image command sets", () => {
    expect(Object.keys(REQUESTED_ACTIONS).sort()).toEqual(["cuddle", "hug", "kiss"]);
    expect(Object.keys(DIRECT_ACTIONS).sort()).toEqual(
      ["bonk", "highfive", "kickk", "pat", "poke", "slap", "wave"].sort(),
    );
    expect(Object.keys(IMAGE_CATEGORIES)).toHaveLength(20);
    expect(IMAGE_CATEGORIES.waifus).toBe("waifu");
    expect(IMAGE_CATEGORIES.cringe).toBe("cringe");
  });

  it("derives a stable 50–100 compatibility score per pair and day", () => {
    const a = compatibilityScore(-100, 1, 2, "2026-12-25");
    const b = compatibilityScore(-100, 2, 1, "2026-12-25");
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(50);
    expect(a).toBeLessThanOrEqual(100);
    expect(compatibilityScore(-100, 1, 2, "2026-12-26")).not.toBe(a);
  });

  it("picks a deterministic couple from active members", () => {
    const members = [[1, "A"], [2, "B"], [3, "C"], [4, "D"]];
    const first = pickCouple(-100, members, "2026-12-25");
    const second = pickCouple(-100, members, "2026-12-25");
    expect(first).toEqual(second);
    expect(pickCouple(-100, [[1, "A"]], "2026-12-25")).toBeNull();
  });

  it("picks a personal partner that is never the caller", () => {
    const pair = personalCouple(-100, 1, "A", [[2, "B"], [3, "C"]], "2026-12-25");
    expect(pair[0]).toBe(1);
    expect(pair[1]).not.toBe(1);
    expect(personalCouple(-100, 1, "A", [], "2026-12-25")).toBeNull();
  });

  it("renders the couple card the way Fiona does", () => {
    const card = coupleCard([1, 2, "Ada", "Lin", 80], { daily: true });
    expect(card).toContain("#### 💞 Couple of the day");
    expect(card).toContain("Playful match meter");
    // Fiona's bar: eight filled cells and two faint ones, no count appended.
    expect(card).toContain("✨●●●●●●●●◦◦✨");
    expect(card).not.toContain("○");
  });
});

describe("sticker tools", () => {
  it("classifies sticker kinds and keeps the Bot API field names", () => {
    expect(stickerInfo({ file_id: "f", file_unique_id: "u", is_video: true }).kind).toBe("video");
    expect(stickerInfo({ file_id: "f", file_unique_id: "u", is_animated: true }).kind).toBe("animated");
    expect(stickerInfo({ file_id: "f", file_unique_id: "u" }).kind).toBe("static");
    expect(stickerInfo(null)).toBeNull();
  });
});
