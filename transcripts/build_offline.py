"""Pack a read-only publication snapshot for resumable, indexed offline search."""
import argparse
from collections import defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import struct
import unicodedata
import zlib


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()


def compress(data):
    return gzip.compress(data, compresslevel=6, mtime=0)


def varint(out, n):
    if n < 0:
        raise ValueError('Descending character offset or document id')
    while n >= 128:
        out.append((n & 127) | 128)
        n >>= 7
    out.append(n)


def pack_body(text, anchors):
    raw = text.encode()
    payload = bytearray(struct.pack('<I', len(raw)))
    payload.extend(raw)
    char = ms = 0
    for at, seconds in anchors:
        if at > len(text) or seconds < 0:
            raise ValueError('Invalid source anchor')
        varint(payload, at - char)
        t = round(seconds * 1000)
        # A zero escape preserves sub-ms times and backwards source corrections.
        if t < ms or t / 1000 != seconds:
            payload.append(0)
            payload.extend(struct.pack('<d', seconds))
        else:
            varint(payload, t - ms + 1)
            ms = t
        char = at
    return compress(payload)


def tokens(text):
    value = unicodedata.normalize('NFKD', text)
    if not value.isascii():
        value = ''.join(c for c in value if not unicodedata.category(c).startswith('M'))
    return set(re.findall(r'[^\W_]+', value.lower()))


def build(db, groups, out):
    if Path(__file__).resolve().parents[1] in out.resolve().parents:
        raise ValueError('Choose a private output outside the website tree')
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA query_only=ON')
    db.execute('BEGIN')
    meta = json.loads(db.execute("SELECT value FROM metadata WHERE key='manifest'").fetchone()[0])
    if groups['snapshot'] != {k: meta[k] for k in ('built_at', 'records')}:
        raise ValueError('Interview groups do not match this snapshot')
    out.mkdir(parents=True, exist_ok=False)
    parts = {}

    def part(name, data):
        digest = hashlib.sha256(data).hexdigest()
        (out / (digest + '.bin')).write_bytes(data)
        parts[name] = [digest, len(data)]

    docs, buckets, postings, previous = [], defaultdict(list), {}, {}
    total_anchors = 0
    query = ('SELECT key,corpus,channel,source_channel,title,url,platform,transcript_origin,'
             'text,anchors FROM records NOT INDEXED ORDER BY id')
    for n, row in enumerate(db.execute(query)):
        fields = dict(row)
        text = fields.pop('text')
        anchors = json.loads(zlib.decompress(fields.pop('anchors')))
        total_anchors += len(anchors)
        listing = fields['transcript_origin'] in {
            'jonathan-blow': {'Source link','Silent recording','No speech detected','Title only'},
            'caveh-zahedi': {'Source link','Title only'},
        }.get(fields['corpus'], ())
        if not anchors or (not text and not listing):
            raise ValueError('Empty document or timestamp map')
        bucket = 't%d' % (zlib.crc32(fields['key'].encode()) % 256)
        fields['part'] = bucket
        docs.append(fields)
        buckets[bucket].append((fields['key'], n, pack_body(text, anchors)))
        for word in tokens(text):
            if word not in postings:
                postings[word] = bytearray()
            varint(postings[word], n - previous.get(word, 0))
            previous[word] = n
    if len(docs) != meta['records'] or total_anchors != meta['timestamp_anchors']:
        raise ValueError('Incomplete export')
    # Stable buckets prevent an insertion from shifting all subsequent body bytes.
    for bucket, items in buckets.items():
        payload = bytearray()
        for _, n, data in sorted(items):
            docs[n].update(offset=len(payload), length=len(data))
            payload.extend(data)
        part(bucket, payload)
    sections = defaultdict(bytearray)
    for word in sorted(postings):
        key = word.encode()
        listing = postings[word]
        section = sections['i%d' % (ord(word[0]) % 64)]
        varint(section, len(key))
        section.extend(key)
        varint(section, len(listing))
        section.extend(listing)
    for name, data in sections.items():
        part(name, compress(data))
    channels = [dict(row) for row in db.execute(
        'SELECT channel,category,corpus,video_count FROM channels ORDER BY channel COLLATE NOCASE')]
    part('catalog', compress(encode(dict(
        docs=docs, channels=channels, groups=groups['groups'], manifest=meta,
        stats=dict(videos=len(docs), channels=len(channels), unique_interviews=groups['unique_interviews'])))))
    totals = {typ: sum(size for name, (_, size) in parts.items() if name.startswith(prefix))
              for typ, prefix in [('bodies_with_anchors', 't'), ('catalog', 'c'), ('index', 'i')]}
    manifest = dict(version=1, built=meta['built_at'], documents=len(docs), anchors=total_anchors,
                    bytes=sum(totals.values()), parts=parts)
    (out / 'manifest.json').write_bytes(encode(manifest))
    print(json.dumps(dict(totals, bytes=manifest['bytes'], documents=len(docs),
                          anchors=total_anchors, files=len(parts)), sort_keys=True))
    return manifest


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('database', type=Path)
    ap.add_argument('out', type=Path)
    ap.add_argument('--groups', type=Path, default=Path(__file__).with_name('interviews.json'))
    args = ap.parse_args()
    with sqlite3.connect(args.database.resolve().as_uri() + '?mode=ro', uri=True) as conn:
        build(conn, json.loads(args.groups.read_text()), args.out)
