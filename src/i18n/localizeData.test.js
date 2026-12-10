import { describe, expect, it } from 'vitest';
import { localizeCommunity, localizeName, localizeText } from './localizeData.js';
import en from './locales/en.js';
import hi from './locales/hi.js';
import mr from './locales/mr.js';

describe('Hindi and Marathi full localization', () => {
  it('translates known and custom names to Hindi and Marathi Devanagari', () => {
    expect(localizeName('Aarohi Kamble', 'en')).toBe('Aarohi Kamble');
    expect(localizeName('Aarohi Kamble', 'hi')).toBe('आरोही कांबले');
    expect(localizeName('Aarohi Kamble', 'mr')).toBe('आरोही कांबळे');

    const customHi = localizeName('Rohan Sharma', 'hi');
    const customMr = localizeName('Rohan Sharma', 'mr');
    expect(customHi).not.toMatch(/[a-zA-Z]/);
    expect(customMr).not.toMatch(/[a-zA-Z]/);
  });

  it('translates community names and data phrases to Hindi and Marathi', () => {
    expect(localizeCommunity('Baiganwadi', 'hi')).toBe('बैगनवाड़ी');
    expect(localizeCommunity('Baiganwadi', 'mr')).toBe('बैगनवाडी');
    expect(localizeText('Met guardian', 'hi')).toBe('अभिभावक से मिले');
    expect(localizeText('Met guardian', 'mr')).toBe('पालकांची भेट झाली');
    expect(localizeText('Daytime dance & music workshop', 'hi')).toBe('दिन की नृत्य एवं संगीत कार्यशाला');
    expect(localizeText('Weekend morning session', 'mr')).toBe('आठवड्याच्या शेवटी सकाळचे सत्र');
    expect(localizeText('8 consecutive absences', 'hi')).toBe('8 लगातार अनुपस्थितियाँ');
    expect(localizeText('3 consecutive absences', 'mr')).toBe('सलग 3 गैरहजेरी');
  });

  it('defines every key from en.js in both hi.js and mr.js', () => {
    const missingHi = Object.keys(en).filter((k) => !(k in hi));
    const missingMr = Object.keys(en).filter((k) => !(k in mr));
    expect(missingHi).toEqual([]);
    expect(missingMr).toEqual([]);
  });
});
