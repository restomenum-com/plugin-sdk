/**
 * Ürün çevirisinde `languages` anahtarı → dil adı.
 * ⚠️ Anahtar dil kodu DEĞİL, ülke kodudur (büyük harf): İngilizce `US`, Arapça `SA`, Çince `CN`. Liste dışı anahtar 400 alır.
 * Kaynak: firebase c5dd82c20 `translations.js` LANGUAGE_KEYS. Ayna: portal `lib/translations/translationContract.ts`.
 */
export const TRANSLATION_LANGUAGES = {
  TR: 'Türkçe',
  US: 'English',
  FR: 'Français',
  ES: 'Español',
  DE: 'Deutsch',
  IT: 'Italiano',
  ZA: 'Afrikaans',
  IE: 'Gaeilge',
  AL: 'Shqip',
  SA: 'العربية',
  JP: '日本語',
  AZ: 'Azərbaycan',
  KR: '한국어',
  BG: 'Български',
  MK: 'Македонски',
  CN: '中文',
  HR: 'Hrvatski',
  NO: 'Norsk',
  CZ: 'Čeština',
  DK: 'Dansk',
  NL: 'Nederlands',
  PT: 'Português',
  RO: 'Română',
  EE: 'Eesti',
  RS: 'Српски',
  PH: 'Filipino',
  SK: 'Slovenčina',
  FI: 'Suomi',
  SI: 'Slovenščina',
  GE: 'ქართული',
  SE: 'Svenska',
  GR: 'Ελληνικά',
  TH: 'ไทย',
  UA: 'Українська',
  IN: 'हिन्दी',
  HU: 'Magyar',
  ID: 'Indonesia',
  RU: 'Русский',
  KZ: 'Қазақ',
  UZ: "O'zbek",
  IQ: 'کوردی (Soranî)',
} as const;

export type TranslationLanguageKey = keyof typeof TRANSLATION_LANGUAGES;

export function isTranslationLanguageKey(value: unknown): value is TranslationLanguageKey {
  return typeof value === 'string' && Object.hasOwn(TRANSLATION_LANGUAGES, value);
}
