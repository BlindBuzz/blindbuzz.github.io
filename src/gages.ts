// Gages pour le dernier de la partie : gentils et rigolos, entre amis. La liste est modifiable (gardée dans ce navigateur).

export const DEFAULT_GAGES = [
  'Chanter le refrain de « Les Champs-Élysées » avec beaucoup de conviction',
  'Imiter un personnage de dessin animé jusqu\'à ce que quelqu\'un le devine',
  'Faire un compliment sincère à chaque joueur',
  'Parler avec un accent étranger jusqu\'à la fin de la prochaine musique',
  'Raconter une blague (et on note le rire sur 10)',
  'Danser 20 secondes sur une musique choisie par les autres',
  'Faire le robot jusqu\'à la prochaine partie',
  'Chanter « Joyeux anniversaire » à la personne de ton choix, en opéra',
  'Mimer une scène de film : les autres doivent trouver lequel',
  'Parler comme un présentateur météo pendant une minute',
  'Imiter le cri de trois animaux, au choix des autres',
  'Dire une phrase culte de film avec la voix la plus dramatique possible',
  'Faire un discours de remerciement comme si tu recevais un Oscar',
  'Faire 10 pompes (ou 10 squats, ou 10 sauts, au choix)',
  'Chanter le générique d\'un dessin animé de ton enfance',
  'Prendre la pose d\'une statue pendant que les autres votent pour le meilleur titre',
  'Raconter ton pire souvenir de vacances en 30 secondes',
  'Faire deviner un animal en le mimant sans un mot',
  'Parler uniquement en chuchotant pendant la prochaine musique',
  'Faire ton plus beau sourire sur un selfie de groupe',
  'Dire l\'alphabet à l\'envers (ou au moins essayer)',
  'Inventer un slogan de pub pour un objet choisi par les autres',
  'Faire la voix d\'un dessin animé pour lire un message à voix haute',
  'Faire un défilé de mode dans la pièce, avec commentaire',
  'Citer cinq films en 15 secondes',
  'Imiter la démarche d\'un joueur, les autres devinent qui',
  'Raconter une histoire en une minute avec trois mots imposés',
  'Proposer un câlin de groupe et le mener jusqu\'au bout',
  'Chanter un morceau en remplaçant toutes les paroles par « la la la »',
  'Apporter une petite collation à tout le monde (ou la proposer en grande pompe)',
];

const KEY = 'buzzik.gages';

/** La liste de gages (celle de l'animateur, sinon la liste de départ) */
export function getGages(): string[] {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (Array.isArray(d)) {
      const l = d.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 140));
      if (l.length) return l;
    }
  } catch { /* ignore */ }
  return DEFAULT_GAGES;
}

export function setGages(list: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.map((x) => x.trim()).filter(Boolean).slice(0, 200))); } catch { /* plein */ }
}

export function resetGages() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** Tire un gage au hasard, différent de `not` si possible */
export function pickGage(list = getGages(), not?: string, rng: () => number = Math.random): string {
  const pool = list.length > 1 ? list.filter((g) => g !== not) : list;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))] ?? '';
}
