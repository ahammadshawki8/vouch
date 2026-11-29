import { describe, expect, it } from "vitest";
import { AUDIO_PICKER, audioType } from "./files";

describe("voice note types", () => {
  it("keeps the browser's audio type", () => {
    expect(audioType("maya.opus", "audio/ogg")).toBe("audio/ogg");
    expect(audioType("memo.m4a", "audio/x-m4a")).toBe("audio/x-m4a");
  });

  it("works out the type from the extension when the browser gives none", () => {
    expect(audioType("PTT-20261128-WA0001.opus", "")).toBe("audio/ogg");
    expect(audioType("Voice 012.M4A", "")).toBe("audio/mp4");
    expect(audioType("note.mp3", "")).toBe("audio/mpeg");
  });

  it("is not fooled by images, text or unknown files", () => {
    expect(audioType("chat.png", "image/png")).toBe("");
    expect(audioType("chat.txt", "text/plain")).toBe("");
    expect(audioType("archive.zip", "")).toBe("");
  });

  it("offers the voice note extensions in the file picker", () => {
    expect(AUDIO_PICKER).toContain(".opus");
    expect(AUDIO_PICKER).toContain(".m4a");
  });
});
