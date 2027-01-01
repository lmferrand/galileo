# Saca de un archivo de lección (HTML) lo que va en la web: los acordes, las secciones, los diagramas y los
# rasgueos de la guitarra guía. La GRABACIÓN no se saca nunca: es un disco comercial y la web la abre cualquiera
# (cada uno la pone en su aparato con «＋ Añadir lección»; lib/aprender/leer.ts lee el mismo archivo).
#
#   python -X utf8 herramientas/lecciones/sacar.py "Mi lección.html" public/lecciones
import base64, html, json, os, re, sys, unicodedata

MAYOR = re.compile(r'<script[^>]*id="pack"[^>]*>(.*?)</script>', re.S)


def limpio(t):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', t)).replace('\xa0', ' ')).strip()


def ficha(titulo):
    t = unicodedata.normalize('NFD', titulo.replace('’', '').replace("'", ''))
    t = ''.join(c for c in t if not unicodedata.combining(c)).lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


def uno(patron, t, si_no=''):
    m = re.search(patron, t, re.S)
    return m.group(1) if m else si_no


def main(archivo, destino):
    t = open(archivo, encoding='utf8').read()
    p = json.loads(MAYOR.search(t).group(1))
    titulo = limpio(uno(r'<h1[^>]*>(.*?)</h1>', t))
    credito = uno(r'<p class="credit">(.*?)</p>', t)
    detalle = limpio(credito)
    quien = limpio(credito.split('<span class="detail">')[0])
    bpm = re.search(r'(\d+)\s*bpm', detalle)
    compas = re.search(r'(\d)/4', detalle)
    tonos = [
        {'nombre': limpio(n), 'baja': int(v)}
        for v, n in re.findall(r'<option value="(\d+)"[^>]*>(.*?)</option>', uno(r'<select id="keySelect".*?>(.*?)</select>', t))
    ]
    nombres = sorted(p['strums'])
    leccion = {
        'id': ficha(titulo),
        'titulo': titulo,
        'credito': quien,
        'tono': limpio(uno(r'id="keyTitle">(.*?)<', t)),
        'bpm': int(bpm.group(1)) if bpm else None,
        'compas': int(compas.group(1)) if compas else 4,
        'fin': float(uno(r'id="seek"[^>]*max="([\d.]+)"', t, '0')),
        'formas': p['shapes'],
        'secciones': [{'nombre': s['name'], 't': s['time'], 'compases': [c for f in s['rows'] for c in f]} for s in p['sections']],
        'acordes': [{'t': e['t'], 'c': e['c']} for e in p['events']],
        'onda': p['wave'],
        'tonos': tonos,
        'rasgueos': nombres,
        **({'pulsos': p['pulse']} if p.get('pulse') else {}),
    }
    carpeta = os.path.join(destino, leccion['id'])
    os.makedirs(carpeta, exist_ok=True)
    with open(os.path.join(carpeta, 'leccion.json'), 'w', encoding='utf8', newline='\n') as f:
        json.dump(leccion, f, ensure_ascii=False, separators=(',', ':'))
    total = 0
    for i, n in enumerate(nombres):
        b = base64.b64decode(p['strums'][n])
        total += len(b)
        open(os.path.join(carpeta, f'{i}.mp3'), 'wb').write(b)
    print(leccion['id'], '|', leccion['titulo'], '|', quien, '|', leccion['tono'], leccion['bpm'], leccion['compas'], leccion['fin'])
    print('  ', len(leccion['acordes']), 'acordes,', len(leccion['secciones']), 'secciones,', len(nombres), 'rasgueos', total // 1024, 'KB; tonos', [x['nombre'] for x in tonos])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
