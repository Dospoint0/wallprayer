/** Maximum share code length in characters and maximum decoded JSON size in bytes. */
export const SHARE_LIMIT = 16 * 1024;

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string) {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - text.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function compression() {
  return typeof CompressionStream === "function" && typeof DecompressionStream === "function";
}

/** Read a stream into one buffer, cancelling once it exceeds the limit. */
async function readLimited(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function transform(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number) {
  return readLimited(new Blob([bytes as BlobPart]).stream().pipeThrough(stream), limit);
}

/** Encode a JSON-compatible object as "1.<base64url deflate-raw>" when compression is available and
 * shorter, else "0.<base64url JSON>". Rejects with RangeError when the code would exceed SHARE_LIMIT. */
export async function encodeShare(value: object): Promise<string> {
  const json = JSON.stringify(value);
  if (typeof json !== "string") throw new TypeError("encodeShare expects a JSON-compatible object");
  const bytes = encoder.encode(json);
  if (bytes.length > SHARE_LIMIT) throw new RangeError("Share data exceeds " + SHARE_LIMIT + " bytes");
  let code = "0." + toBase64Url(bytes);
  if (compression()) {
    const packed = await transform(bytes, new CompressionStream("deflate-raw"), SHARE_LIMIT * 2);
    const candidate = packed && "1." + toBase64Url(packed);
    if (candidate && candidate.length < code.length) code = candidate;
  }
  if (code.length > SHARE_LIMIT) throw new RangeError("Share code exceeds " + SHARE_LIMIT + " characters");
  return code;
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** Decode a share code (optionally with a leading "#s=" or "s="). Resolves to a plain object, or
 * null for anything oversized, malformed, non-object or undecodable. Never throws or rejects. */
export async function decodeShare(input: unknown): Promise<Record<string, unknown> | null> {
  try {
    if (typeof input !== "string" || input.length > SHARE_LIMIT + 3) return null;
    const code = input.trim().replace(/^#/, "").replace(/^s=/, "");
    if (code.length > SHARE_LIMIT) return null;
    const match = /^([01])\.([A-Za-z0-9_-]+)$/.exec(code);
    if (!match) return null;
    const bytes = fromBase64Url(match[2]);
    if (!bytes) return null;
    let json: Uint8Array | null = bytes;
    if (match[1] === "1") {
      if (!compression()) return null;
      json = await transform(bytes, new DecompressionStream("deflate-raw"), SHARE_LIMIT);
    }
    if (!json || json.length > SHARE_LIMIT) return null;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(json);
    const value: unknown = JSON.parse(text, (key, item) => UNSAFE_KEYS.has(key) ? undefined : item);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}
