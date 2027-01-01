import { SegmentedControl } from "@/components/segmented-control";
import { useLanguage, useT } from "./provider";

const languages = [
  { id: "en", label: "English" },
  { id: "zh-CN", label: "简体中文" },
] as const;

export function LanguageControl() {
  const { language, setLanguage } = useLanguage();
  const t = useT();
  return (
    <SegmentedControl
      label={t("Language")}
      items={languages}
      value={language}
      onChange={setLanguage}
    />
  );
}
