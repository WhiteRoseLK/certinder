// Mise en forme des données de certif pour l'affichage.
export const FORMAT_LABELS = { qcm: 'QCM', pratique: 'Labo pratique', mixte: 'QCM + pratique' };
export const RELAX_LABELS = { time: 'ton temps de prépa', lang: 'la langue de l’examen' };

export const price = (cert) => (cert.priceEur === 0 ? 'Gratuit' : `≈ ${cert.priceEur} €`);
export const difficulty = (cert) => '🌶️'.repeat(cert.level);
export const languages = (cert) => cert.languages.map((l) => l.toUpperCase()).join(' / ');
