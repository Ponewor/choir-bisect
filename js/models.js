/**
 * Domyślna konfiguracja 8 głosów chóralnych (SSAATTBB) oraz dane przykładowe.
 */

export const DEFAULT_VOICES = [
  { id: 's1', code: 'S1', name: 'Sopran 1', family: 'S', color: '#BE3E62' },
  { id: 's2', code: 'S2', name: 'Sopran 2', family: 'S', color: '#D85C7E' },
  { id: 'a1', code: 'A1', name: 'Alt 1',    family: 'A', color: '#C26D2D' },
  { id: 'a2', code: 'A2', name: 'Alt 2',    family: 'A', color: '#D98845' },
  { id: 't1', code: 'T1', name: 'Tenor 1',  family: 'T', color: '#2B6E7D' },
  { id: 't2', code: 'T2', name: 'Tenor 2',  family: 'T', color: '#3F8B9C' },
  { id: 'b1', code: 'Bar', name: 'Baryton', family: 'B', color: '#3B4C8A' },
  { id: 'b2', code: 'Bas', name: 'Bas',     family: 'B', color: '#5264A8' },
];

export const VOICE_PAIRS = [
  ['s1', 's2'],
  ['a1', 'a2'],
  ['t1', 't2'],
  ['b1', 'b2'],
];

export function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Domyślny skład chóru Varslavia (41 osób, zanonimizowane nazwiska).
 */
export function createVarslaviaSingers() {
  const varslaviaByVoice = {
    s1: ['Ksenia K.', 'Martyna P.', 'Martyna K.', 'Julia B.', 'Lucyna D.'],
    s2: ['Anna Wawre.', 'Ewa R.', 'Justyna G.', 'Anna Wawro.', 'Marta H.', 'Julia M.', 'Lena S.'],
    a1: ['Marysia B.', 'Kateryna K.', 'Dominika B.', 'Liubou D.', 'Oleksandra V.', 'Angelika P.', 'Magdalena N.-P.'],
    a2: ['Wiktoria S.', 'Anna P.', 'Marta W.', 'Katarzyna B.', 'Ania W.', 'Justyna N.'],
    t1: ['Mateusz S.', 'Daniel L.', 'Jan D.'],
    t2: ['Stas E.', 'Robert H.', 'Franek S.'],
    b1: ['Andrzej T.', 'Tymofyi K.', 'Mateusz N.', 'Paweł K.', 'Mariusz I.'],
    b2: ['Tomasz K.', 'Tomasz M.', 'Piotr P.', 'Marcin M.', 'Rafał W.'],
  };

  const singers = [];
  for (const [voiceId, names] of Object.entries(varslaviaByVoice)) {
    for (const name of names) {
      singers.push({
        id: generateId('singer'),
        name,
        voiceId,
      });
    }
  }
  return singers;
}

/**
 * Przykładowy 32-osobowy chór (po 4 osoby w każdym z 8 głosów) do testów algorytmu.
 */
export function createSampleSingers() {
  const sampleByVoice = {
    s1: ['Anna Kowalska', 'Zofia Nowak', 'Maja Wiśniewska', 'Julia Wójcik'],
    s2: ['Karolina Kamińska', 'Alicja Lewandowska', 'Natalia Zielińska', 'Wiktoria Szymańska'],
    a1: ['Magdalena Woźniak', 'Katarzyna Dąbrowska', 'Aleksandra Kozłowska', 'Paulina Jankowska'],
    a2: ['Agnieszka Mazur', 'Joanna Kwiatkowska', 'Marta Krawczyk', 'Ewa Piotrowska'],
    t1: ['Jan Grabowski', 'Piotr Nowakowski', 'Michał Pawłowski', 'Tomasz Michalski'],
    t2: ['Krzysztof Król', 'Jakub Wieczorek', 'Mateusz Jabłoński', 'Paweł Wróbel'],
    b1: ['Marcin Adamczyk', 'Łukasz Dudek', 'Adam Zając', 'Marek Olszewski'],
    b2: ['Grzegorz Stępień', 'Wojciech Malinowski', 'Bartosz Jaworski', 'Dawid Górski'],
  };

  const singers = [];
  for (const [voiceId, names] of Object.entries(sampleByVoice)) {
    for (const name of names) {
      singers.push({
        id: generateId('singer'),
        name,
        voiceId,
      });
    }
  }
  return singers;
}
