import { describe, expect, it } from 'vitest';
import { difficulty, difficultyLabel, languages, price } from '../src/format.js';
import { certs } from './helpers.js';

describe('mise en forme des certifs', () => {
  it('affiche le prix en euros, ou Gratuit', () => {
    expect(price({ priceEur: 0 })).toBe('Gratuit');
    expect(price({ priceEur: 165 })).toBe('≈ 165 €');
  });

  it('répète un piment par niveau de difficulté', () => {
    expect(difficulty({ level: 1 })).toBe('🌶️');
    expect(difficulty({ level: 4 })).toBe('🌶️🌶️🌶️🌶️');
  });

  it('formule un libellé accessible pour chaque niveau', () => {
    expect(difficultyLabel({ level: 1 })).toBe('Difficulté : niveau 1 sur 4');
    expect(difficultyLabel({ level: 3 })).toBe('Difficulté : niveau 3 sur 4');
    for (const cert of certs) {
      expect(difficultyLabel(cert)).toBe(`Difficulté : niveau ${cert.level} sur 4`);
      expect(difficulty(cert)).toHaveLength(cert.level * '🌶️'.length);
    }
  });

  it('liste les langues en majuscules', () => {
    expect(languages({ languages: ['fr', 'en'] })).toBe('FR / EN');
  });
});
