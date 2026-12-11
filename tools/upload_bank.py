"""Envoie la banque (public/bank/) dans l'espace privé en ligne (bucket Supabase « buzzik », via la fonction buzzik-bank).

Usage : py -3 tools/upload_bank.py [--dry]
- N'envoie que les fichiers nouveaux ou modifiés (empreinte sha256 gardée dans .tmp/envoyes.json, ou absents en ligne), retire en ligne ceux qui n'existent plus ici,
  et envoie bank.json en dernier (le site ne voit les nouveaux extraits qu'une fois leurs fichiers en ligne).
- Code administrateur : fichier .tmp/admin-code.txt (jamais dans le dépôt).
"""
import hashlib
import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from common import ROOT

BANK = ROOT / 'public' / 'bank'
FN = 'https://vvsmienmspftdzqykhnt.supabase.co/functions/v1/buzzik-bank'
KEY = 'sb_publishable_D0cEBEyEtCTA6Ys1xsQKoA_-uN-BEEN'  # clé publique (la même que dans src/config.ts)
ADMIN = (ROOT / '.tmp' / 'admin-code.txt').read_text(encoding='utf-8').strip()
DRY = '--dry' in sys.argv
TYPES = {'.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.json': 'application/json'}


def call(action: str, paths=None) -> dict:
    data = json.dumps({'action': action, 'code': ADMIN, 'paths': paths or []}).encode()
    req = urllib.request.Request(FN, data=data, method='POST', headers={'Content-Type': 'application/json', 'apikey': KEY, 'User-Agent': 'buzzik-upload'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def put(url: str, f: Path):
    req = urllib.request.Request(url, data=f.read_bytes(), method='PUT',
                                 headers={'Content-Type': TYPES[f.suffix], 'x-upsert': 'true', 'cache-control': 'max-age=31536000', 'User-Agent': 'buzzik-upload'})
    with urllib.request.urlopen(req, timeout=120) as r:
        r.read()


SAFE = re.compile(r'(audio/[a-z0-9-]{1,120}\.mp3|covers/[a-z0-9-]{1,120}\.jpg)')
SENT = ROOT / '.tmp' / 'envoyes.json'


def sha(f: Path) -> str:
    return hashlib.sha256(f.read_bytes()).hexdigest()


def main():
    local = {}
    for d in ('audio', 'covers'):
        for f in sorted((BANK / d).iterdir()):
            p = f'{d}/{f.name}'
            if SAFE.fullmatch(p):
                local[p] = f
            else:
                print('ignoré :', p)
    remote = {o['name']: o['size'] for o in call('list')['files']}
    sent = json.loads(SENT.read_text(encoding='utf-8')) if SENT.exists() else {}
    hashes = {p: sha(f) for p, f in local.items()}
    todo = [p for p in local if p not in remote or sent.get(p) != hashes[p]]
    gone = [p for p in remote if p != 'bank.json' and p not in local]
    print(f'{len(local)} fichiers ici, {len(remote)} en ligne -> {len(todo)} à envoyer, {len(gone)} à retirer')
    if DRY:
        return
    done = 0
    for i in range(0, len(todo), 100):
        batch = todo[i:i + 100]
        urls = call('upload', batch)['urls']
        with ThreadPoolExecutor(8) as ex:
            list(ex.map(lambda p: put(urls[p], local[p]), batch))
        done += len(batch)
        sent.update({p: hashes[p] for p in batch})
        SENT.write_text(json.dumps(sent, indent=0), encoding='utf-8')
        print(f'{done}/{len(todo)}', flush=True)
    put(call('upload', ['bank.json'])['urls']['bank.json'], BANK / 'bank.json')
    for i in range(0, len(gone), 100):
        call('remove', gone[i:i + 100])
    SENT.write_text(json.dumps({p: h for p, h in sent.items() if p in local}, indent=0), encoding='utf-8')
    print('banque en ligne à jour')


if __name__ == '__main__':
    main()
