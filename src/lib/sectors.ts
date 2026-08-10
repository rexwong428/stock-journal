// The 11 GICS sectors. The canonical English name is what gets stored in
// trades.sector; display goes through langPick so zh-Hans derives for free.

export interface SectorOption {
  value: string; // canonical, stored in DB
  zh: string; // zh-Hant display (zh-Hans derived via langPick)
}

export const SECTORS: SectorOption[] = [
  { value: "Technology", zh: "科技" },
  { value: "Communication Services", zh: "通訊服務" },
  { value: "Consumer Discretionary", zh: "非必需消費" },
  { value: "Consumer Staples", zh: "必需消費" },
  { value: "Financials", zh: "金融" },
  { value: "Health Care", zh: "醫療保健" },
  { value: "Industrials", zh: "工業" },
  { value: "Energy", zh: "能源" },
  { value: "Materials", zh: "原材料" },
  { value: "Real Estate", zh: "房地產" },
  { value: "Utilities", zh: "公用事業" },
];

export function sectorLabel(value: string, langPick: (zh: string, en: string) => string): string {
  const found = SECTORS.find((s) => s.value === value);
  return found ? langPick(found.zh, found.value) : value;
}
