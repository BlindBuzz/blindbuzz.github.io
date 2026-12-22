// ApéroBuzz avec un téléphone par joueur : poser une question à la salle, suivre les réponses.
// Tout reste jouable sans téléphone : chaque jeu garde sa version « un seul écran ».
import { useEffect, useState } from 'react';
import { sfx } from '../audio';
import { useLatest } from '../components/common';
import type { QuestionTel } from '../net/protocol';
import { room, useRoom } from '../room';
import type { Joueur } from './core';

export interface Tel {
  /** au moins deux joueurs de la partie ont un téléphone */
  tel: boolean;
  avec: Joueur[];
  sans: Joueur[];
  on: (id: string) => boolean;
}
export function useTel(joueurs: Joueur[]): Tel {
  const v = useRoom();
  const dans = (j: Joueur) => v.statut === 'active' && v.players.some((p) => p.pid === j.id);
  const avec = joueurs.filter(dans);
  return { tel: avec.length >= 2, avec, sans: joueurs.filter((j) => !dans(j)), on: (id) => !!v.players.find((p) => p.pid === id)?.on };
}

export interface Rep { pid: string; v: string }
/**
 * Pose `def` sur les téléphones (null = rien à demander). `cle` identifie la question : la changer efface les réponses.
 * `fini` = toutes les personnes connectées à qui on demande ont répondu.
 */
export function useQuestion(cle: string, def: QuestionTel | null, onSuite?: () => void): { reps: Rep[]; fini: boolean } {
  const v = useRoom();
  const json = JSON.stringify(def);
  const actif = v.statut === 'active';
  const suite = useLatest(onSuite);
  useEffect(() => { room.surSuite(cle, () => suite.current?.()); return () => { room.surSuite(cle, null); room.retirer(cle); }; }, [cle, suite]);
  useEffect(() => {
    if (!actif) return;
    const d = JSON.parse(json) as QuestionTel | null;
    if (d) room.poser(cle, d); else room.retirer(cle);
  }, [cle, json, actif]);
  const reps = v.q?.cle === cle ? v.q.reps : [];
  const attendus = (def?.pour ?? def?.joueurs ?? []).filter((id) => v.players.some((p) => p.pid === id));
  const fini = !!def && reps.length > 0 && attendus.every((id) => reps.some((x) => x.pid === id) || !v.players.find((p) => p.pid === id)?.on);
  return { reps, fini };
}

/** Vote secret : révélé quand tout le monde a répondu (ou sur demande) ; après, plus aucune réponse ne compte. */
export function useVote(cle: string, def: QuestionTel, o: { suivant?: () => void; apres?: string; attendre?: boolean; fin?: { titre?: string } } = {}) {
  const [revele, setR] = useState(false);
  const q = useQuestion(cle, !revele ? { suite: 'Révéler', ...def } : { k: 'info', titre: o.fin?.titre ?? def.titre, sous: def.k === 'nombre' ? undefined : def.sous, joueurs: def.joueurs, suite: o.suivant && (o.apres ?? 'Suivante') },
    () => { if (revele) o.suivant?.(); else reveler(); });
  const reveler = () => { if (q.reps.length && !revele) { sfx.found(); setR(true); } };
  const auto = useLatest(reveler);
  const pret = q.fini && !revele && !o.attendre;
  useEffect(() => {
    if (!pret) return;
    const t = window.setTimeout(() => auto.current(), 700);
    return () => clearTimeout(t);
  }, [pret, auto]);
  return { reps: q.reps, revele, reveler };
}

export const ids = (l: Joueur[]) => l.map((j) => j.id);
export const optionsJoueurs = (l: Joueur[]) => l.map((j) => ({ v: j.id, label: j.name, emoji: j.emoji }));
export const nomsDe = (l: Joueur[]) => l.map((j) => j.name).join(l.length === 2 ? ' et ' : ', ');

/** Qui a déjà répondu (jamais quoi) */
export function Attente({ attendus, reps, tel, quoi = 'Répondez sur vos téléphones.' }: { attendus: Joueur[]; reps: Rep[]; tel: Tel; quoi?: string }) {
  return (
    <div className="ap-attente">
      <p className="ap-regle">{quoi}</p>
      <div className="chips">{attendus.map((j) => {
        const ok = reps.some((x) => x.pid === j.id);
        return <span key={j.id} className={`ap-att ${ok ? 'ok' : ''} ${tel.on(j.id) ? '' : 'off'}`}>{j.emoji} {j.name} {ok ? '✅' : tel.on(j.id) ? '…' : '💤'}</span>;
      })}</div>
    </div>
  );
}

/** Résultat d'un vote, du plus voté au moins voté */
export function compter(reps: Rep[]): { v: string; n: number }[] {
  const m = new Map<string, number>();
  for (const x of reps) m.set(x.v, (m.get(x.v) ?? 0) + 1);
  return [...m].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n);
}
/** Les plus votés (plusieurs en cas d'égalité) */
export const premiers = (reps: Rep[]): string[] => { const c = compter(reps); return c.filter((x) => x.n === c[0].n).map((x) => x.v); };

export function Barres({ lignes, total }: { lignes: { cle: string; nom: string; n: number; fort?: boolean }[]; total: number }) {
  return <div className="ap-barres">{lignes.map((l) => (
    <div key={l.cle} className={l.fort ? 'fort' : ''}><span>{l.nom}</span><i><b style={{ width: `${(l.n / Math.max(1, total)) * 100}%` }} /></i><em>{l.n}</em></div>))}</div>;
}
