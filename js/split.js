import { VOICE_PAIRS } from './models.js';

/**
 * Bezpieczny generator liczb losowych [0, 1).
 * Używa crypto.getRandomValues jeśli dostępne.
 */
export function defaultRng() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  }
  return Math.random();
}

/**
 * Tasowanie Fisher-Yates (nie modyfikuje tablicy wejściowej).
 */
export function shuffle(items, rng = defaultRng) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Losowo dzieli obecnych chórzystów na dwie możliwie równe grupy (A i B)
 * w obrębie każdego z 8 głosów (SSAATTBB).
 *
 * Gwarancje algorytmu:
 * 1. Dla każdego pojedynczego głosu: |A[v] - B[v]| <= 1
 * 2. Dla każdej pary głosów (S1+S2, A1+A2, T1+T2, B1+B2): |A[para] - B[para]| <= 1
 * 3. Dla całego chóru: |A_total - B_total| <= 1
 * 4. Wszystkie przydziały (w tym "nadmiarowe" osoby przy nieparzystej liczbie) są losowe i nieobciążone.
 *
 * @param {Array<{id: string, name: string, voiceId: string}>} singers
 * @param {Array<{id: string, code: string, name: string}>} voices
 * @param {Set<string>|Array<string>} absentIds
 * @param {() => number} [rng]
 */
export function splitChoir(singers, voices, absentIds = new Set(), rng = defaultRng) {
  const absentSet = absentIds instanceof Set ? absentIds : new Set(absentIds);

  const byVoice = new Map();
  for (const voice of voices) {
    byVoice.set(voice.id, []);
  }

  for (const singer of singers) {
    if (absentSet.has(singer.id)) continue;
    if (byVoice.has(singer.voiceId)) {
      byVoice.get(singer.voiceId).push(singer);
    }
  }

  const groupA = {};
  const groupB = {};
  const remainders = new Map();

  let totalA = 0;
  let totalB = 0;

  // Krok 1: W każdym głosie przetasuj obecnych i rozdziel równe połówki.
  for (const voice of voices) {
    const present = shuffle(byVoice.get(voice.id) || [], rng);
    const half = Math.floor(present.length / 2);

    groupA[voice.id] = present.slice(0, half);
    groupB[voice.id] = present.slice(half, half * 2);
    totalA += half;
    totalB += half;

    if (present.length % 2 === 1) {
      remainders.set(voice.id, present[present.length - 1]);
    }
  }

  // Krok 2: Przydziel osoby "nieparzyste" parami głosów w losowej kolejności,
  // dbając o równowagę zarówno w rodzinach (S, A, T, B), jak i w sumie A vs B.
  const voiceIdsInOrder = new Set(voices.map((v) => v.id));
  const pairs = VOICE_PAIRS.filter(([v1, v2]) => voiceIdsInOrder.has(v1) && voiceIdsInOrder.has(v2));

  // Obsługa ewentualnych głosów spoza standardowych par
  const pairedIds = new Set(pairs.flat());
  const unpairedIds = voices.map((v) => v.id).filter((id) => !pairedIds.has(id));

  const shuffledPairs = shuffle(pairs, rng);

  for (const [v1, v2] of shuffledPairs) {
    const r1 = remainders.get(v1);
    const r2 = remainders.get(v2);

    if (r1 && r2) {
      // Oba głosy w parze mają nieparzystą liczbę osób -> jeden do A, drugi do B (losowo 50/50).
      if (rng() < 0.5) {
        groupA[v1].push(r1);
        groupB[v2].push(r2);
      } else {
        groupB[v1].push(r1);
        groupA[v2].push(r2);
      }
      totalA += 1;
      totalB += 1;
    } else if (r1 || r2) {
      const targetVoice = r1 ? v1 : v2;
      const singer = r1 || r2;
      const sendToA = totalA < totalB ? true : totalB < totalA ? false : rng() < 0.5;
      if (sendToA) {
        groupA[targetVoice].push(singer);
        totalA += 1;
      } else {
        groupB[targetVoice].push(singer);
        totalB += 1;
      }
    }
  }

  for (const voiceId of shuffle(unpairedIds, rng)) {
    const singer = remainders.get(voiceId);
    if (!singer) continue;
    const sendToA = totalA < totalB ? true : totalB < totalA ? false : rng() < 0.5;
    if (sendToA) {
      groupA[voiceId].push(singer);
      totalA += 1;
    } else {
      groupB[voiceId].push(singer);
      totalB += 1;
    }
  }

  // Posortuj alfabetycznie wewnątrz każdego głosu dla czytelności na próbie
  const sortByName = (a, b) => a.name.localeCompare(b.name, 'pl');
  for (const voice of voices) {
    groupA[voice.id].sort(sortByName);
    groupB[voice.id].sort(sortByName);
  }

  return {
    groupA,
    groupB,
    totalA,
    totalB,
    totalPresent: totalA + totalB,
    timestamp: Date.now(),
  };
}

/**
 * Przenosi jednego chórzystę między Grupą A i Grupą B (ręczna korekta po losowaniu).
 */
export function moveSingerBetweenGroups(splitResult, voiceId, singerId) {
  if (!splitResult) return splitResult;

  const listA = (splitResult.groupA[voiceId] || []).slice();
  const listB = (splitResult.groupB[voiceId] || []).slice();
  const sortByName = (a, b) => a.name.localeCompare(b.name, 'pl');

  const idxA = listA.findIndex((s) => s.id === singerId);
  if (idxA !== -1) {
    const [singer] = listA.splice(idxA, 1);
    listB.push(singer);
    listB.sort(sortByName);
    return {
      ...splitResult,
      groupA: { ...splitResult.groupA, [voiceId]: listA },
      groupB: { ...splitResult.groupB, [voiceId]: listB },
      totalA: splitResult.totalA - 1,
      totalB: splitResult.totalB + 1,
    };
  }

  const idxB = listB.findIndex((s) => s.id === singerId);
  if (idxB !== -1) {
    const [singer] = listB.splice(idxB, 1);
    listA.push(singer);
    listA.sort(sortByName);
    return {
      ...splitResult,
      groupA: { ...splitResult.groupA, [voiceId]: listA },
      groupB: { ...splitResult.groupB, [voiceId]: listB },
      totalA: splitResult.totalA + 1,
      totalB: splitResult.totalB - 1,
    };
  }

  return splitResult;
}

/**
 * Formatuje wynik podziału do czytelnej wiadomości tekstowej (np. na WhatsApp / Messenger).
 */
export function formatSplitAsText(splitResult, voices) {
  if (!splitResult) return '';

  const dateStr = new Date(splitResult.timestamp).toLocaleDateString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const formatGroup = (label, groupMap, total) => {
    const lines = [`=== ${label} (${total} os.) ===`];
    for (const voice of voices) {
      const members = groupMap[voice.id] || [];
      if (members.length === 0) continue;
      lines.push(`${voice.name} (${members.length}): ${members.map((m) => m.name).join(', ')}`);
    }
    return lines.join('\n');
  };

  return [
    `Podział chóru — próba ${dateStr}`,
    '',
    formatGroup('GRUPA A', splitResult.groupA, splitResult.totalA),
    '',
    formatGroup('GRUPA B', splitResult.groupB, splitResult.totalB),
  ].join('\n');
}
