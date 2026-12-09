import { DEFAULT_VOICES, generateId } from './models.js';

const STORAGE_KEY = 'chor_na_pol_v1';

export function createInitialState() {
  return {
    voices: DEFAULT_VOICES.map((v) => ({ ...v })),
    singers: [],
    absentIds: [],
    lastSplit: null,
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);

    const voices =
      Array.isArray(parsed.voices) && parsed.voices.length === 8
        ? parsed.voices.map((v, idx) => ({
            ...DEFAULT_VOICES[idx],
            ...v,
            id: DEFAULT_VOICES[idx].id,
          }))
        : DEFAULT_VOICES.map((v) => ({ ...v }));

    const validVoiceIds = new Set(voices.map((v) => v.id));
    const singers = Array.isArray(parsed.singers)
      ? parsed.singers
          .filter((s) => s && typeof s.name === 'string' && s.name.trim() && validVoiceIds.has(s.voiceId))
          .map((s) => ({
            id: typeof s.id === 'string' ? s.id : generateId('singer'),
            name: s.name.trim(),
            voiceId: s.voiceId,
          }))
      : [];

    const validSingerIds = new Set(singers.map((s) => s.id));
    const absentIds = Array.isArray(parsed.absentIds)
      ? parsed.absentIds.filter((id) => validSingerIds.has(id))
      : [];

    return {
      voices,
      singers,
      absentIds,
      lastSplit: parsed.lastSplit || null,
    };
  } catch {
    return createInitialState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Nie udało się zapisać stanu w localStorage:', err);
  }
}

export function exportRosterPayload(state) {
  return JSON.stringify(
    {
      app: 'chor-na-pol',
      version: 1,
      exportedAt: new Date().toISOString(),
      voices: state.voices.map(({ id, code, name }) => ({ id, code, name })),
      singers: state.singers.map(({ name, voiceId }) => ({ name, voiceId })),
    },
    null,
    2
  );
}

export function parseImportedRoster(jsonText, currentVoices) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || !Array.isArray(parsed.singers)) {
    throw new Error('Nieprawidłowy format pliku kopii zapasowej.');
  }

  const voices = currentVoices.map((v) => {
    const imported = Array.isArray(parsed.voices)
      ? parsed.voices.find((iv) => iv && iv.id === v.id)
      : null;
    return {
      ...v,
      name: imported && typeof imported.name === 'string' && imported.name.trim()
        ? imported.name.trim()
        : v.name,
      code: imported && typeof imported.code === 'string' && imported.code.trim()
        ? imported.code.trim().slice(0, 4)
        : v.code,
    };
  });

  const validVoiceIds = new Set(voices.map((v) => v.id));
  const singers = parsed.singers
    .filter((s) => s && typeof s.name === 'string' && s.name.trim() && validVoiceIds.has(s.voiceId))
    .map((s) => ({
      id: generateId('singer'),
      name: s.name.trim(),
      voiceId: s.voiceId,
    }));

  return { voices, singers };
}
