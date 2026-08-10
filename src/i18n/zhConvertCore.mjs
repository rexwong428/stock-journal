// Traditional → Simplified Chinese conversion (pure ESM).
//
// This is the SINGLE source of truth for T→S conversion, importable from both
// the browser (via src/i18n/zhConvert.ts) and the Node build script
// (scripts/generate-seo.mjs → src/seo/pages.config.mjs → here) so the
// prerendered per-language SEO HTML Simplifies IDENTICALLY to what the running
// app renders. Ships only the small char map — no OpenCC in the client bundle.
//
// zh-Hant is the single source of truth; zh-Hans is derived at lookup time so we
// never maintain a third translation set. The char map (generated once from
// OpenCC, see scripts/gen-t2s-map.mjs) covers ~95% of finance Chinese; the
// phrase overrides below fix the handful of Taiwan→Mainland vocabulary terms the
// char map can't (extend after UAT review).

import { T2S_CHAR_MAP } from "./t2sCharMap.generated.mjs";

export const PHRASE_OVERRIDES = {
  "帳戶": "账户",
  "帳號": "账号",
  "設定": "设置",
  "預設": "默认",
  "登入": "登录",
  "程式": "程序",
  "軟體": "软件",
  "硬體": "硬件",
  "介面": "界面",
  "滑鼠": "鼠标",
};

const PHRASE_ENTRIES = Object.entries(PHRASE_OVERRIDES).sort((a, b) => b[0].length - a[0].length);

const memo = new Map();

/** Convert Traditional Chinese text to Simplified. Phrase overrides first, then
 *  single-char map. Memoized — each unique string converts once. */
export function toSimplified(text) {
  if (!text) return text;
  const cached = memo.get(text);
  if (cached !== undefined) return cached;
  let out = text;
  for (const [trad, simp] of PHRASE_ENTRIES) {
    if (out.includes(trad)) out = out.split(trad).join(simp);
  }
  out = Array.from(out, (c) => T2S_CHAR_MAP[c] ?? c).join("");
  memo.set(text, out);
  return out;
}
