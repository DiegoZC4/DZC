"""Offline update fixture. Run under heavy-run when invoking the browser test."""
import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib

from build_offline import build
from build_snapshot import packed_anchors
from test_search import fixture


def verify(source, root):
    manifest = json.loads((root / 'manifest.json').read_bytes())
    def part(key):
        digest, count = manifest['parts'][key]
        contents = (root / (digest + '.bin')).read_bytes()
        assert len(contents) == count and hashlib.sha256(contents).hexdigest() == digest
        return contents
    docs = json.loads(gzip.decompress(part('catalog')))['docs']
    bodies = {k:part(k) for k in manifest['parts'] if k.startswith('t')}
    count = 0
    def integer(data):
        n = 0
        shift = 0
        for b in data:
            n += (b & 127) << shift
            if b < 128:
                return n
            shift += 7
        raise ValueError('short integer')
    with sqlite3.connect(source.resolve().as_uri() + '?mode=ro',uri=True) as db:
        rows = db.execute('SELECT key,text,anchors FROM records NOT INDEXED ORDER BY id')
        for doc, (key,text,packed) in zip(docs,rows,strict=True):
            start = doc['offset']
            body = gzip.decompress(bodies[doc['part']][start:start+doc['length']])
            size, = struct.unpack_from('<I',body)
            assert key == doc['key'] and text.encode() == body[4:4+size]
            data = iter(body[4+size:])
            at = ms = 0
            for char,seconds in json.loads(zlib.decompress(packed)):
                at += integer(data)
                delta = integer(data)
                if delta:
                    ms += delta - 1
                    time = ms / 1000
                else:
                    time, = struct.unpack('<d',bytes(next(data) for _ in range(8)))
                assert (at,time) == (char,seconds)
                count += 1
            assert next(data,None) is None
    assert count == manifest['anchors'] and len(docs) == manifest['documents']
    print('Matched',len(docs),'complete transcripts and',count,'original timestamps')


def snapshots(root):
    db = root / 'source.sqlite3'
    fixture(db)
    for revision in (1,2):
        with sqlite3.connect(db) as conn:
            if revision == 2:
                conn.execute("UPDATE records SET text=replace(text,'Quantum','Particle') WHERE id=4")
                conn.execute("""INSERT INTO records SELECT 5,'youtube:new',corpus,channel,source_channel,
                    'Added lecture','added lecture','Brand new telescope',url,platform,?,transcript_origin
                    FROM records WHERE id=4""", (packed_anchors([(0,0),(10,12.99999)],19)[0],))
            info = {'records':revision+3, 'built_at':f'2026-11-0{revision}T00:00:00Z'}
            conn.execute('UPDATE metadata SET value=? WHERE key=?',
                         (json.dumps(dict(info,timestamp_anchors=2*info['records'])), 'manifest'))
        with sqlite3.connect(db) as conn:
            build(conn,dict(snapshot=info,groups=[],unique_interviews=info['records']),root / str(revision))


class OfflineTests(unittest.TestCase):
    def test_only_changed_bodies(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            snapshots(root)
            parts = [json.loads((root / i / 'manifest.json').read_text())['parts'] for i in ('1','2')]
            self.assertEqual(sum(key.startswith('t') and parts[1].get(key)==val
                                 for key,val in parts[0].items()),3)
            self.assertNotEqual(parts[0]['catalog'],parts[1]['catalog'])


if __name__ == '__main__':
    if len(sys.argv) == 3:
        verify(Path(sys.argv[1]),Path(sys.argv[2]))
        sys.exit(0)
    with tempfile.TemporaryDirectory() as folder:
        snapshots(Path(folder))
        subprocess.run(['node',str(Path(__file__).with_name('test_offline.cjs')),folder],check=True)
