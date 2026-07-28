/**
 * Reads the real family / subfamily name out of a TrueType or OpenType font's
 * `name` table, so fonts are registered under the name they actually declare
 * (e.g. comic.ttf -> "Comic Sans MS") rather than a guess based on the filename.
 *
 * Only sfnt containers (.ttf/.otf) are parsed; compressed WOFF/WOFF2 containers
 * return null and the caller falls back to the filename.
 */
import { readFileSync } from 'fs';

const FAMILY = 1;
const SUBFAMILY = 2;
const TYPO_FAMILY = 16;
const TYPO_SUBFAMILY = 17;

function decodeName(buf, platformID) {
  // Windows (3) and Unicode (0) platforms store UTF-16BE; Node only decodes LE.
  if (platformID === 3 || platformID === 0) {
    if (buf.length % 2 !== 0) return buf.toString('latin1');
    return Buffer.from(buf).swap16().toString('utf16le');
  }
  return buf.toString('latin1');
}

export function readFontNames(filePath) {
  let buf;
  try {
    buf = readFileSync(filePath);
  } catch {
    return null;
  }
  if (buf.length < 12) return null;

  const sfnt = buf.readUInt32BE(0);
  // 0x00010000 = TrueType, 'OTTO' = CFF/OpenType, 'true' = legacy Apple
  if (sfnt !== 0x00010000 && sfnt !== 0x4f54544f && sfnt !== 0x74727565) return null;

  const numTables = buf.readUInt16BE(4);
  let nameOff = -1;
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    if (rec + 16 > buf.length) break;
    if (buf.toString('latin1', rec, rec + 4) === 'name') {
      nameOff = buf.readUInt32BE(rec + 8);
      break;
    }
  }
  if (nameOff < 0 || nameOff + 6 > buf.length) return null;

  const count = buf.readUInt16BE(nameOff + 2);
  const stringOffset = buf.readUInt16BE(nameOff + 4);
  const found = {};
  const score = {};

  // A font carries its names in several languages. We must pick the ENGLISH record:
  // on a localised Windows the first Windows-platform record may be e.g. French
  // ("Gras" instead of "Bold"), which would defeat weight/style detection.
  const rank = (platformID, languageID) => {
    if (platformID === 3) return languageID === 0x0409 ? 4 : 2; // Windows: en-US best
    if (platformID === 1) return languageID === 0 ? 3 : 1; // Macintosh: English best
    return 1;
  };

  for (let i = 0; i < count; i++) {
    const r = nameOff + 6 + i * 12;
    if (r + 12 > buf.length) break;
    const platformID = buf.readUInt16BE(r);
    const languageID = buf.readUInt16BE(r + 4);
    const nameID = buf.readUInt16BE(r + 6);
    if (![FAMILY, SUBFAMILY, TYPO_FAMILY, TYPO_SUBFAMILY].includes(nameID)) continue;

    const length = buf.readUInt16BE(r + 8);
    const start = nameOff + stringOffset + buf.readUInt16BE(r + 10);
    if (start + length > buf.length) continue;

    const value = decodeName(buf.subarray(start, start + length), platformID)
      .replace(/\0/g, '')
      .trim();
    if (!value) continue;

    const s = rank(platformID, languageID);
    if (found[nameID] === undefined || s > score[nameID]) {
      found[nameID] = value;
      score[nameID] = s;
    }
  }

  // Prefer the *legacy* family/subfamily (IDs 1/2) over the typographic pair (16/17).
  // CSS matches on family name, and the legacy names are already CSS-shaped:
  // ariblk.ttf -> family "Arial Black", whereas the typographic names would collapse
  // it to family "Arial" + subfamily "Black" and break `font-family: Arial Black`.
  const family = found[FAMILY] || found[TYPO_FAMILY];
  if (!family) return null;
  return { family, subfamily: found[SUBFAMILY] || found[TYPO_SUBFAMILY] || 'Regular' };
}

/** Maps an sfnt subfamily string ("Bold Italic") to CSS weight/style descriptors. */
export function cssStyleFromSubfamily(subfamily) {
  const s = String(subfamily || '').toLowerCase();
  let weight = '400';
  if (/black|heavy/.test(s)) weight = '900';
  else if (/extra ?bold|ultra ?bold/.test(s)) weight = '800';
  else if (/semi ?bold|demi ?bold/.test(s)) weight = '600';
  else if (/bold/.test(s)) weight = '700';
  else if (/extra ?light|ultra ?light/.test(s)) weight = '200';
  else if (/light/.test(s)) weight = '300';
  else if (/thin/.test(s)) weight = '100';
  return { weight, style: /italic|oblique/.test(s) ? 'italic' : 'normal' };
}
