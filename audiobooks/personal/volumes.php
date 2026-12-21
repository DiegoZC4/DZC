<?php
declare(strict_types=1);

// Virtual books are views of one already published, hash-checked recording.
// Do not turn an arbitrary slug or chapter number into a filesystem path.
const DOSTOYEVSKY_COLLECTION = 'lib-9f25e4bbf975';
const DOSTOYEVSKY_MANIFEST = '23bae2bffa1607b06ba941938e084c3778fc6234ea7143c6b2bea72816ee4a1f';
const DOSTOYEVSKY_STARTS = [
    2,100,232,339,357,407,425,467,489,512,559,578,593,603,616,
    669,676,679,684,694,697,700,702,704,710,713,714,718,723,724,726,728,739,
    746,758,846,847
];

function collectionVolume(string $slug): ?array {
    if (!preg_match('/^lib-9f25e4bbf([0-9]{3})$/D', $slug, $m)) return null;
    $start = (int)$m[1];
    $pos = array_search($start, DOSTOYEVSKY_STARTS, true);
    if ($pos === false) return null;
    // Exclude the two intervening category announcements and end credits.
    $end = [616=>668,739=>745][$start] ?? DOSTOYEVSKY_STARTS[$pos+1] ?? 851;
    return [$slug, $start, $end];
}

function volumeManifest(array $book, array $volume): array {
    [$id, $first, $end] = $volume;
    $offset = $book['weeks'][$first]['offsetMs'];
    $duration = ($book['weeks'][$end]['offsetMs'] - $offset)/1000;
    $parts = array_slice($book['weeks'], $first, $end-$first);
    $prefix = explode(':', $parts[0]['chapters'][0]['label'], 2)[0];
    $title = str_replace('Unpleasent', 'Unpleasant', $prefix);
    foreach ($parts as $i=>&$part) {
        $part['offsetMs'] -= $offset;
        $label = $part['chapters'][0]['label'];
        $short = str_starts_with($label, $prefix.': ') ? substr($label, strlen($prefix)+2) : $title;
        $part['chapters'][0] = ['id'=>'section-'.($i+1), 'label'=>$short, 'start'=>$part['offsetMs']/1000];
    }
    unset($part);
    $book['title'] = $title;
    if ($first===847) $book['authors']='Virginia Woolf';
    $book['edition'] = $id.'-complete-v1';
    $book['weeks'] = $parts;
    $book['volumeStartMs'] = $offset;
    $book['words'] = array_sum(array_column($parts, 'words'));
    $book['timed'] = array_sum(array_column($parts, 'timed'));
    $book['coverage'] = round(100*$book['timed']/$book['words'], 2);
    $book['audio']['opus']['duration'] = $book['duration'] = $duration;
    return $book;
}
