import { Storage } from "expo-sqlite/kv-store";
import { createContext, useContext, useState, type ReactNode } from "react";
import { appLanguage, appTranslate, type AppLanguage } from "./language";

const storageKey = "app-language";
let currentLanguage: AppLanguage | undefined;

type LanguageState = {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
};

const LanguageContext = createContext<LanguageState | null>(null);

export function readLanguage(): AppLanguage {
  if (currentLanguage) return currentLanguage;
  try {
    currentLanguage = appLanguage(Storage.getItemSync(storageKey));
  } catch {
    currentLanguage = "en";
  }
  return currentLanguage;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setCurrentLanguage] = useState(readLanguage);
  const setLanguage = (next: AppLanguage) => {
    currentLanguage = next;
    try {
      Storage.setItemSync(storageKey, next);
    } catch {
      setCurrentLanguage(next);
      return;
    }
    setCurrentLanguage(next);
  };
  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageState {
  const state = useContext(LanguageContext);
  if (!state) throw new Error("Wrap the app in LanguageProvider.");
  return state;
}

const translators = {
  en: (key: string, ...values: (string | number)[]) =>
    appTranslate("en", key, ...values),
  "zh-CN": (key: string, ...values: (string | number)[]) =>
    appTranslate("zh-CN", key, ...values),
};

export function useT() {
  return translators[useLanguage().language];
}
