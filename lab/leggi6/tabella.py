"""Confronto fra leggi 5 e 6, a parità di seme (medie dei minuti 135-180): prima serie, seconda serie, insieme."""
import json, os

QUI = os.path.dirname(os.path.abspath(__file__))
SERIE = {
    'prima': ((5, 1, 2, 3, 7, 9, 42, 817), {'leggi5': '../taglia/leggi5', 'leggi6': '.'}),
    'seconda': ((11, 23, 101, 1234, 77, 2024, 314, 8), {'leggi5': 'secondi', 'leggi6': 'secondi'}),
}
CAMPI = ('specie eff.', 'sesso %', 'carne %', 'cibo animale %', 'cellule', 'creature', 'minimo', 'prima specie %')


def misura(cartella, leggi, seme):
    righe = [json.loads(l) for l in open(f'{QUI}/{cartella}/{leggi}_{seme}.jsonl')]
    if any('estinto' in r for r in righe):
        raise SystemExit(f'{leggi} seme {seme}: mondo estinto')
    righe = [r for r in righe if r['minuto'] <= 180]
    assert righe[-1]['minuto'] == 180
    fine = [r for r in righe if r['minuto'] >= 135]
    media = lambda k: sum(r[k] for r in fine) / len(fine)
    cibo = [r['cibo'] for r in fine]
    animale = sum(c.get('vivi', 0) + c.get('carcasse', 0) for c in cibo) / sum(sum(c.values()) for c in cibo)
    minimo = min(r['creature'] for r in righe if r['minuto'] >= 60)
    return [media('effettive'), 100 * media('sesso'), 100 * media('carne'), 100 * animale, media('cellule'),
            media('creature'), minimo, 100 * media('prima')]


def riassunto(titolo, coppie):
    n = len(coppie)
    print(f'\n{titolo} ({n} semi)')
    for i, campo in enumerate(CAMPI):
        a = [c[0][i] for c in coppie]
        b = [c[1][i] for c in coppie]
        d = [y - x for x, y in zip(a, b)]
        m = sum(d) / n
        errore = (sum((x - m) ** 2 for x in d) / (n - 1) / n) ** 0.5
        print(f'{campo:16} leggi5 {sum(a) / n:6.1f}  leggi6 {sum(b) / n:6.1f}  differenza {m:+6.1f} ± {errore:.1f}'
              f'  sale in {sum(x > 0 for x in d)}')


tutte = []
for nome, (semi, dove) in SERIE.items():
    coppie = [tuple(misura(dove[l], l, s) for l in ('leggi5', 'leggi6')) for s in semi]
    for s, c in zip(semi, coppie):
        print(nome, s, 'sesso %.0f → %.0f, carne %.0f → %.0f, specie %.1f → %.1f' % (
            c[0][1], c[1][1], c[0][2], c[1][2], c[0][0], c[1][0]))
    riassunto(nome + ' serie', coppie)
    tutte += coppie
riassunto('insieme', tutte)
