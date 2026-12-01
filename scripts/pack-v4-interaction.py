"""Attach native projection samples to the existing hashed V4 atlas manifests."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT.parent / 'spider-crawler-blender/blender/refined/v4-release/contact-projection'


def pack(manifest, evidence):
    native = evidence['runtime']
    assert native['sha256'] == manifest['source_sha256']['animated']
    assert evidence['max_xy_delta'] < .0005
    ppu = manifest['projection']['pixels_per_unit']

    def xy(point):
        return [round(n * ppu, 6) for n in point]

    clips = {}
    for kind, clip in [('bite', 'Collect'), ('wrap', 'Reject/Wrap')]:
        frames = native['clips'][clip]
        clips[kind] = [
            {'root': xy(f['root']), 'front': xy(f['anchors']['front']),
             'rear': xy(f['anchors']['rear']),
             'legs': {k: {name: xy(p) for name, p in leg.items()}
                      for k, leg in f['legs'].items()}}
            for f in frames
        ]
    motion = {'version': 1, 'release_sha256': evidence['release']['sha256'],
              'anchors': native['anchors'], 'clips': clips}
    if evidence.get('same_master') and manifest['id'] == 'scorpio-7':
        motion['contact_parts'] = {'bite': 'front', 'wrap': 'stinger'}
    if manifest['id'] == 'scorpio-7':
        motion['appendages'] = {}
        for kind, claw, tail in [('bite', 'Claws', 'Stinger'), ('wrap', 'Claws', 'Tail Strike')]:
            front = native['clips'][claw]
            rear = native['clips'][tail]
            motion['appendages'][kind] = [
                {'claws': manifest['appendage_clips']['claws'][claw]['frames'][i if kind == 'bite' else 0],
                 'tail': manifest['appendage_clips']['tail'][tail]['frames'][i if kind == 'wrap' else 0],
                 'front': xy(front[i * 4 if kind == 'bite' else 0]['anchors']['front']),
                 'stinger': xy(rear[i * 4 if kind == 'wrap' else 0]['anchors']['stinger'])}
                for i in range(12)
            ]
    return motion


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--evidence', type=Path, default=DEFAULT)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    catalog = ROOT / 'assets/designs-v4'
    for entry in json.loads((catalog / 'catalog.json').read_text())['designs']:
        path = catalog / entry['manifest']
        manifest = json.loads(path.read_text())
        evidence = json.loads((args.evidence / (entry['id'] + '.json')).read_text())
        motion = pack(manifest, evidence)
        if args.check:
            assert manifest.get('interaction_motion') == motion, path
        elif manifest.get('interaction_motion') != motion:
            manifest['interaction_motion'] = motion
            path.write_text(json.dumps(manifest, indent=2) + '\n')
        print(entry['id'], 'verified' if args.check else 'packed')


if __name__ == '__main__':
    main()
