import { Fragment } from 'react';
import { CATEGORIES, DIFFICULTIES } from '../bank';
import { hintParts } from '../game/rules';
import type { PubHint } from '../net/protocol';
import type { Difficulty } from '../types';

/** Pastille « ce qu'on cherche » : catégorie, et « Réplique » ou « Musique » quand la partie les mélange, puis la difficulté */
export function HintPill({ hint, diff, small }: { hint?: PubHint; diff?: Difficulty; small?: boolean }) {
  const parts = hint ? hintParts(hint) : [];
  const d = diff ? DIFFICULTIES[diff] : undefined;
  if (!parts.length && !d) return null;
  return (
    <div className={`hint-pill ${small ? 'small' : ''} ${hint?.kind === 'replique' ? 'is-replique' : ''}`} role="note">
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="hint-dot" aria-hidden>·</span>}
          <span>{p.cat ? `${CATEGORIES[p.cat].emoji} ${CATEGORIES[p.cat].label}` : p.kind === 'replique' ? '🗣️ Réplique' : '🎵 Musique'}</span>
        </Fragment>
      ))}
      {d && (
        <>
          {parts.length > 0 && <span className="hint-dot" aria-hidden>·</span>}
          <span className={`hint-diff d${diff}`} title={`Difficulté : ${d.label}`}><span className="stars">{d.stars}</span> {d.label}</span>
        </>
      )}
    </div>
  );
}
