import type { Locale } from '../types/settings.js';
import { en } from './en.js';
import { ru, type Translations } from './ru.js';

export type { Translations };

export function getTranslator(locale: Locale = 'ru'): Translations {
  return locale === 'en' ? en : ru;
}
