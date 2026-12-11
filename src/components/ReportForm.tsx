import { useState } from 'react';
import { Modal } from './common';

const SHORTCUTS = ['Mauvais titre', 'Mauvaise année', 'Son coupé / mauvais extrait'];

/**
 * Petit formulaire « ⚠️ Erreur ? ». `onSend` envoie le signalement ; `onClose` ferme (et l'appelant remet la partie en route).
 * L'appelant met la partie en pause à l'ouverture.
 */
export function ReportForm({ onSend, onClose }: { onSend: (text: string) => Promise<boolean> | boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<'edit' | 'sending' | 'done' | 'fail'>('edit');
  const send = async () => {
    if (!text.trim()) return;
    setState('sending');
    const ok = await onSend(text.trim());
    setState(ok ? 'done' : 'fail');
    if (ok) setTimeout(onClose, 1400);
  };
  return (
    <Modal onClose={onClose}>
      {state === 'done' ? (
        <div className="col center"><div className="big-emoji pop">🙏</div><h2>Merci, c'est noté</h2></div>
      ) : (
        <>
          <h2>⚠️ Une erreur dans cette fiche ?</h2>
          <div className="chips">
            {SHORTCUTS.map((s) => <button key={s} type="button" className="chip-btn" onClick={() => setText((t) => (t ? `${t} · ${s}` : s))}>{s}</button>)}
          </div>
          <textarea className="input" rows={3} maxLength={300} placeholder="Dis-nous ce qui ne va pas…" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          {state === 'fail' && <p className="warn">Oups, l'envoi n'a pas marché. Réessaie dans un instant.</p>}
          <div className="row center-row">
            <button className="btn btn-primary" disabled={!text.trim() || state === 'sending'} onClick={send}>{state === 'sending' ? 'Envoi…' : 'Envoyer'}</button>
            <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          </div>
        </>
      )}
    </Modal>
  );
}
