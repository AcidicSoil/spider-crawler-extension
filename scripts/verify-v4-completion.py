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
RELEASE = NATIVE / 'blender/refined/v4-release'
R2 = RELEASE / 'r2'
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
    rows = []
    for name in names:
        report = read(EVIDENCE / name / 'report.json')
        expected = candidate_hashes()
        require(report.get('candidate') == expected, f'{key}: stale or unbound browser evidence {name}')
        rows.extend(report['rows'])
    return rows


def candidate_hashes():
    files = ['content.js', 'sprite-renderer.js', 'interaction-effects.js', 'manifest.json',
             'background.js', 'shared.js', 'server/app.mjs', 'assets/designs-v4/catalog.json']
    files += [f'assets/designs-v4/{slug}/{file}' for slug in IDS for file in ('manifest.json','atlas-0.png')]
    return {file: digest(ROOT / file) for file in sorted(files)}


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
    result = subprocess.run(['python3', 'scripts/pack-v4-interaction.py', '--evidence',
                             str(R2 / 'contact-projection'), '--check'],
                            cwd=ROOT, capture_output=True, text=True)
    require(result.returncode == 0, result.stderr or result.stdout)
    for slug in sorted(IDS):
        data = read(R2 / 'contact-projection' / f'{slug}.json')
        require(data['same_master'] and data['runtime'] == data['release'],
                slug + ': runtime and release differ')
        require(data['runtime']['sha256'] == digest(R2 / 'animated' / f'{slug}.blend'),
                slug + ': stale projection')
        for clip, count in [('Inspect',13),('Collect',27),('Reject/Wrap',32)]:
            frames = data['runtime']['clips'][clip]
            require(len(frames)==count, slug + ': incomplete native frames')
            require(all(len(f['legs'])==8 and all(math.isfinite(n) for a in f['anchors'].values() for n in a)
                        for f in frames), slug + ': invalid native coordinates')
    return 'Nine exact R2 native sources; packed contact projections verified'


def browser_contacts(rows, reduced):
    roster(rows)
    count = 0
    gap = 0.
    residual = 0.
    for row in rows:
        manifest=read(ASSETS/row['design']/'manifest.json')
        require(row['probe'].get('source')==manifest['source_sha256'],row['design']+': live source mismatch')
        actions = row['probe']['actions']
        require(len(actions) == 4 and len(row['db']) == 4, row['design'] + ': wrong action count')
        require(row['unchanged'] and row['stopped'], row['design'] + ': host cleanup')
        require({a['material'] for a in actions.values()} == MATERIALS, row['design'] + ': material coverage')
        for href, action in actions.items():
            require(action['contacts'] == 1 and action['gap'] <= 3, href + ': contact gap/count')
            require(action['reduced'] == reduced and not action['changed'], href + ': motion/host state')
            require('contact' in action['phases'] and 'settle' in action['phases'] and action.get('terminal')=='settled', href + ': phase coverage')
            require(sum(a['href'] == href and a['kind'] == action['kind'] for a in row['db']) == 1, href + ': DB record')
            require(bool(action['motion']), href + ': no native pose')
            part = 'stinger' if row['design']=='scorpio-7' and action['kind']=='wrap' and not reduced else 'front'
            require(action.get('part')==part and action.get('vertexGap',math.inf)<=1e-6,
                    href + ': contact does not match rendered vertex')
            if not reduced:
                require(action['motion']['root'][0] > 0, href + ': no body reach')
                require('anticipation' in action['phases'], href + ': no anticipation')
            else:
                require(action['motion']['root'] == [0,0], href + ': reduced-motion pose moved')
            count += 1
            gap = max(gap, action['gap'])
        residual = max(residual, row['probe']['worstResidual'])
    require(all(r['probe']['segments']>0 for r in rows), 'no measured segment coverage')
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
    poses=0
    for slug in sorted(IDS):
        path = R2 / 'dynamic-ground' / f'{slug}.json'
        data = read(path)
        source = digest(R2 / 'animated' / f'{slug}.blend')
        require(data['sha256'] == source, slug + ': stale native audit')
        require(data['parent_sha256']==digest(RELEASE/'animated'/f'{slug}.blend'),slug+': parent changed')
        require(data['sample_hz']>=48, slug + ': incomplete sampling')
        require(all(c['ground_failed_frames'] == 0 for c in data['clips'].values()), slug + ': grounding failure')
        require(all(not c['collision_pairs'] for c in data['clips'].values()), slug + ': unresolved major-part intersections')
        poses+=sum(c['samples'] for c in data['clips'].values())
        qa=read(R2/'native-review'/slug/'mesh-qa.json')
        require(qa['source_sha256']==source and qa['pass'] and not qa['errors'] and not qa['warnings'],slug+': mesh QA')
        review=read(R2/'native-review'/slug/'review.json')
        require(review['source_sha256']==source and set(review['frames'])==set(data['changed_clips']),slug+': stale visual review')
        for clip,frames in review['frames'].items():
            folder=R2/'native-review'/slug/clip.lower().replace('/','-').replace(' ','-')
            require(all((folder/f'{i:03}.png').is_file() for i in frames),slug+': missing review frames')
        if slug=='scorpio-7':
            for motion in data['stinger_motion'].values():
                require(motion['peak'][0]>1 and math.dist(motion['rest'],motion['end'])<.0005, 'native stinger did not strike forward')
    require(poses>=4650,'incomplete native samples')
    require(index.get('native_visual_acceptance'), f'{poses} sampled poses and all mesh QA pass; continuous visual/engine acceptance outstanding')
    full=report_rows(index,'full')
    scorpio=next(r for r in full if r['design']=='scorpio-7')
    wraps=[a for a in scorpio['probe']['actions'].values() if a['kind']=='wrap']
    require(len(wraps)==2 and all(a.get('part')=='stinger' and a.get('vertexGap',math.inf)<=1e-6 and a['contacts']==1 for a in wraps),'forward SCORPIO browser stinger contact unverified')
    return f'{poses} sampled native poses; mesh QA and visual review passed'


