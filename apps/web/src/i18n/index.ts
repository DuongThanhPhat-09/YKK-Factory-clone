import { create } from 'zustand';
import { readSaved, save } from '../store/saved';
import { VI } from './vi';

/** The English text is the key. What has no translation is shown in English. */
export type Language = 'en' | 'vi';
export const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'vi', label: 'Tiếng Việt' },
];

const KEY = 'twin.language';
/** As chosen before, otherwise as the browser is set. */
function first(): Language {
  const saved = readSaved(KEY);
  if (saved === 'en' || saved === 'vi') return saved;
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('vi') ? 'vi' : 'en';
}

/** Tells the browser and screen readers which language the page is in. */
const tell = (language: Language) => {
  if (typeof document !== 'undefined') document.documentElement.lang = language;
};

export const useLanguage = create<{ language: Language; setLanguage: (l: Language) => void }>((set) => {
  const language = first();
  tell(language);
  return {
    language,
    setLanguage: (l) => {
      save(KEY, l);
      tell(l);
      set({ language: l });
    },
  };
});

export type Values = Record<string, string | number>;
/** A machine is called "Weaving Machine 03": the kind is translated, the number stays. */
const NUMBERED = /^(.*\D) (\d+)$/;

export function translate(language: Language, text: string, values?: Values): string {
  let out = text;
  if (language === 'vi') {
    const [, kind, n] = NUMBERED.exec(text) ?? [];
    out = VI[text] ?? (kind && VI[kind] ? `${VI[kind]} ${n}` : text);
  }
  return values ? out.replace(/\{(\w+)\}/g, (all, key: string) => String(values[key] ?? all)) : out;
}

/** For what is said once, such as a notice. What stays on screen uses `useT`, and follows a change of language. */
export const t = (text: string, values?: Values): string =>
  translate(useLanguage.getState().language, text, values);

export function useT(): typeof t {
  const language = useLanguage((s) => s.language);
  return (text, values) => translate(language, text, values);
}

/** A number as it is written in the language: 12,345 or 12.345. */
export function useNumber(): (v: number) => string {
  const language = useLanguage((s) => s.language);
  return (v) => Math.round(v).toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US');
}
