import { bonusPoints, SPECIALS } from '../game/rules';
import type { PubState, SpecialKind } from '../net/protocol';

/** Phrase d'explication d'une manche spéciale, adaptée au mode de jeu */
export function specialHelp(kind: SpecialKind, pub: Pick<PubState, 'mode' | 'rules'>): string {
  if (kind === 'bonus') {
    return pub.mode === 'ecrit'
      ? `Trouve aussi l'artiste ou l'année exacte : +${bonusPoints(pub.rules.typedScoring === 'podium' ? 5 : pub.rules.maxPoints)} pts de bonus !`
      : "Dis aussi l'artiste : +1 point de bonus !";
  }
  return SPECIALS[kind].short;
}

/** Grande bannière animée (pendant l'intro) */
export function SpecialBanner({ kind, pub, small }: { kind: SpecialKind; pub: Pick<PubState, 'mode' | 'rules'>; small?: boolean }) {
  const sp = SPECIALS[kind];
  return (
    <div className={`special-banner sp-${kind} ${small ? 'small' : ''}`}>
      <div className="sp-icon">{sp.icon}</div>
      <div className="sp-label">{sp.label}</div>
      <div className="sp-help">{specialHelp(kind, pub)}</div>
    </div>
  );
}

/** Petit rappel pendant l'écoute */
export function SpecialBadge({ kind }: { kind: SpecialKind }) {
  const sp = SPECIALS[kind];
  return <div className={`special-badge sp-${kind}`}><span>{sp.icon}</span> {sp.label}</div>;
}
