import { useState } from 'react';
import { room, useRoom } from '../room';
import { Modal, QR, usePhoneBaseUrl } from './common';

/** Bouton « salle de la soirée » en haut de toutes les pages de l'animateur : un seul code pour les trois jeux */
export function SalleBar() {
  const v = useRoom();
  const [ouvert, setOuvert] = useState(false);
  const n = v.players.length;
  const clic = () => { if (v.statut !== 'active') room.ouvrir({ local: v.local }); setOuvert(true); };
  return <>
    <button className={`btn salle-bar ${v.statut === 'active' ? 'on' : ''}`} onClick={clic} title="Les téléphones restent connectés d'un jeu à l'autre">
      {v.statut === 'active' ? <>📱 Salle <b>{v.pin}</b> <small>{n} joueur{n > 1 ? 's' : ''}</small></>
        : v.statut === 'ailleurs' ? '📱 Reprendre la salle ici' : '📱 Ouvrir la salle'}
    </button>
    {ouvert && <SalleModal onClose={() => setOuvert(false)} />}
  </>;
}

export function SalleModal({ onClose }: { onClose: () => void }) {
  const v = useRoom();
  const base = usePhoneBaseUrl();
  const url = `${base}#/j/${v.pin}${v.local ? '?l=1' : ''}`;
  if (v.statut !== 'active') return <Modal onClose={onClose}><h2>Salle fermée</h2><button className="btn" onClick={onClose}>Fermer</button></Modal>;
  return (
    <Modal onClose={onClose} wide>
      <h2>📱 La salle de la soirée</h2>
      <div className="salle-modal">
        <div className="salle-qr"><QR text={url} size={230} /><div className="salle-pin">PIN <b>{v.pin}</b></div>
          <small className="muted">{base.replace(/^https?:\/\//, '').replace(/\/$/, '')}</small>
          {v.local && <a className="small" href={url} target="_blank" rel="noreferrer">Mode test : ouvrir un joueur dans un nouvel onglet</a>}
        </div>
        <div className="col grow">
          <p className="muted">Chacun scanne une seule fois. Les téléphones restent connectés toute la soirée et suivent tout seuls de BlindBuzz à TimeBuzz et ApéroBuzz.</p>
          <div className="salle-joueurs">
            {v.players.map((p) => (
              <div key={p.pid} className={`salle-j ${p.on ? '' : 'off'}`}>
                <span>{p.emoji} <b>{p.name}</b>{!p.on && <small> en veille</small>}</span>
                <button className={`btn btn-sm ${v.meneur === p.pid ? 'btn-primary' : 'btn-ghost'}`} title="Le meneur a le bouton « Suivant » sur son téléphone, dans ApéroBuzz" onClick={() => room.nommerMeneur(p.pid)}>⏭ Meneur</button>
                <button className="btn btn-sm btn-ghost" aria-label={`Retirer ${p.name}`} onClick={() => { if (confirm(`Retirer ${p.name} de la salle ?`)) room.kick(p.pid); }}>✕</button>
              </div>
            ))}
            {!v.players.length && <p className="muted">En attente des téléphones…</p>}
          </div>
        </div>
      </div>
      <div className="row">
        <button className="btn btn-ghost" onClick={() => { if (confirm('Terminer la soirée ? Tous les téléphones seront déconnectés.')) { room.terminer(); onClose(); } }}>🌙 Terminer la soirée</button>
        <span className="spacer" />
        <button className="btn btn-primary" onClick={onClose}>C'est bon</button>
      </div>
    </Modal>
  );
}

/** La salle a été reprise dans un autre onglet : cette partie ne reçoit plus les téléphones */
export function SalleAilleurs() {
  return (
    <div className="pause-veil"><div className="pause-box pop">📱<div>Salle ouverte ailleurs</div>
      <small>Un autre onglet a repris la salle. Ferme celui-ci, ou recharge-le pour reprendre la partie ici.</small>
      <button className="btn btn-primary" onClick={() => location.reload()}>Recharger ici</button></div></div>
  );
}
