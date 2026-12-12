import { Fragment } from 'react';
import { CATEGORIES } from '../bank';
import { hintParts } from '../game/rules';
import type { PubHint } from '../net/protocol';

/** Pastille « ce qu'on cherche » : catégorie, et « Réplique » ou « Musique » quand la partie les mélange */
export function HintPill({ hint, small }: { hint: PubHint; small?: boolean }) {
  const parts = hintParts(hint);
  if (!parts.length) return null;
  return (
    <div className={`hint-pill ${small ? 'small' : ''} ${hint.kind === 'replique' ? 'is-replique' : ''}`} role="note">
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="hint-dot" aria-hidden>·</span>}
          <span>{p.cat ? `${CATEGORIES[p.cat].emoji} ${CATEGORIES[p.cat].label}` : p.kind === 'replique' ? '🗣️ Réplique' : '🎵 Musique'}</span>
        </Fragment>
      ))}
    </div>
  );
}
