// Traditional → Simplified Chinese helpers for the client.
//
// The conversion engine lives in ./zhConvertCore.mjs (pure ESM). WARNING: the
// engine must NEVER be renamed to zhConvert.mjs — Vite resolves .mjs over .ts
// for the extensionless "@/i18n/zhConvert" import, so that name would shadow
// this file and break every langPick/dbPick importer (a documented
// EliteRewards incident). This file just re-exports toSimplified and adds the
// React-side language-pick helpers.

import { toSimplified } from "./zhConvertCore.mjs";

export { toSimplified };

/**
 * Like langPick but for DB content where the Traditional field may be null/empty.
 * Admin enters Traditional once; zh-Hans members see it auto-converted to Simplified.
 *   en → english (or Traditional if no English) · zh-Hant → traditional (or english)
 *   · zh-Hans → toSimplified(traditional) (or english)
 */
export function dbPick(language: string, zhHant: string | null | undefined, english: string | null | undefined): string {
  const trad = zhHant || "";
  if (language === "en") return english || trad;
  if (!trad) return english || "";
  return language === "zh-Hans" ? toSimplified(trad) : trad;
}

/**
 * Inline-language-pick helper. Replaces the scattered
 *   `language === "zh-Hant" ? <traditional> : <english>`
 * ternaries so they also serve Simplified:
 *   en → english · zh-Hant → traditional · zh-Hans → toSimplified(traditional)
 */
export function langPick(language: string, traditional: string, english: string): string {
  if (language === "en") return english;
  if (language === "zh-Hans") return toSimplified(traditional);
  return traditional;
}
