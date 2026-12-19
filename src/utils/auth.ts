import { GradeLevel, SubjectType } from '../types';

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

export function transliterateToLatin(input: string): string {
  return input
    .toLowerCase()
    .split('')
    .map((ch) => (ch in CYRILLIC_TO_LATIN ? CYRILLIC_TO_LATIN[ch] : ch))
    .join('');
}

export function extractSurname(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts[0] || '';
}

export function normalizeLogin(input: string): string {
  return transliterateToLatin(input.trim())
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9._-]/g, '');
}

export function toPseudoEmail(loginOrEmail: string): string {
  const trimmed = loginOrEmail.trim().toLowerCase();
  if (trimmed.includes('@')) {
    return trimmed;
  }
  const normalized = normalizeLogin(trimmed);
  return `${normalized}@cns.local`;
}

export function generateInviteCode(
  name: string,
  grade: GradeLevel,
  subjectType: SubjectType
): string {
  const prefix = subjectType === 'python_stepik' ? 'PY' : 'WD';
  const cleanName = transliterateToLatin(name)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const classPart = cleanName || String(grade);
  const randomDigits = Math.floor(10 + Math.random() * 90);
  const codeBase = classPart.startsWith(String(grade)) ? classPart : `${grade}${classPart}`;
  return `${prefix}${codeBase}-${randomDigits}`.slice(0, 12);
}

export function isSafeUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
