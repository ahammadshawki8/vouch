import type { Source, SourceKind } from "../core/types";

const MAX_IMAGE_EDGE = 1600;

/** Voice note extensions, for files the browser gives no type (WhatsApp .opus on many systems). */
const AUDIO_BY_EXTENSION: Record<string, string> = {
  opus: "audio/ogg",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  flac: "audio/flac",
};

/** The audio type of a file, from the browser or else from its extension. Empty when it is not audio. */
export function audioType(name: string, browserType: string): string {
  if (browserType.startsWith("audio/")) return browserType;
  if (browserType) return "";
  return AUDIO_BY_EXTENSION[name.split(".").pop()?.toLowerCase() ?? ""] ?? "";
}

/** Extensions the file picker should offer besides audio/*, so .opus shows even when the system does not know it. */
export const AUDIO_PICKER = Object.keys(AUDIO_BY_EXTENSION)
  .map((e) => `.${e}`)
  .join(",");

/** Read a dropped file into a Source. Images are downscaled and re-encoded as JPEG. */
export async function fileToSource(file: File, id: string): Promise<Source> {
  const audio = audioType(file.name, file.type);
  if (audio) {
    return { id, kind: "audio", name: file.name, mimeType: audio, data: await toBase64(file) };
  }
  if (file.type.startsWith("image/")) {
    const data = await downscale(file);
    return { id, kind: guessKind(file.name), name: file.name, mimeType: "image/jpeg", data };
  }
  if (file.type.startsWith("text/") || file.name.endsWith(".txt")) {
    return { id, kind: "text", name: file.name, mimeType: "text/plain", data: await file.text() };
  }
  throw new Error(`${file.name}: only images, voice notes and text files can be added.`);
}

/** Chat screenshots are usually tall phone captures; product photos are not. */
function guessKind(name: string): SourceKind {
  return /screen|chat|whatsapp|messenger|img_\d+_\d+/i.test(name) ? "screenshot" : "product";
}

export function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

async function downscale(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}

export function dataUrl(s: Pick<Source, "mimeType" | "data">): string {
  return `data:${s.mimeType};base64,${s.data}`;
}

export function textSource(id: string, text: string): Source {
  return { id, kind: "text", name: "Pasted chat", mimeType: "text/plain", data: text };
}
