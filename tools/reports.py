"""Signalements d'erreur envoyés depuis le site (bouton « ⚠️ Erreur ? » de la révélation ou de la télécommande).

Usage :
  py -3 tools/reports.py            liste les signalements en ligne (+ ceux gardés en local : voir plus bas)
  py -3 tools/reports.py --done     efface en ligne les signalements listés (après les avoir corrigés dans corrections.json)
Les corrections se font dans .tmp/work/corrections.json, puis build_bank.py et upload_bank.py.
"""
import json
import sys

from upload_bank import call  # même code administrateur et même fonction en ligne

BANK = json.loads((__import__('common').ROOT / 'public' / 'bank' / 'bank.json').read_text(encoding='utf-8'))
BY_ID = {t['id']: t for t in BANK['tracks']}

reports = call('reports')['reports']
if not reports:
    print('aucun signalement')
    sys.exit(0)
for r in sorted(reports, key=lambda x: x.get('at', '')):
    t = BY_ID.get(r.get('id'), {})
    src = t.get('source') or {}
    print(f"{r.get('at', '')[:16]}  {r.get('id')}  « {t.get('title', '?')} » ({t.get('category', '?')}, {t.get('year', '?')})")
    print(f"    {r.get('text', '')}")
    print(f"    source : {src.get('video', '?')} @ {src.get('at', '?')}")
if '--done' in sys.argv:
    print(call('reports-done', [r['path'] for r in reports]))
