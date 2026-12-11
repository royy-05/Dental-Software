import { en } from "./en";
import type { PatientDictionary, PatientDictionaryKey, PatientLocale } from "./types";

export type { PatientDictionaryKey, PatientLocale };

export const SUPPORTED_PATIENT_LOCALES: readonly PatientLocale[] = ["en"] as const;

const DICTIONARIES: Record<PatientLocale, PatientDictionary> = {
  en,
};

export function resolvePatientLocale(locale?: string | null): PatientLocale {
  if (locale && locale in DICTIONARIES) return locale as PatientLocale;
  return "en";
}

export function t(
  locale: string | undefined | null,
  key: PatientDictionaryKey,
  vars?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[resolvePatientLocale(locale)];
  const raw = dict[key] ?? en[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}
