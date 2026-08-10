import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { translations, type Language, type TranslationKey } from "@/i18n/translations";
import { toSimplified } from "@/i18n/zhConvert";

const STORAGE_KEY = "stock-journal-language";

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey) => string;
  /** Inline pick for content not in translations.ts: zh-Hant source + English. */
  langPick: (traditional: string, english: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

function initialLanguage(): Language {
  const stored = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
  if (stored === "en" || stored === "zh-Hant" || stored === "zh-Hans") return stored;
  const nav = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "";
  if (nav.startsWith("zh")) {
    return nav.includes("cn") || nav.includes("hans") || nav.includes("sg") ? "zh-Hans" : "zh-Hant";
  }
  return "zh-Hant";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem(STORAGE_KEY, lang);
  }, []);

  const t = useCallback(
    (key: TranslationKey): string => {
      const entry = translations[key];
      if (!entry) return key;
      if (language === "en") return entry.en;
      if (language === "zh-Hans") return toSimplified(entry.zh);
      return entry.zh;
    },
    [language],
  );

  const langPick = useCallback(
    (traditional: string, english: string): string => {
      if (language === "en") return english;
      if (language === "zh-Hans") return toSimplified(traditional);
      return traditional;
    },
    [language],
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, langPick }}>
      {children}
    </LanguageContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}
