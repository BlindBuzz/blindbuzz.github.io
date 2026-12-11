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

/** Effet propre à chaque type de manche (éclair, vitesse, flash d'appareil photo, micro, flammes) : décor seulement */
function SpecialFx({ kind }: { kind: SpecialKind }) {
  if (kind === 'final') return <span className="sp-fx" aria-hidden>{Array.from({ length: 7 }, (_, i) => <i key={i} style={{ ['--i' as string]: i }}>🔥</i>)}</span>;
  if (kind === 'rapide') return <span className="sp-fx" aria-hidden>{Array.from({ length: 5 }, (_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</span>;
  if (kind === 'bonus') return <span className="sp-fx" aria-hidden><i /><i /><i /></span>;
  return <span className="sp-fx" aria-hidden />;
}

/** Grande bannière animée (pendant l'intro) : traverse l'écran avec l'effet de son type */
export function SpecialBanner({ kind, pub, small }: { kind: SpecialKind; pub: Pick<PubState, 'mode' | 'rules'>; small?: boolean }) {
  const sp = SPECIALS[kind];
  return (
    <div className={`special-banner sp-${kind} ${small ? 'small' : ''}`}>
      <SpecialFx kind={kind} />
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
