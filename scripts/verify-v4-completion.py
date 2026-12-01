"""Fail closed unless the V4 completion contract has direct evidence.

Select explicit browser reports, not the newest directory or a cached pass.
This command verifies evidence; it never publishes or promotes an asset.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / '.design/evidence/v4-completion'
NATIVE = ROOT.parent / 'spider-crawler-blender'
ASSETS = ROOT / 'assets/designs-v4'
IDS = {'armored', 'jumping-spider', 'tarantula', 'ballista-spider',
       'mechanical', 'stylized', 'crystalline', 'ghost', 'scorpio-7'}
MATERIALS = {'text', 'image', 'card', 'rule'}


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def require(condition, detail):
    if not condition:
        raise AssertionError(detail)


def report_rows(index, key):
    names = index.get(key, [])
    if isinstance(names, str):
        names = [names]
    require(names, f'no {key} evidence selected')
    return [row for name in names for row in read(EVIDENCE / name / 'report.json')['rows']]


def roster(rows):
    require({r.get('design') for r in rows} == IDS, 'incomplete nine-design roster')
    require(len(rows) == len(IDS), 'duplicate or ambiguous roster evidence')
    require(all('error' not in r for r in rows), 'browser case error')


def source_protection():
    canonical = read(NATIVE / 'runtime/v2-design/canonical-sha256.json')
    require(len(canonical) == 74, 'canonical inventory changed')
    require(all(digest(NATIVE / p) == h for p, h in canonical.items()), 'canonical hash mismatch')
    require(any((NATIVE / 'blender/refined/v4-release').glob('pre-contact-*.blend')), 'dirty scene checkpoint missing')
    return '74 canonical hashes and scene checkpoint verified'


def native_projection():
    result = subprocess.run(['python3', 'scripts/pack-v4-interaction.py', '--check'],
                            cwd=ROOT, capture_output=True, text=True)
    require(result.returncode == 0, result.stderr or result.stdout)
    test = subprocess.run(['python3', '-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_v4_contact_projection.py'],
                          cwd=NATIVE, capture_output=True, text=True)
    require(test.returncode == 0, test.stderr)
    return 'Nine paired native sources; generated projection manifests match'


def browser_contacts(rows, reduced):
    roster(rows)
    count = 0
    gap = 0.
    residual = 0.
    for row in rows:
        actions = row['probe']['actions']
        require(len(actions) == 4 and len(row['db']) == 4, row['design'] + ': wrong action count')
        require(row['unchanged'] and row['stopped'], row['design'] + ': host cleanup')
        require({a['material'] for a in actions.values()} == MATERIALS, row['design'] + ': material coverage')
        for href, action in actions.items():
            require(action['contacts'] == 1 and action['gap'] <= 3, href + ': contact gap/count')
            require(action['reduced'] == reduced and not action['changed'], href + ': motion/host state')
            require('contact' in action['phases'] and 'settle' in action['phases'], href + ': phase coverage')
            require(sum(a['href'] == href and a['kind'] == action['kind'] for a in row['db']) == 1, href + ': DB record')
            require(bool(action['motion']), href + ': no native pose')
            if not reduced:
                require(action['motion']['root'][0] > 0, href + ': no body reach')
                require('anticipation' in action['phases'], href + ': no anticipation')
            else:
                require(action['motion']['root'] == [0,0], href + ': reduced-motion pose moved')
            count += 1
            gap = max(gap, action['gap'])
        residual = max(residual, row['probe']['worstResidual'])
    require(residual <= .05 + 1e-6, 'segment scale exceeded 5%')
    return f'{count} exactly-once contacts; max gap {gap:.3f}px; residual {residual:.3%}'


def materials(index):
    full = report_rows(index, 'full')
    roster(full)
    for row in full:
        image = next(a for a in row['probe']['actions'].values() if a['material'] == 'image')
        require(image['imagePixels'], row['design'] + ': same-origin image not captured')
    cross = report_rows(index, 'cross_origin')
    require(cross and all(r['unchanged'] and r['stopped'] for r in cross), 'cross-origin host preservation')
    for row in cross:
        image = next(a for a in row['probe']['actions'].values() if a['material'] == 'image')
        require(not image['imagePixels'], 'cross-origin pixels captured')
    return 'Four material types; same-origin capture; cross-origin geometry fallback'


def integration(index):
    rows = report_rows(index, 'lifecycle')
    require({r['scenario'] for r in rows} == {'remove','reflow','after-contact','stop','hunt','design'}, 'lifecycle scenarios incomplete')
    for r in rows:
        require(r['stopped'], r['scenario'] + ': overlay remains')
        require(len(r['db']) == (1 if r['scenario'] == 'after-contact' else 0), r['scenario'] + ': action count')
        if r['scenario'] == 'after-contact':
            require(next(iter(r['probe']['actions'].values()))['reflowGap'] < .1, 'post-contact reflow gap')
    retro = report_rows(index, 'retro')
    require({'armored','scorpio-7'} <= {r.get('design') for r in retro}, 'retro representative coverage')
    require(all(r['unchanged'] and r['stopped'] and len(r['db']) == 4 for r in retro), 'retro behavior failure')
    smooth = report_rows(index, 'recordings')
    require({'armored','scorpio-7'} <= {r.get('design') for r in smooth}, 'smooth recording coverage')
    require(all(r['unchanged'] and r['stopped'] and len(r['db']) == 4 for r in smooth), 'smooth recording behavior failure')
    for name in index['retro'] + index['recordings']:
        folder = EVIDENCE / name
        for row in read(folder / 'report.json')['rows']:
            require((folder / (row['design'] + '.webm')).stat().st_size > 1024, 'motion recording missing')
    fallback = report_rows(index, 'fallback')
    require(all(r.get('schema') == 1 and r.get('stopped') and r.get('records') == 1 for r in fallback), 'V1 fallback not verified')
    return 'Six lifecycle cases; smooth and retro recordings; real V1 fault injection'


def native_ground(index):
    root = NATIVE / 'blender/refined/v4-release'
    for slug in sorted(IDS):
        path = root / 'dynamic-ground' / (slug + '.json')
        require(path.is_file(), 'native 48Hz dynamic audit missing: ' + slug)
        data = read(path)
        require(data['sha256'] == digest(root / 'animated' / (slug + '.blend')), slug + ': stale native audit')
        require(all(c['ground_failed_frames'] == 0 for c in data['clips'].values()), slug + ': grounding failure')
        require(all(not c['collision_pairs'] for c in data['clips'].values()), slug + ': unresolved major-part intersections')
    require(index.get('native_visual_acceptance'), 'continuous native visual and engine review not accepted')
    require(index.get('forward_stinger_verified'), 'forward SCORPIO stinger contact unverified')
    return 'All native dynamic and visual gates passed'


def provenance():
    base = NATIVE / 'blender/refined'
    catalog = read(ASSETS / 'catalog.json')
    require({r['id'] for r in catalog['designs']} == IDS, 'catalog roster')
    for row in catalog['designs']:
        slug = row['id']
        manifest = read(ASSETS / row['manifest'])
        require(manifest['source_sha256']['animated'] == digest(base / 'v4-motion/animated' / (slug + '.blend')), slug + ': atlas source mismatch')
        require(manifest['source_sha256']['static'] == digest(base / 'v4-corrected/designs' / (slug + '.blend')), slug + ': static source mismatch')
        require(manifest['interaction_motion']['release_sha256'] == digest(base / 'v4-release/animated' / (slug + '.blend')), slug + ': corrected source mismatch')
        require(all(digest(ASSETS / slug / p['file']) == p['sha256'] for p in manifest['pages']), slug + ': atlas hash')
    proof = base / 'v4-release' / 'render-provenance.json'
    require(proof.is_file(), 'corrected-release atlas render provenance not yet verified')
    data = read(proof)
    require(set(data) == IDS and all(v['equivalent'] for v in data.values()), 'render provenance not equivalent')
    return 'Nine atlas and corrected release source chains verified'


def performance(index):
    rows = report_rows(index, 'perf')
    roster(rows)
    failures=[]
    for r in rows:
        for key in ('rafIntervals','effectIntervals'):
            samples=r['probe'][key]
            require(len(samples)>=600, r['design'] + ': sustained ' + key)
            p95=sorted(samples)[math.ceil(len(samples)*.95)-1]
            if p95>16.7+1e-9:
                failures.append(f"{r['design']} {key}={p95:.3f}ms")
    require(not failures, '; '.join(failures))
    return 'Every design meets the strict 16.7ms p95 gate'


def delivery(index):
    log = (EVIDENCE / index['validation_log']).read_text()
    for marker in ('6 pass', '0 fail', 'ℹ fail 0', 'JavaScript syntax verified:',
                   'Unpacked extension verified:'):
        require(marker in log, 'validation evidence missing: ' + marker)
    paths = ['content.js', 'interaction-effects.js', 'sprite-renderer.js',
             'assets/designs-v4', 'manifest.json', 'options.html', 'options.js',
             'server/app.mjs', 'tests', 'scripts/pack-v4-interaction.py',
             'scripts/verify-unpacked.mjs', 'scripts/verify-v4-browser.mjs',
             'scripts/verify-v4-completion.py', 'mise.toml', 'docs/plans',
             'docs/2d-integration.md']
    for path in paths:
        tracked = subprocess.run(['git', 'ls-files', '--error-unmatch', path], cwd=ROOT,
                                 capture_output=True, text=True)
        require(tracked.returncode == 0, 'candidate path not tracked: ' + path)
    status = subprocess.check_output(['git', 'status', '--porcelain', '--', *paths],
                                     cwd=ROOT, text=True)
    require(not status.strip(), 'uncommitted candidate changes: ' + status.strip())
    return 'Committed candidate and test/lint/build evidence; no promotion authorization'


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--index',type=Path,default=EVIDENCE/'index.json')
    parser.add_argument('--output',type=Path)
    args=parser.parse_args()
    index=read(args.index)
    checks=[
        ('G1',source_protection),('G2',native_projection),
        ('G3',lambda: browser_contacts(report_rows(index,'full'),False)+'; '+browser_contacts(report_rows(index,'reduced'),True)),
        ('G4',lambda:materials(index)),('G5',lambda:integration(index)),
        ('G6',lambda:native_ground(index)),('G7',provenance),('G8',lambda:performance(index)),
        ('G9',lambda:delivery(index)),
    ]
    report={}
    for gate,check in checks:
        try:
            report[gate]={'pass':True,'detail':check()}
        except (AssertionError, OSError, KeyError, ValueError) as exc:
            report[gate]={'pass':False,'detail':str(exc)}
        print(gate, 'PASS' if report[gate]['pass'] else 'BLOCKED', report[gate]['detail'])
    if args.output:
        args.output.write_text(json.dumps(report,indent=2)+'\n')
    ready = all(r['pass'] for r in report.values())
    print('READY FOR USER PROMOTION REVIEW' if ready else 'RELEASE BLOCKED')
    return 0 if ready else 1


if __name__=='__main__':
    raise SystemExit(main())
