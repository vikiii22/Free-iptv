const LANGUAGE_NAMES: Record<string, string> = {
  spa: 'Español',
  esp: 'Español',
  es: 'Español',
  eng: 'Inglés',
  en: 'Inglés',
  fre: 'Francés',
  fra: 'Francés',
  fr: 'Francés',
  ger: 'Alemán',
  deu: 'Alemán',
  de: 'Alemán',
  ita: 'Italiano',
  it: 'Italiano',
  por: 'Portugués',
  pt: 'Portugués',
  rus: 'Ruso',
  ru: 'Ruso',
  jpn: 'Japonés',
  ja: 'Japonés',
  ara: 'Árabe',
  ar: 'Árabe',
  cat: 'Catalán',
  eus: 'Euskera',
  baq: 'Euskera',
  glg: 'Gallego',
  zho: 'Chino',
  chi: 'Chino',
  zh: 'Chino',
  kor: 'Coreano',
  ko: 'Coreano',
  pol: 'Polaco',
  pl: 'Polaco',
  tur: 'Turco',
  tr: 'Turco',
  ukr: 'Ucraniano',
  uk: 'Ucraniano',
  swe: 'Sueco',
  sv: 'Sueco',
  nor: 'Noruego',
  no: 'Noruego',
  dan: 'Danés',
  da: 'Danés',
  dut: 'Neerlandés',
  nld: 'Neerlandés',
  nl: 'Neerlandés',
  hin: 'Hindi',
  hi: 'Hindi',
  ces: 'Checo',
  cze: 'Checo',
  cs: 'Checo',
  ell: 'Griego',
  gre: 'Griego',
  el: 'Griego',
  heb: 'Hebreo',
  he: 'Hebreo',
  hun: 'Húngaro',
  hu: 'Húngaro',
  ron: 'Rumano',
  rum: 'Rumano',
  ro: 'Rumano',
  fin: 'Finés',
  fi: 'Finés',
  tha: 'Tailandés',
  th: 'Tailandés',
  vie: 'Vietnamita',
  vi: 'Vietnamita',
  ind: 'Indonesio',
  id: 'Indonesio',
  und: '',
};

export function languageName(code: string | null | undefined): string {
  const normalized = (code ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? '';
  if (!normalized) return '';
  return LANGUAGE_NAMES[normalized] ?? normalized.toUpperCase();
}

export function trackLabel(
  name: string | null | undefined,
  language: string | null | undefined,
  fallback: string,
): string {
  const cleanName = (name ?? '').trim();
  const rawLanguage = (language ?? '').trim().toLowerCase();
  const languageLabel = languageName(language);
  if (
    cleanName &&
    languageLabel &&
    cleanName.toLowerCase() !== languageLabel.toLowerCase() &&
    cleanName.toLowerCase() !== rawLanguage
  ) {
    return `${languageLabel} · ${cleanName}`;
  }
  return cleanName || languageLabel || fallback;
}
