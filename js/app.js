import { DEFAULT_VOICES, createVarslaviaSingers, generateId } from './models.js';
import { splitChoir, moveSingerBetweenGroups, formatSplitAsText } from './split.js';
import {
  loadState,
  saveState,
  exportRosterPayload,
  parseImportedRoster,
  encodeRosterToShareParam,
  decodeRosterFromShareParam,
} from './storage.js';

// Stan aplikacji
let state = loadState();
let activeTab = 'attendance'; // 'attendance' | 'split' | 'roster'
let splitViewMode = 'both';   // 'both' | 'A' | 'B'
let searchQuery = '';
let selectedVoiceFilter = 'all';
let toastTimer = null;

// Elementy DOM
const mainEl = document.getElementById('main-content');
const stickyCtaEl = document.getElementById('sticky-cta');
const headerStatEl = document.getElementById('header-stat');
const modalBackdropEl = document.getElementById('modal-backdrop');
const modalSheetEl = document.getElementById('modal-sheet');
const toastEl = document.getElementById('toast');
const importFileInput = document.getElementById('import-file-input');
const navButtons = document.querySelectorAll('.nav-btn');

// Pomocnicze
function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('visible');
  }, 2400);
}

function persist() {
  saveState(state);
}

function getAbsentSet() {
  return new Set(state.absentIds);
}

function getPresentCount() {
  const absent = getAbsentSet();
  return state.singers.filter((s) => !absent.has(s.id)).length;
}

function getSingersByVoice(voiceId) {
  return state.singers
    .filter((s) => s.voiceId === voiceId)
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}

// Nawigacja
function setTab(tab) {
  activeTab = tab;
  navButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => setTab(btn.dataset.tab));
});

// Akcje domenowe
function toggleAbsent(singerId) {
  const set = getAbsentSet();
  if (set.has(singerId)) {
    set.delete(singerId);
  } else {
    set.add(singerId);
  }
  state.absentIds = Array.from(set);
  persist();
  render();
}

function markAllPresent() {
  state.absentIds = [];
  persist();
  render();
  showToast('Wszyscy chórzystki i chórzyści oznaczeni jako obecni');
}

function runSplit() {
  const presentCount = getPresentCount();
  if (presentCount === 0) {
    showToast('Brak obecnych osób do podziału');
    return;
  }
  state.lastSplit = splitChoir(state.singers, state.voices, state.absentIds);
  persist();
  setTab('split');
  showToast(`Wylosowano podział: ${state.lastSplit.totalA} vs ${state.lastSplit.totalB} os.`);
}

function swapSinger(voiceId, singerId) {
  if (!state.lastSplit) return;
  const wasInA = (state.lastSplit.groupA[voiceId] || []).some((s) => s.id === singerId);
  state.lastSplit = moveSingerBetweenGroups(state.lastSplit, voiceId, singerId);
  persist();
  render();
  showToast(wasInA ? 'Przeniesiono do Grupy B' : 'Przeniesiono do Grupy A');
}

function addSinger(voiceId, rawName) {
  const name = rawName.trim();
  if (!name) return false;
  state.singers.push({
    id: generateId('singer'),
    name,
    voiceId,
  });
  persist();
  return true;
}

function addSingersBulk(voiceId, multilineText) {
  const lines = multilineText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return 0;

  for (const name of lines) {
    state.singers.push({
      id: generateId('singer'),
      name,
      voiceId,
    });
  }
  persist();
  return lines.length;
}

function removeSinger(singerId) {
  state.singers = state.singers.filter((s) => s.id !== singerId);
  state.absentIds = state.absentIds.filter((id) => id !== singerId);
  persist();
  render();
}

function changeSingerVoice(singerId, newVoiceId) {
  const singer = state.singers.find((s) => s.id === singerId);
  if (!singer) return;
  singer.voiceId = newVoiceId;
  persist();
  render();
}

function loadDefaultVarslaviaChoir() {
  state.voices = DEFAULT_VOICES.map((v) => ({ ...v }));
  state.singers = createVarslaviaSingers();
  state.absentIds = [];
  state.lastSplit = null;
  persist();
  render();
  showToast(`Załadowano domyślny skład Varslavii (${state.singers.length} os.)`);
}

