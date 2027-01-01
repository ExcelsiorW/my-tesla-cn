"use client";

import { createContext, useContext, type ReactNode } from "react";
import { translations, type Language } from "@/lib/language";

const LanguageContext = createContext<Language>("en");

export function LanguageProvider({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  return <LanguageContext value={language}>{children}</LanguageContext>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useT() {
  return translations(useLanguage());
}
