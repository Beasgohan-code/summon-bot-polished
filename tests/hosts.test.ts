import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hostsForKind, mediaKindFromUrl, storedMediaKind, parseImgbbKeys, requireCharacterMediaUrl,
  uploadToCatbox, uploadToEndtrz, uploadToImgbb,
} from "../tgcloud/lib/hosts.js";

afterEach(() => vi.unstubAllGlobals());

const reply = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

describe("direct host links", () => {
  it("accepts https links from Catbox, ImgBB and Endtrz", () => {
    expect(requireCharacterMediaUrl("https://files.catbox.moe/abc.jpg").kind).toBe("photo");
    expect(requireCharacterMediaUrl("https://i.ibb.co/x/y.png").url).toBe("https://i.ibb.co/x/y.png");
    expect(requireCharacterMediaUrl("https://endtrz.vercel.app/f/clip.mp4").kind).toBe("video");
  });

  it("rejects other hosts, plain http, bare hosts and embedded credentials", () => {
    expect(() => requireCharacterMediaUrl("https://example.com/a.jpg")).toThrow(/direct HTTPS link/);
    expect(() => requireCharacterMediaUrl("http://files.catbox.moe/a.jpg")).toThrow();
    expect(() => requireCharacterMediaUrl("https://files.catbox.moe/")).toThrow();
    expect(() => requireCharacterMediaUrl("https://u:p@files.catbox.moe/a.jpg")).toThrow();
    expect(() => requireCharacterMediaUrl("not a url")).toThrow();
  });

  it("reads the media kind from the extension", () => {
    expect(mediaKindFromUrl("https://files.catbox.moe/a.gif")).toBe("animation");
    expect(mediaKindFromUrl("https://files.catbox.moe/a.webm")).toBe("video");
    expect(mediaKindFromUrl("https://i.ibb.co/a.png")).toBe("photo");
  });
});

describe("stored photo kind", () => {
  it("treats Telegram file ids as photos and hosted links by extension", () => {
    expect(storedMediaKind("AgACAgIAAxkBAAI")).toBe("photo");
    expect(storedMediaKind("https://files.catbox.moe/a.gif")).toBe("animation");
    expect(storedMediaKind("https://endtrz.vercel.app/f/a.mp4")).toBe("video");
    expect(storedMediaKind(null)).toBe("photo");
  });
});

describe("host availability", () => {
  it("offers ImgBB for photos only and Endtrz only when keyed", () => {
    expect(hostsForKind("photo", { imgbbKeys: ["k"], endtrzKey: "" })).toEqual(["telegram", "imgbb", "catbox"]);
    expect(hostsForKind("video", { imgbbKeys: ["k"], endtrzKey: "e" })).toEqual(["catbox", "endtrz"]);
    expect(hostsForKind("animation", { imgbbKeys: ["k"], endtrzKey: "" })).toEqual(["catbox"]);
  });

  it("splits the ImgBB key setting on commas", () => {
    expect(parseImgbbKeys(" a, b ,,c ")).toEqual(["a", "b", "c"]);
    expect(parseImgbbKeys("")).toEqual([]);
  });
});

describe("uploaders", () => {
  it("ImgBB tries each key until one succeeds", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply({ success: false, error: { message: "quota" } }, 400))
      .mockResolvedValueOnce(reply({ success: true, data: { url: "https://i.ibb.co/ok.jpg" } }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await uploadToImgbb(new Uint8Array([1]), ["first", "second"]);
    expect(out.url).toBe("https://i.ibb.co/ok.jpg");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ImgBB reports every failed key", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ success: false, error: { message: "bad" } }, 400)));
    await expect(uploadToImgbb(new Uint8Array([1]), ["a"])).rejects.toThrow(/key #1: bad/);
    await expect(uploadToImgbb(new Uint8Array([1]), [])).rejects.toThrow(/not set/);
  });

  it("Catbox returns its validated file URL", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply("https://files.catbox.moe/new.gif\n")));
    const out = await uploadToCatbox(new Uint8Array([1]), "animation");
    expect(out).toEqual({ url: "https://files.catbox.moe/new.gif", kind: "animation" });
  });

  it("Catbox rejects an unexpected reply", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply("<html>oops</html>")));
    await expect(uploadToCatbox(new Uint8Array([1]), "photo")).rejects.toThrow(/invalid file URL/);
  });

  it("Endtrz checks its key and the returned URL", async () => {
    await expect(uploadToEndtrz(new Uint8Array([1]), "video", "bad key!")).rejects.toThrow(/not set/);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ url: "https://endtrz.vercel.app/f/v.mp4" })));
    expect((await uploadToEndtrz(new Uint8Array([1]), "video", "KEY_1")).url).toBe("https://endtrz.vercel.app/f/v.mp4");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ url: "https://evil.example/x.mp4" })));
    await expect(uploadToEndtrz(new Uint8Array([1]), "video", "KEY_1")).rejects.toThrow(/unexpected URL/);
  });
});
