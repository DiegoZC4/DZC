<?php
declare(strict_types=1);

// Called only after the existing release gate selected a permitted packet.
// Preserve the original packet's word IDs, reference indices and audio clock.
function readingSlice(string $json, mixed $chapter, bool $groupedRefs): string {
    if (!is_string($chapter) || !preg_match('/^[1-9][0-9]{0,3}$/D', $chapter)) {
        http_response_code(404);
        exit;
    }
    $packet = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
    $key = 'section-'.$chapter;
    $html = $packet['html'];
    $pos = strpos($html, '<h2 id="'.$key.'"');
    if ($pos === false) {
        http_response_code(404);
        exit;
    }
    $end = strpos($html, '<h2 id="section-', $pos+1);
    $part = substr($html, $pos, ($end === false ? strlen($html) : $end)-$pos);
    $packet['html'] = $part;
    preg_match_all('/ data-w="(\d+)"/', $part, $ids);
    $words = array_fill_keys($ids[1], true);
    $packet['timings'] = array_values(array_filter($packet['timings'],
        static fn($cue) => isset($words[$cue[0]])));
    if (!$groupedRefs) {
        $packet['referenceOccurrences'] = array_values(array_filter($packet['referenceOccurrences'],
            static fn($occ) => $occ['sectionId'] === $key));
        $notes = array_fill_keys(array_column($packet['referenceOccurrences'], 'referenceId'), true);
        $packet['references'] = array_values(array_filter($packet['references'],
            static fn($note) => isset($notes[$note['id']])));
    }
    return json_encode($packet, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
}