async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    return true;
  }
}

async function shareOrCopySplit() {
  if (!state.lastSplit) return;
  const text = formatSplitAsText(state.lastSplit, state.voices);

  if (navigator.share) {
    try {
      await navigator.share({
        title: 'Podział chóru — Halfslavia',
        text,
      });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  await copyTextToClipboard(text);
  showToast('Skopiowano podział do schowka');
}

async function shareRosterLink() {
  if (state.singers.length === 0) {
    showToast('Najpierw dodaj chórzystów do składu');
    return;
  }

  try {
    const param = await encodeRosterToShareParam(state);
    const shareUrl = `${window.location.origin}${window.location.pathname}#sklad=${param}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Skład chóru — Halfslavia',
          text: `Skład chóru (${state.singers.length} os.) — otwórz link, aby wczytać w aplikacji:`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    await copyTextToClipboard(shareUrl);
    showToast(`Skopiowano link ze składem (${state.singers.length} os.)`);
  } catch (err) {
    showToast(err.message || 'Nie udało się utworzyć linku');
  }
}

function clearShareHash() {
  if (window.location.hash.startsWith('#sklad=')) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

async function checkShareHash() {
  const hash = window.location.hash;
  if (!hash || !hash.startsWith('#sklad=')) return;

  const param = hash.slice('#sklad='.length).trim();
  if (!param) return;

  try {
    const imported = await decodeRosterFromShareParam(param, state.voices);
    if (imported.singers.length === 0) {
      clearShareHash();
      showToast('Link nie zawiera żadnych chórzystów');
      return;
    }
    openImportLinkModal(imported);
  } catch (err) {
    clearShareHash();
    showToast(err.message || 'Nieprawidłowy link ze składem');
  }
}

function exportJson() {
  const json = exportRosterPayload(state);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `halfslavia-sklad-${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Pobrano kopię zapasową składu');
}

importFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  importFileInput.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const { voices, singers } = parseImportedRoster(text, state.voices);
    state.voices = voices;
    state.singers = singers;
    state.absentIds = [];
    state.lastSplit = null;
    persist();
    render();
    showToast(`Zaimportowano ${singers.length} osób`);
  } catch (err) {
    showToast(err.message || 'Błąd odczytu pliku JSON');
  }
});

// Modale
function closeModal() {
  modalBackdropEl.classList.add('hidden');
  modalSheetEl.innerHTML = '';
}

modalBackdropEl.addEventListener('click', (e) => {
  if (e.target === modalBackdropEl) closeModal();
});

function openBulkAddModal(voice) {
  modalSheetEl.innerHTML = `
    <h3>Dodaj osoby — ${escapeHtml(voice.name)}</h3>
    <p>Wpisz lub wklej listę chórzystów, każde imię i nazwisko w osobnej linii.</p>
    <textarea id="bulk-names-input" class="modal-textarea" placeholder="Anna Kowalska&#10;Zofia Nowak&#10;Maja Wiśniewska"></textarea>
    <div class="modal-actions">
      <button type="button" class="btn btn-secondary btn-sm" id="modal-cancel">Anuluj</button>
      <button type="button" class="btn btn-primary btn-sm" id="modal-confirm">Dodaj listę</button>
    </div>
  `;
  modalBackdropEl.classList.remove('hidden');
  const textarea = document.getElementById('bulk-names-input');
  textarea.focus();

  document.getElementById('modal-cancel').addEventListener('click', closeModal);
  document.getElementById('modal-confirm').addEventListener('click', () => {
    const count = addSingersBulk(voice.id, textarea.value);
    closeModal();
    if (count > 0) {
      render();
      showToast(`Dodano ${count} os. do głosu ${voice.name}`);
    }
  });
}

function openEditVoiceModal(voice) {
  modalSheetEl.innerHTML = `
    <h3>Edytuj nazwę głosu</h3>
    <p>Możesz dostosować nazwę oraz krótki skrót (np. S1, Mezzo).</p>
    <div style="display:flex; gap:8px;">
      <input id="voice-code-input" class="text-input" style="max-width:86px; text-transform:uppercase;" maxlength="4" value="${escapeHtml(voice.code)}" placeholder="S1" />
      <input id="voice-name-input" class="text-input" value="${escapeHtml(voice.name)}" placeholder="Sopran 1" />
    </div>
    <div class="modal-actions">
      <button type="button" class="btn btn-secondary btn-sm" id="modal-cancel">Anuluj</button>
      <button type="button" class="btn btn-primary btn-sm" id="modal-confirm">Zapisz</button>
    </div>
  `;
  modalBackdropEl.classList.remove('hidden');
  const codeInput = document.getElementById('voice-code-input');
  const nameInput = document.getElementById('voice-name-input');
  nameInput.focus();

  document.getElementById('modal-cancel').addEventListener('click', closeModal);
  document.getElementById('modal-confirm').addEventListener('click', () => {
    const newCode = codeInput.value.trim();
    const newName = nameInput.value.trim();
    if (newCode) voice.code = newCode.slice(0, 4);
    if (newName) voice.name = newName;
    persist();
    closeModal();
    render();
    showToast('Zapisano nazwę głosu');
  });
}

function openImportLinkModal(imported) {
  const countsHtml = imported.voices
    .map((v) => {
      const cnt = imported.singers.filter((s) => s.voiceId === v.id).length;
      return `<span class="import-voice-pill"><span class="voice-badge" style="background:${v.color}">${escapeHtml(v.code)}</span> ${cnt}</span>`;
    })
    .join('');

  const replaceNote =
    state.singers.length > 0
      ? `<p style="color:var(--accent); font-weight:500;">Zastąpi to obecny skład zapisany na tym urządzeniu (${state.singers.length} os.).</p>`
      : '';

  modalSheetEl.innerHTML = `
    <h3>Wczytać skład z linku?</h3>
    <p>Link zawiera <strong>${imported.singers.length} osób</strong> przypisanych do 8 głosów.</p>
    ${replaceNote}
    <div class="import-voice-grid">${countsHtml}</div>
    <div class="modal-actions">
      <button type="button" class="btn btn-secondary btn-sm" id="modal-cancel">Anuluj</button>
      <button type="button" class="btn btn-primary btn-sm" id="modal-confirm">Wczytaj skład</button>
    </div>
  `;
  modalBackdropEl.classList.remove('hidden');

  document.getElementById('modal-cancel').addEventListener('click', () => {
    clearShareHash();
    closeModal();
  });
  document.getElementById('modal-confirm').addEventListener('click', () => {
    state.voices = imported.voices;
    state.singers = imported.singers;
    state.absentIds = [];
    state.lastSplit = null;
    persist();
    clearShareHash();
    closeModal();
    setTab('attendance');
    showToast(`Wczytano skład z linku (${imported.singers.length} os.)`);
  });
}

// Renderowanie
function renderHeaderStat() {
  const total = state.singers.length;
  const present = getPresentCount();
  headerStatEl.textContent = total === 0 ? 'Brak składu' : `Obecni: ${present}/${total}`;
}

function renderAttendanceTab() {
  const total = state.singers.length;
  const present = getPresentCount();
  const absentSet = getAbsentSet();

  if (total === 0) {
    stickyCtaEl.classList.add('hidden');
    mainEl.innerHTML = `
      <section class="card empty-state">
        <div class="empty-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 18V5l12-2v13"/>
            <circle cx="6" cy="18" r="3"/>
            <circle cx="18" cy="16" r="3"/>
          </svg>
        </div>
        <h2>Dodaj skład swojego chóru</h2>
        <p>Wpisz chórzystów raz do 8 głosów (SSAATTBB). Na kolejnych próbach wystarczy odkliknąć nieobecnych i wylosować podział.</p>
        <div class="empty-actions">
          <button type="button" class="btn btn-primary" id="btn-load-sample">Przywróć skład Varslavii (41 os.)</button>
          <button type="button" class="btn btn-secondary" id="btn-go-roster">Wpisz skład ręcznie</button>
        </div>
      </section>
    `;
    document.getElementById('btn-go-roster').addEventListener('click', () => setTab('roster'));
    document.getElementById('btn-load-sample').addEventListener('click', loadDefaultVarslaviaChoir);
    return;
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const absentCount = state.absentIds.length;

  const filterPillsHtml = [
    `<button type="button" class="filter-pill ${selectedVoiceFilter === 'all' ? 'active' : ''}" data-filter="all">Wszystkie</button>`,
    ...state.voices.map(
      (v) =>
        `<button type="button" class="filter-pill ${selectedVoiceFilter === v.id ? 'active' : ''}" data-filter="${v.id}">${escapeHtml(v.code)}</button>`
    ),
  ].join('');

  const voiceCardsHtml = state.voices
    .filter((v) => selectedVoiceFilter === 'all' || selectedVoiceFilter === v.id)
    .map((voice) => {
      const allInVoice = getSingersByVoice(voice.id);
      const filtered = normalizedQuery
        ? allInVoice.filter((s) => s.name.toLowerCase().includes(normalizedQuery))
        : allInVoice;

      if (normalizedQuery && filtered.length === 0) return '';

      const presentInVoice = allInVoice.filter((s) => !absentSet.has(s.id)).length;
      const hasAbsent = presentInVoice < allInVoice.length;

      const chipsHtml =
        filtered.length === 0
          ? `<div class="split-empty-slot">Brak osób w tym głosie</div>`
          : `<div class="singer-grid">
              ${filtered
                .map((singer) => {
                  const isAbsent = absentSet.has(singer.id);
                  return `
                    <button type="button" class="singer-chip ${isAbsent ? 'absent' : ''}" data-toggle-absent="${singer.id}" aria-pressed="${!isAbsent}">
                      <span class="singer-chip-name">${escapeHtml(singer.name)}</span>
                      <span class="singer-chip-status" aria-hidden="true">${isAbsent ? '×' : '✓'}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>`;

      return `
        <section class="voice-card">
          <div class="voice-header">
            <div class="voice-title-wrap">
              <span class="voice-badge" style="background:${voice.color}">${escapeHtml(voice.code)}</span>
              <h2 class="voice-name">${escapeHtml(voice.name)}</h2>
            </div>
            <span class="voice-count ${hasAbsent ? 'has-absent' : ''}">${presentInVoice}/${allInVoice.length}</span>
          </div>
          ${chipsHtml}
        </section>
      `;
    })
    .join('');

  const prevFilterScroll = mainEl.querySelector('.filter-pills')?.scrollLeft ?? 0;

  mainEl.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-row">
        <div class="search-box">
          <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input id="attendance-search" class="search-input" type="search" placeholder="Szukaj osoby..." value="${escapeHtml(searchQuery)}" />
        </div>
        ${
          absentCount > 0
            ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-all-present">Wszyscy obecni</button>`
            : ''
        }
      </div>
      <div class="filter-pills">${filterPillsHtml}</div>
      <div class="hint-banner">
        <span>Dotknij osobę, aby zaznaczyć <strong>nieobecność</strong></span>
        ${absentCount > 0 ? `<span>Nieobecni: <strong>${absentCount}</strong></span>` : ''}
      </div>
    </div>
    ${voiceCardsHtml || `<div class="card empty-state"><p>Nie znaleziono chórzystów pasujących do wyszukiwania.</p></div>`}
  `;

  // Przywróć pozycję przewijania paska filtrów głosów
  const filterPillsEl = mainEl.querySelector('.filter-pills');
  if (filterPillsEl) {
    filterPillsEl.scrollLeft = prevFilterScroll;
  }

  // Sticky CTA
  stickyCtaEl.classList.remove('hidden');
  stickyCtaEl.innerHTML = `
    <button type="button" class="btn btn-primary btn-block" id="btn-run-split" ${present === 0 ? 'disabled' : ''}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
        <polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>
        <line x1="4" y1="4" x2="9" y2="9"/>
      </svg>
      Losuj podział na pół (${present} os.)
    </button>
  `;

  // Zdarzenia
  const searchEl = document.getElementById('attendance-search');
  searchEl.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    const pos = e.target.selectionStart;
    renderAttendanceTab();
    const freshInput = document.getElementById('attendance-search');
    if (freshInput) {
      freshInput.focus();
      freshInput.setSelectionRange(pos, pos);
    }
  });

  document.getElementById('btn-all-present')?.addEventListener('click', markAllPresent);
  document.getElementById('btn-run-split')?.addEventListener('click', runSplit);

  mainEl.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedVoiceFilter = btn.dataset.filter;
      renderAttendanceTab();
      mainEl
        .querySelector('.filter-pill.active')
        ?.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' });
    });
  });

  mainEl.querySelectorAll('[data-toggle-absent]').forEach((btn) => {
    btn.addEventListener('click', () => toggleAbsent(btn.dataset.toggleAbsent));
  });
}

function renderSplitTab() {
  stickyCtaEl.classList.add('hidden');
  const present = getPresentCount();

  if (!state.lastSplit) {
    mainEl.innerHTML = `
      <section class="card empty-state">
        <div class="empty-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
            <polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>
            <line x1="4" y1="4" x2="9" y2="9"/>
          </svg>
        </div>
        <h2>Brak wylosowanego podziału</h2>
        <p>${
          state.singers.length === 0
            ? 'Najpierw dodaj chórzystów w zakładce Skład.'
            : `Obecnie zaznaczono ${present} obecnych osób. Kliknij poniżej, aby wylosować dwa mniejsze składy.`
        }</p>
        <div class="empty-actions">
          ${
            state.singers.length === 0
              ? `<button type="button" class="btn btn-primary" id="btn-empty-roster">Przejdź do Składu</button>`
              : `<button type="button" class="btn btn-primary" id="btn-empty-split" ${present === 0 ? 'disabled' : ''}>Losuj podział (${present} os.)</button>`
          }
        </div>
      </section>
    `;
    document.getElementById('btn-empty-roster')?.addEventListener('click', () => setTab('roster'));
    document.getElementById('btn-empty-split')?.addEventListener('click', runSplit);
    return;
  }

  const split = state.lastSplit;

  let contentHtml = '';
  if (splitViewMode === 'both') {
    contentHtml = state.voices
      .map((voice) => {
        const listA = split.groupA[voice.id] || [];
        const listB = split.groupB[voice.id] || [];
        if (listA.length === 0 && listB.length === 0) return '';

        const renderCol = (list, targetLabel) =>
          list.length === 0
            ? `<div class="split-empty-slot">—</div>`
            : list
                .map(
                  (s) => `
                <button type="button" class="split-person-btn" data-swap-voice="${voice.id}" data-swap-id="${s.id}" title="Przenieś do ${targetLabel}">
                  <span>${escapeHtml(s.name)}</span>
                  <span class="split-person-swap" aria-hidden="true">⇄</span>
                </button>`
                )
                .join('');

        return `
          <section class="split-voice-card">
            <div class="split-voice-head">
              <div class="voice-title-wrap">
                <span class="voice-badge" style="background:${voice.color}">${escapeHtml(voice.code)}</span>
                <h3 class="voice-name">${escapeHtml(voice.name)}</h3>
              </div>
              <span class="voice-count">${listA.length} vs ${listB.length}</span>
            </div>
            <div class="split-columns">
              <div class="split-col">
                <div class="split-col-head a"><span>Grupa A</span><span>${listA.length}</span></div>
                ${renderCol(listA, 'Grupy B')}
              </div>
              <div class="split-col">
                <div class="split-col-head b"><span>Grupa B</span><span>${listB.length}</span></div>
                ${renderCol(listB, 'Grupy A')}
              </div>
            </div>
          </section>
        `;
      })
      .join('');
  } else {
    const isA = splitViewMode === 'A';
    const groupMap = isA ? split.groupA : split.groupB;
    const otherLabel = isA ? 'Grupy B' : 'Grupy A';

    contentHtml = `<div class="single-group-list">
      ${state.voices
        .map((voice) => {
          const list = groupMap[voice.id] || [];
          if (list.length === 0) return '';
          return `
            <section class="split-voice-card">
              <div class="split-voice-head">
                <div class="voice-title-wrap">
                  <span class="voice-badge" style="background:${voice.color}">${escapeHtml(voice.code)}</span>
                  <h3 class="voice-name">${escapeHtml(voice.name)}</h3>
                </div>
                <span class="voice-count">${list.length} os.</span>
              </div>
              <div class="single-group-names">
                ${list
                  .map(
                    (s) => `
                  <button type="button" class="split-person-btn" data-swap-voice="${voice.id}" data-swap-id="${s.id}" title="Przenieś do ${otherLabel}">
                    <span>${escapeHtml(s.name)}</span>
                    <span class="split-person-swap" aria-hidden="true">⇄</span>
                  </button>`
                  )
                  .join('')}
              </div>
            </section>
          `;
        })
        .join('')}
    </div>`;
  }

  mainEl.innerHTML = `
    <div class="split-actions">
      <button type="button" class="btn btn-primary" id="btn-reroll" ${present === 0 ? 'disabled' : ''}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
        </svg>
        Losuj ponownie
      </button>
      <button type="button" class="btn btn-secondary" id="btn-share-split">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
        </svg>
        Kopiuj
      </button>
    </div>

    <div class="split-summary-bar">
      <div class="group-summary-card group-a">
        <span class="group-summary-label">Grupa A</span>
        <span class="group-summary-count">${split.totalA} os.</span>
      </div>
      <div class="group-summary-card group-b">
        <span class="group-summary-label">Grupa B</span>
        <span class="group-summary-count">${split.totalB} os.</span>
      </div>
    </div>

    <div class="segmented" role="tablist">
      <button type="button" class="seg-btn ${splitViewMode === 'both' ? 'active' : ''}" data-view="both">Obok siebie</button>
      <button type="button" class="seg-btn ${splitViewMode === 'A' ? 'active' : ''}" data-view="A">Grupa A</button>
      <button type="button" class="seg-btn ${splitViewMode === 'B' ? 'active' : ''}" data-view="B">Grupa B</button>
    </div>

    <div class="hint-banner">
      <span>Dotknij imienia, aby ręcznie przenieść osobę do drugiej grupy</span>
    </div>

    ${contentHtml}
  `;

  document.getElementById('btn-reroll').addEventListener('click', runSplit);
  document.getElementById('btn-share-split').addEventListener('click', shareOrCopySplit);

  mainEl.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      splitViewMode = btn.dataset.view;
      renderSplitTab();
    });
  });

  mainEl.querySelectorAll('[data-swap-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      swapSinger(btn.dataset.swapVoice, btn.dataset.swapId);
    });
  });
}

function renderRosterTab() {
  stickyCtaEl.classList.add('hidden');

  const voiceSectionsHtml = state.voices
    .map((voice) => {
      const members = getSingersByVoice(voice.id);
      const voiceOptionsHtml = state.voices
        .map(
          (v) =>
            `<option value="${v.id}" ${v.id === voice.id ? 'selected' : ''}>${escapeHtml(v.code)}</option>`
        )
        .join('');

      return `
        <section class="voice-card">
          <div class="voice-header">
            <div class="voice-title-wrap">
              <span class="voice-badge" style="background:${voice.color}">${escapeHtml(voice.code)}</span>
              <h2 class="voice-name">${escapeHtml(voice.name)}</h2>
              <span class="voice-count">(${members.length})</span>
            </div>
            <div style="display:flex; gap:4px;">
              <button type="button" class="btn btn-ghost btn-sm" data-bulk-voice="${voice.id}">+ Wklej listę</button>
              <button type="button" class="icon-btn" data-edit-voice="${voice.id}" title="Zmień nazwę głosu" aria-label="Zmień nazwę głosu">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
                </svg>
              </button>
            </div>
          </div>

          <form class="roster-add-row" data-add-form="${voice.id}">
            <input type="text" class="text-input" name="singerName" placeholder="Dodaj osobę do ${escapeHtml(voice.code)}..." autocomplete="off" />
            <button type="submit" class="btn btn-secondary btn-sm">Dodaj</button>
          </form>

          ${
            members.length === 0
              ? `<div class="split-empty-slot">Brak zapisanych osób</div>`
              : `<div class="roster-list">
                  ${members
                    .map(
                      (s) => `
                    <div class="roster-item">
                      <span class="roster-item-name">${escapeHtml(s.name)}</span>
                      <div class="roster-item-actions">
                        <select class="voice-select" data-move-singer="${s.id}" aria-label="Zmień głos dla ${escapeHtml(s.name)}">
                          ${voiceOptionsHtml}
                        </select>
                        <button type="button" class="icon-btn danger" data-delete-singer="${s.id}" title="Usuń osobę" aria-label="Usuń ${escapeHtml(s.name)}">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                          </svg>
                        </button>
                      </div>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </section>
      `;
    })
    .join('');

  mainEl.innerHTML = `
    ${voiceSectionsHtml}

    <section class="card">
      <h2 class="voice-name" style="margin-bottom:4px;">Udostępnianie i kopia zapasowa</h2>
      <p style="margin:0; font-size:13px; color:var(--text-muted);">
        Skład zapisuje się automatycznie na tym telefonie. Wyślij link, aby przekazać listę drugiemu dyrygentowi lub zapisać ją jako kopię zapasową.
      </p>
      <button type="button" class="btn btn-primary btn-block btn-sm" style="margin-top:12px;" id="btn-share-link" ${state.singers.length === 0 ? 'disabled' : ''}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
        </svg>
        Udostępnij skład linkiem
      </button>
      <div class="backup-actions">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-export">Eksportuj JSON</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-import">Importuj JSON</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-roster-sample">Skład Varslavii</button>
        <button type="button" class="btn btn-danger-soft btn-sm" id="btn-clear-all">Wyczyść skład</button>
      </div>
    </section>
  `;

  // Zdarzenia
  mainEl.querySelectorAll('[data-add-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = form.elements.singerName;
      if (addSinger(form.dataset.addForm, input.value)) {
        renderRosterTab();
        renderHeaderStat();
        const nextInput = mainEl.querySelector(`[data-add-form="${form.dataset.addForm}"] input`);
        nextInput?.focus();
      }
    });
  });

  mainEl.querySelectorAll('[data-bulk-voice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const voice = state.voices.find((v) => v.id === btn.dataset.bulkVoice);
      if (voice) openBulkAddModal(voice);
    });
  });

  mainEl.querySelectorAll('[data-edit-voice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const voice = state.voices.find((v) => v.id === btn.dataset.editVoice);
      if (voice) openEditVoiceModal(voice);
    });
  });

  mainEl.querySelectorAll('[data-delete-singer]').forEach((btn) => {
    btn.addEventListener('click', () => removeSinger(btn.dataset.deleteSinger));
  });

  mainEl.querySelectorAll('[data-move-singer]').forEach((select) => {
    select.addEventListener('change', (e) => {
      changeSingerVoice(select.dataset.moveSinger, e.target.value);
      showToast('Zmieniono głos chórzysty');
    });
  });

  document.getElementById('btn-share-link').addEventListener('click', shareRosterLink);
  document.getElementById('btn-export').addEventListener('click', exportJson);
  document.getElementById('btn-import').addEventListener('click', () => importFileInput.click());
  document.getElementById('btn-roster-sample').addEventListener('click', () => {
    if (state.singers.length === 0 || confirm('Przywrócić domyślny skład Varslavii (41 osób)?')) {
      loadDefaultVarslaviaChoir();
    }
  });
  document.getElementById('btn-clear-all').addEventListener('click', () => {
    if (state.singers.length === 0) return;
    if (confirm('Czy na pewno usunąć wszystkich chórzystów z listy?')) {
      state.singers = [];
      state.absentIds = [];
      state.lastSplit = null;
      persist();
      render();
      showToast('Wyczyszczono skład chóru');
    }
  });
}

function render() {
  renderHeaderStat();
  if (activeTab === 'attendance') {
    renderAttendanceTab();
  } else if (activeTab === 'split') {
    renderSplitTab();
  } else {
    renderRosterTab();
  }
}

// Rejestracja Service Workera (PWA offline)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Rejestracja Service Workera nie powiodła się:', err);
    });
  });
}

window.addEventListener('hashchange', checkShareHash);

render();
checkShareHash();
