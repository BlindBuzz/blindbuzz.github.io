// Ce qu'on dit d'une partie choisie pour une diapo : nom, réglages en clair, règles, nombre de joueurs.
import { JEUX_APERO } from '../apero/jeux';
import { JEUX as ONGLETS } from '../components/AppSwitch';
import { EPREUVES, planEpreuves, TOUTES } from '../game/epreuves';
import { reglesDe } from '../jeux/commun';
import { JEUX } from '../jeux/PageJeu';
import type { GameSettings } from '../types';
import type { ConfigIntegree, ResumeIntegre } from './protocole';

export interface Infos extends ResumeIntegre { regles: string[] }
const s = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const equipes = (r: GameSettings) => (r.teams ? [`${r.teams} équipes`] : []);
/** durée approximative, en minutes entières */
const duree = (secondes: number) => `environ ${Math.max(1, Math.round(secondes / 60))} min`;

export function infosDe(c: ConfigIntegree): Infos | null {
  if (c.jeu === 'apero') {
    const g = JEUX_APERO.find((x) => x.id === c.mini);
    return g ? { jeu: 'ApéroBuzz', emoji: g.emoji, titre: g.nom, details: [c.r.unite === 'points' ? 'Sans alcool' : 'Gorgées'], min: g.min, auto: false, regles: g.regles } : null;
  }
  const o = ONGLETS.find((x) => x.id === c.jeu);
  if ('o' in c) return infosTel(c);
  if (c.jeu !== 'quizz') {
    const r = c.reglages, n = c.pistes?.length ?? c.nombre;
    return {
      jeu: o!.nom, emoji: o!.emoji, titre: c.nom, min: r.teams ? 2 : 1, auto: true,
      details: [s(n, 'musique'), c.jeu === 'time' ? 'On cherche l\'année' : r.mode === 'buzzer' ? 'Au buzzer' : 'Réponse écrite', ...equipes(r), duree(n * (4 + r.listenTime * 0.8 + r.revealTime))],
      regles: c.jeu === 'time'
        ? ['L\'œuvre est affichée : trouve son année de sortie.', 'Tape une seule année sur ton téléphone.', `Plus tu es proche, plus tu marques (jusqu'à ${r.maxPoints} points).`]
        : r.mode === 'buzzer'
          ? ['Écoute la musique et trouve d\'où elle vient.', 'Le premier qui buzze répond à voix haute.', 'Mauvaise réponse : bloqué pour cette musique.']
          : ['Écoute la musique et trouve d\'où elle vient.', 'Tape le titre du film, de la série, du jeu… sur ton téléphone.', 'Tous ceux qui trouvent marquent des points.'],
    };
  }
  const plan = planEpreuves(c.reglages.tournoi ? TOUTES : c.reglages.epreuves, false);
  return {
    jeu: o!.nom, emoji: o!.emoji, titre: c.nom, min: c.reglages.tournoi || plan.join() === 'duel' ? 2 : 1, auto: true,
    details: [...(c.reglages.tournoi ? ['Tournoi'] : []), ...(plan.includes('buzz') ? [s(c.nombre, 'question')] : []), ...(plan.length > 1 || plan[0] !== 'buzz' ? plan.filter((e) => e !== 'buzz').map((e) => EPREUVES[e].nom) : []), ...equipes(c.reglages)],
    regles: plan.map((e) => `${EPREUVES[e].emoji} ${EPREUVES[e].nom} : ${EPREUVES[e].regle}`),
  };
}

function infosTel(c: Extract<ConfigIntegree, { o: Record<string, unknown> }>): Infos {
  const x = JEUX[c.jeu], op = { ...x.defaut, ...c.o } as Record<string, unknown>;
  const n = (k: string) => Number(op[k]) || 0;
  const details = {
    avant: () => [s(n('vies'), 'vie'), `${n('temps')} s par réponse`],
    bluff: () => [s(n('manches'), 'manche')],
    draw: () => [s(n('tours'), 'tour'), `${n('temps')} s par dessin`, op.mode === 'ecrit' ? 'Réponse écrite' : 'Au buzzer'],
    mime: () => [s(n('equipes'), 'équipe'), `${n('temps')} s par tour`],
    geo: () => [s(n('nombre'), 'question')],
    pop: () => [`Premier à ${n('but')} points`, `${n('duree')} s par image`],
  }[c.jeu]();
  return { jeu: x.nom, emoji: x.emoji, titre: x.nom, details, min: x.min, auto: true, regles: reglesDe(x, op) };
}

export const resumeDe = ({ regles: _, ...r }: Infos): ResumeIntegre => r;
