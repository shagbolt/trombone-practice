// @ts-check
/**
 * Read compressed MusicXML (.mxl).
 *
 * An .mxl file is a zip archive: META-INF/container.xml names the score file
 * inside it. This is a minimal zip reader for exactly that job: it finds the
 * entries through the zip's central directory and inflates them with the
 * browser's built-in DecompressionStream (Safari 16.4+, Chrome, Firefox,
 * Node 22), so no extra library is needed.
 */

const SIG_END = 0x06054b50; // end of central directory
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

/** True if the bytes start like a zip file ("PK\x03\x04"). @param {Uint8Array} bytes */
export function isZip(bytes) {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
}

/**
 * @param {Uint8Array} bytes the .mxl file
 * @returns {Promise<string>} the MusicXML text of the main score
 */
export async function readMxl(bytes) {
  const entries = listEntries(bytes);
  let scorePath = null;
  const container = entries.get('META-INF/container.xml');
  if (container) {
    const xml = decodeText(await extract(bytes, container));
    scorePath = /<rootfile\b[^>]*\bfull-path\s*=\s*["']([^"']+)["']/.exec(xml)?.[1] ?? null;
  }
  // Fallback: the first .musicxml/.xml file outside META-INF.
  scorePath ??= [...entries.keys()].find((n) => /\.(musicxml|xml)$/i.test(n) && !n.startsWith('META-INF/')) ?? null;
  const entry = scorePath ? entries.get(scorePath) : null;
  if (!entry) throw new Error('This .mxl file has no score inside it.');
  return decodeText(await extract(bytes, entry));
}

/**
 * @typedef {{ method: number, compressedSize: number, localOffset: number }} Entry
 * @param {Uint8Array} bytes
 * @returns {Map<string, Entry>}
 */
function listEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end-of-central-directory record is in the last 64 KiB + 22 bytes.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === SIG_END) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('That .mxl file is damaged (not a complete zip archive).');

  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const names = new TextDecoder();
  /** @type {Map<string, Entry>} */
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== SIG_CENTRAL) throw new Error('That .mxl file is damaged.');
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = names.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    entries.set(name, { method, compressedSize, localOffset });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/**
 * @param {Uint8Array} bytes
 * @param {Entry} entry
 */
async function extract(bytes, { method, compressedSize, localOffset }) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(localOffset, true) !== SIG_LOCAL) throw new Error('That .mxl file is damaged.');
  const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
  const data = bytes.subarray(start, start + compressedSize);
  if (method === 0) return data; // stored
  if (method !== 8) throw new Error('That .mxl file uses an unsupported compression method.');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Bytes → text, honouring a UTF-16 byte-order mark (some apps write UTF-16).
 * @param {Uint8Array} bytes
 */
export function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}
