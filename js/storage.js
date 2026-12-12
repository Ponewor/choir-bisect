import { DEFAULT_VOICES, createVarslaviaSingers, generateId } from './models.js';

const STORAGE_KEY = 'chor_na_pol_v1';

export function createInitialState() {
  return {
    voices: DEFAULT_VOICES.map((v) => ({ ...v })),
    singers: createVarslaviaSingers(),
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
        ? parsed.voices.map((v, idx) => {
            const merged = {
              ...DEFAULT_VOICES[idx],
              ...v,
              id: DEFAULT_VOICES[idx].id,
            };
            // Migracja tymczasowych skrótów Bar/Bas z powrotem na B1/B2
            if (merged.id === 'b1' && merged.code === 'Bar') merged.code = 'B1';
            if (merged.id === 'b2' && merged.code === 'Bas') merged.code = 'B2';
            return merged;
          })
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
      app: 'halfslavia',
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

// --- Kodowanie / dekodowanie składu do linku (#sklad=...) ---

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function base64UrlToBytes(str) {
  const padded = str.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressBytes(bytes) {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function decompressBytes(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Koduje skład chóru (nazwy głosów + listę śpiewaków) do krótkiego parametru URL.
 */
export async function encodeRosterToShareParam(state) {
  const grouped = {};
  for (const v of state.voices) {
    const names = state.singers
      .filter((s) => s.voiceId === v.id)
      .map((s) => s.name.trim())
      .filter(Boolean);
    if (names.length > 0) {
      grouped[v.id] = names;
    }
  }

  const hasCustomVoices = state.voices.some((v, idx) => {
    const def = DEFAULT_VOICES[idx];
    return v.code !== def.code || v.name !== def.name;
  });

  const payload = { v: 1, s: grouped };
  if (hasCustomVoices) {
    payload.n = state.voices.map((v) => [v.id, v.code, v.name]);
  }

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));

  if (typeof CompressionStream === 'function') {
    try {
      const compressed = await compressBytes(jsonBytes);
      if (compressed.length < jsonBytes.length) {
        return `z.${bytesToBase64Url(compressed)}`;
      }
    } catch {
      // Fallback do wersji nieskompresowanej
    }
  }

  return `u.${bytesToBase64Url(jsonBytes)}`;
}

/**
 * Dekoduje parametr URL z #sklad=... do struktury { voices, singers }.
 */
export async function decodeRosterFromShareParam(param, currentVoices = DEFAULT_VOICES) {
  if (!param || typeof param !== 'string') {
    throw new Error('Pusty link ze składem.');
  }

  const dotIdx = param.indexOf('.');
  if (dotIdx === -1) {
    throw new Error('Nieprawidłowy format linku ze składem.');
  }

  const mode = param.slice(0, dotIdx);
  const encoded = param.slice(dotIdx + 1);
  const rawBytes = base64UrlToBytes(encoded);

  let jsonBytes;
  if (mode === 'z') {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Ta przeglądarka nie obsługuje rozpakowywania skompresowanych linków.');
    }
    jsonBytes = await decompressBytes(rawBytes);
  } else if (mode === 'u') {
    jsonBytes = rawBytes;
  } else {
    throw new Error('Nieznany format linku ze składem.');
  }

  const parsed = JSON.parse(new TextDecoder().decode(jsonBytes));
  if (!parsed || typeof parsed.s !== 'object' || parsed.s === null) {
    throw new Error('Link nie zawiera poprawnej listy chórzystów.');
  }

  const customVoiceMap = new Map();
  if (Array.isArray(parsed.n)) {
    for (const entry of parsed.n) {
      if (Array.isArray(entry) && entry.length >= 3) {
        customVoiceMap.set(entry[0], {
          code: String(entry[1]).trim().slice(0, 4),
          name: String(entry[2]).trim(),
        });
      }
    }
  }

  const voices = DEFAULT_VOICES.map((def, idx) => {
    const base = currentVoices[idx] || def;
    const custom = customVoiceMap.get(def.id);
    return {
      ...def,
      code: custom?.code || def.code,
      name: custom?.name || def.name,
      color: base.color || def.color,
    };
  });

  const singers = [];
  for (const voice of voices) {
    const names = parsed.s[voice.id];
    if (!Array.isArray(names)) continue;
    for (const rawName of names) {
      if (typeof rawName !== 'string' || !rawName.trim()) continue;
      singers.push({
        id: generateId('singer'),
        name: rawName.trim(),
        voiceId: voice.id,
      });
    }
  }

  return { voices, singers };
}