def provenance():
    catalog = read(ASSETS / 'catalog.json')
    proof=read(R2/'render-provenance.json')
    require({r['id'] for r in catalog['designs']} == IDS and set(proof)==IDS, 'catalog roster')
    for row in catalog['designs']:
        slug = row['id']
        path=ASSETS/row['manifest']
        manifest = read(path)
        p=proof[slug]
        source=digest(R2/'animated'/f'{slug}.blend')
        static=digest(RELEASE/'designs'/f'{slug}.blend')
        require(manifest['source_sha256']=={'animated':source,'static':static},slug+': source mismatch')
        require(p['animated_sha256']==source and p['static_sha256']==static,slug+': provenance source mismatch')
        require(manifest['interaction_motion']['release_sha256']==source,slug+': runtime/release mismatch')
        require(p['packed_manifest_sha256']==digest(path),slug+': manifest hash')
        require(p['render_manifest_sha256']==digest(R2/'projection/samples'/slug/'manifest.json'),slug+': render source')
        require(p['layer_manifest_sha256']==digest(R2/'projection/export-layers'/slug/'layers.json'),slug+': layer source')
        require(p['contact_sha256']==digest(R2/'contact-projection'/f'{slug}.json'),slug+': contact source')
        require(all(digest(ASSETS/slug/page['file'])==page['sha256']==p['atlas_sha256'][page['file']]
                    for page in manifest['pages']),slug+': atlas hash')
        qa=read(R2/'projection-qa'/f'{slug}.json')
        require(qa['source_sha256']==source and qa['max_pose_rescale']<=.05+1e-9,slug+': native segment stretch')
    return 'Nine R2 atlas, render, contact and exact native master chains verified'


def performance(index):
    rows = report_rows(index, 'perf')
    roster(rows)
    failures=[]
    browser_contacts(report_rows(index,'full'),False)
    for r in rows:
        manifest=read(ASSETS/r['design']/'manifest.json')
        require(r['probe'].get('source')==manifest['source_sha256'],r['design']+': live source mismatch')
        for key in ('rafIntervals','effectIntervals'):
            samples=r['probe'][key]
            require(len(samples)>=600, r['design'] + ': sustained ' + key)
            p95=sorted(samples)[math.ceil(len(samples)*.95)-1]
            if p95>16.7+1e-9:
                failures.append(f"{r['design']} {key}={p95:.3f}ms")
    baseline=read(EVIDENCE/index['inactive_baseline'])
    require(len(baseline['values'])>=600 and not baseline['active'] and not baseline['hidden'], 'invalid inactive baseline')
    inactive=sorted(baseline['values'])[math.ceil(len(baseline['values'])*.95)-1]
    require(not failures, '; '.join(failures)+f'; inactive baseline={inactive:.3f}ms')
    return 'Every design meets the strict 16.7ms p95 gate'


def delivery(index):
    require(index.get('validation_candidate')==candidate_hashes(),'validation not bound to candidate')
    log = (EVIDENCE / index['validation_log']).read_text()
    for marker in ('6 pass', '0 fail', 'ℹ fail 0', 'JavaScript syntax verified:',
                   'Unpacked extension verified:'):
        require(marker in log, 'validation evidence missing: ' + marker)
    paths = ['content.js', 'interaction-effects.js', 'sprite-renderer.js',
             'assets/designs-v4', 'manifest.json', 'options.html', 'options.js',
             'server/app.mjs', 'tests', 'scripts/pack-v4-interaction.py',
             'scripts/verify-unpacked.mjs', 'scripts/verify-v4-browser.mjs', 'scripts/verify-v4-baseline.mjs',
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
