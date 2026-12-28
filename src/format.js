// Mise en forme des données de certif pour l'affichage.
export const FORMAT_LABELS = { qcm: 'QCM', pratique: 'Labo pratique', mixte: 'QCM + pratique' };

export const price = (cert) => (cert.priceEur === 0 ? 'Gratuit' : `≈ ${cert.priceEur} €`);
export const difficulty = (cert) => '🌶️'.repeat(cert.level);
export const difficultyLabel = (cert) => `Difficulté : niveau ${cert.level} sur 4`;
export const languages = (cert) => cert.languages.map((l) => l.toUpperCase()).join(' / ');
