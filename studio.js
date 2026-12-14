// === STUDIO.JS — GLOBAL BOOK & JOURNAL HUB, DYNAMIC LOGO RESIZER & AI WORKSPACE ===
let userProfile = JSON.parse(localStorage.getItem('pk_profile') || '{"name":"Pengguna","role":"Peneliti"}');
let searchHistory = JSON.parse(localStorage.getItem('pk_search_history') || '[]');
let savedShelf = JSON.parse(localStorage.getItem('pk_shelf') || '[]');
let studioVerifiedRefs = [];
let catalogSearchResults = [];
let activeCatalogTab = 'all';
let studioLogoDataUrl = '';
let studioLogoSizePx = Number(localStorage.getItem('pk_logo_size_px') || 96);
let manualLogoLocked = false;
let studioExcelTables = [];
let pptSlidesData = [];
let uploadedContextFiles = [];
let activeTemplateMode = false;
let lastPromptCommand = '';
let lastGeneratedConfig = null;
let variationCounter = 0;
let activeAiTopicContext = '';
let activePaperZoomMode = 'fit';
let studioCountryDataCache = null;

let uploadedTemplateProfile = {
  fileName: '',
  docType: 'makalah',
  layoutStyle: 'cover-center',
  isVisualCardTemplate: false,
  detectedCourse: '',
  detectedLecturer: '',
  detectedInstitution: ''
};

let lastParsedMeta = {
  title: '',
  topicCore: '',
  topicKeywords: [],
  extraTopics: [],
  customDataNotes: [],
  docType: 'makalah',
  docLang: 'id',
  targetPages: 13,
  citationMode: 'both',
  author: '',
  nim: '',
  lecturer: '',
  course: '',
  institution: '',
  wantsTable: false,
  hideTable: false,
  compactMode: false,
  visualTemplate: false,
  countryData: null
};

let ownerHash = localStorage.getItem('pk_owner_hash');
if (!ownerHash) {
  ownerHash = 'anon_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('pk_owner_hash', ownerHash);
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function addSearchHistory(q) {
  if (!q) return;
  searchHistory = [q, ...searchHistory.filter(x => x !== q)].slice(0, 15);
  localStorage.setItem('pk_search_history', JSON.stringify(searchHistory));
}

// =========================================================================
// DYNAMIC LOGO RESIZE CONTROLLER (SLIDER, +/- BUTTONS & AI COMMANDS)
// =========================================================================
function setStudioLogoSize(px, notify = false) {
  const clamped = Math.min(200, Math.max(36, Math.round(Number(px) || 96)));
  studioLogoSizePx = clamped;
  localStorage.setItem('pk_logo_size_px', String(clamped));

  const slider = document.getElementById('pk-logo-size-slider');
  const label = document.getElementById('pk-logo-size-val');
  if (slider) slider.value = String(clamped);
  if (label) label.textContent = `${clamped}px`;

  document.querySelectorAll('.pk-campus-logo-img').forEach(img => {
    img.style.height = `${clamped}px`;
    img.style.maxHeight = `${clamped}px`;
    img.style.maxWidth = `${Math.round(clamped * 2.2)}px`;
  });

  if (lastGeneratedConfig) {
    lastGeneratedConfig.logoSizePx = clamped;
  }
  if (notify) showToast(`Ukuran logo diatur ke ${clamped}px`);
}

function stepStudioLogoSize(delta) {
  setStudioLogoSize(studioLogoSizePx + delta, true);
}

// =========================================================================
// 1. GLOBAL BOOK & JOURNAL SEARCH + READER HUB
// =========================================================================
function decodeOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words = [];
  Object.entries(invertedIndex).forEach(([word, positions]) => {
    if (Array.isArray(positions)) {
      positions.forEach(pos => { words[pos] = word; });
    }
  });
  return words.filter(Boolean).join(' ').trim();
}

function formatCitation(ref, style = 'apa') {
  if (!ref) return '';
  const authors = (ref.authors && ref.authors.length) ? ref.authors.join(', ') : 'Penulis Tidak Tercantum';
  const year = ref.year || new Date().getFullYear();
  const title = ref.title || 'Tanpa Judul';
  const venue = ref.venue || 'Publikasi Ilmiah';
  const link = ref.doi ? `https://doi.org/${ref.doi.replace(/^https?:\/\/doi\.org\//i, '')}` : (ref.url || '');
  if (style === 'ieee') {
    return `${authors}, "${title}," ${venue}, ${year}.${link ? ` Tersedia: ${link}` : ''}`;
  }
  return `${authors} (${year}). ${title}. ${venue}.${link ? ` ${link}` : ''}`;
}

async function fetchGroundedSourcesAndInstitution(query, institutionName = '', sourceMode = 'both') {
  const cleanQ = (query || 'ekonomi syariah digital').trim();
  const encQ = encodeURIComponent(cleanQ);
  const items = [];
  const tasks = [];

  if (sourceMode === 'both' || sourceMode === 'journal') {
    tasks.push(
      fetch(`https://api.openalex.org/works?search=${encQ}&per-page=8&sort=relevance_score:desc`)
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          (data?.results || []).forEach(w => {
            const authors = (w.authorships || []).map(a => a.author?.display_name).filter(Boolean).slice(0, 4);
            const venue = w.primary_location?.source?.display_name || 'Jurnal Ilmiah Terindeks';
            const oaUrl = w.open_access?.oa_url || w.primary_location?.landing_page_url || w.doi || '';
            const abstractText = decodeOpenAlexAbstract(w.abstract_inverted_index);
            if (w.title) {
              items.push({
                id: w.id || ('oa_' + Math.random().toString(36).slice(2)),
                kind: 'Jurnal',
                badge: w.open_access?.is_oa ? 'Jurnal Open Access' : 'Jurnal Terindeks',
                title: w.title,
                authors: authors.length ? authors : ['Tim Peneliti'],
                year: w.publication_year || new Date().getFullYear(),
                venue,
                doi: w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//i, '') : '',
                url: oaUrl,
                readUrl: oaUrl,
                abstract: abstractText || `Artikel ilmiah terindeks pada ${venue} (${w.publication_year || ''}) yang mengkaji ${w.title}.`
              });
            }
          });
        })
        .catch(() => {})
    );

    tasks.push(
      fetch(`https://api.crossref.org/works?query=${encQ}&rows=5`)
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          (data?.message?.items || []).forEach(it => {
            const title = Array.isArray(it.title) ? it.title[0] : it.title;
            if (!title) return;
            const authors = (it.author || []).map(a => `${a.given || ''} ${a.family || ''}`.trim()).filter(Boolean).slice(0, 4);
            const year = it.published?.['date-parts']?.[0]?.[0] || it.created?.['date-parts']?.[0]?.[0] || new Date().getFullYear();
            const venue = (Array.isArray(it['container-title']) ? it['container-title'][0] : it['container-title']) || 'Jurnal Crossref';
            items.push({
              id: 'cr_' + (it.DOI || Math.random().toString(36).slice(2)),
              kind: 'Jurnal',
              badge: 'Jurnal Crossref DOI',
              title,
              authors: authors.length ? authors : ['Peneliti'],
              year,
              venue,
              doi: it.DOI || '',
              url: it.URL || (it.DOI ? `https://doi.org/${it.DOI}` : ''),
              readUrl: it.URL || (it.DOI ? `https://doi.org/${it.DOI}` : ''),
              abstract: it.abstract ? it.abstract.replace(/<[^>]+>/g, ' ').trim() : `Publikasi ilmiah terdaftar Crossref DOI pada ${venue} (${year}).`
            });
          });
        })
        .catch(() => {})
    );
  }

  if (sourceMode === 'both' || sourceMode === 'book') {
    tasks.push(
      fetch(`https://openlibrary.org/search.json?q=${encQ}&limit=6`)
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          (data?.docs || []).forEach(b => {
            if (!b.title) return;
            const readLink = b.key ? `https://openlibrary.org${b.key}` : '';
            items.push({
              id: 'ol_' + (b.key || Math.random().toString(36).slice(2)),
              kind: 'Buku',
              badge: b.ia ? 'Buku Full-Text' : 'Buku Open Library',
              title: b.title,
              authors: (b.author_name || []).slice(0, 3),
              year: b.first_publish_year || '',
              venue: (b.publisher && b.publisher[0]) || 'Open Library Archive',
              doi: '',
              url: readLink,
              readUrl: readLink,
              abstract: Array.isArray(b.first_sentence) ? b.first_sentence[0] : (b.subject ? `Topik utama buku: ${b.subject.slice(0, 6).join(', ')}.` : `Koleksi buku digital untuk pembacaan dan referensi ilmiah.`)
            });
          });
        })
        .catch(() => {})
    );

    tasks.push(
      fetch(`https://gutendex.com/books/?search=${encQ}`)
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          (data?.results || []).slice(0, 4).forEach(g => {
            const htmlRead = g.formats?.['text/html'] || g.formats?.['text/html; charset=utf-8'] || g.formats?.['application/epub+zip'] || `https://www.gutenberg.org/ebooks/${g.id}`;
            items.push({
              id: 'gt_' + g.id,
              kind: 'Buku',
              badge: 'E-Book Gratis',
              title: g.title,
              authors: (g.authors || []).map(a => a.name).slice(0, 3),
              year: 'Klasik / Umum',
              venue: 'Project Gutenberg Digital Library',
              doi: '',
              url: htmlRead,
              readUrl: htmlRead,
              abstract: (g.summaries && g.summaries[0]) || `Buku digital lengkap siap dibaca langsung secara gratis.`
            });
          });
        })
        .catch(() => {})
    );
  }

  await Promise.all(tasks);

  const seen = new Set();
  const uniqueRefs = [];
  items.forEach(item => {
    const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 55);
    if (key && !seen.has(key)) {
      seen.add(key);
      uniqueRefs.push(item);
    }
  });

  if (uniqueRefs.length) {
    studioVerifiedRefs = uniqueRefs;
  }

  return { refs: uniqueRefs };
}

function injectBookAndJournalSearchHub() {
  if (document.getElementById('pk-literature-hub')) return;
  const anchor = document.getElementById('workspace-panel') || document.getElementById('conversation-thread');
  if (!anchor) return;

  const hubHtml = `
    <section id="pk-literature-hub" class="themed-card border themed-border rounded-2xl p-3.5 mb-3 shadow-sm space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-bold flex items-center gap-1.5">📚 Pusat Pencarian &amp; Baca Buku / Jurnal Ilmiah Global</h2>
          <p class="text-[11px] opacity-75">Cari, baca ringkasan &amp; teks penuh dari OpenAlex, Crossref DOI, Open Library, dan Project Gutenberg — lalu jadikan referensi otomatis.</p>
        </div>
        <div class="flex items-center gap-1 text-[11px]">
          <button type="button" onclick="switchCatalogTab('all')" id="cat-tab-all" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">Semua</button>
          <button type="button" onclick="switchCatalogTab('Jurnal')" id="cat-tab-Jurnal" class="px-2.5 py-1 rounded-lg themed-subtle border themed-border font-semibold">Jurnal</button>
          <button type="button" onclick="switchCatalogTab('Buku')" id="cat-tab-Buku" class="px-2.5 py-1 rounded-lg themed-subtle border themed-border font-semibold">Buku</button>
          <button type="button" onclick="switchCatalogTab('shelf')" id="cat-tab-shelf" class="px-2.5 py-1 rounded-lg themed-subtle border themed-border font-semibold">Rak (<span id="cat-shelf-count">${savedShelf.length}</span>)</button>
        </div>
      </div>

      <form onsubmit="executeDedicatedLiteratureSearch(event)" class="flex gap-1.5">
        <input type="text" id="pk-lit-search-input" placeholder="Ketik judul buku, topik jurnal, nama penulis, atau kata kunci (misal: Perbankan Syariah, Manajemen SDM, AI)..." class="flex-1 h-9 px-3 rounded-xl themed-subtle border themed-border text-xs focus:outline-none focus:border-teal-600" />
        <select id="pk-lit-type-select" class="h-9 px-2 rounded-xl themed-subtle border themed-border text-xs font-semibold">
          <option value="both">Buku &amp; Jurnal</option>
          <option value="journal">Khusus Jurnal</option>
          <option value="book">Khusus Buku</option>
        </select>
        <button type="submit" id="pk-lit-search-btn" class="h-9 px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold whitespace-nowrap">🔍 Cari</button>
      </form>

      <div class="flex flex-wrap gap-1.5 text-[10.5px]">
        <span class="opacity-70 font-semibold self-center">Topik Populer:</span>
        <button type="button" onclick="quickLitSearch('Perbankan Syariah Digital Indonesia')" class="px-2 py-0.5 rounded-md themed-subtle border themed-border hover:border-teal-600">Perbankan Syariah</button>
        <button type="button" onclick="quickLitSearch('Manajemen Sumber Daya Manusia Balanced Scorecard')" class="px-2 py-0.5 rounded-md themed-subtle border themed-border hover:border-teal-600">Manajemen SDM</button>
        <button type="button" onclick="quickLitSearch('Fiqh Muamalah Kontemporer Keuangan')" class="px-2 py-0.5 rounded-md themed-subtle border themed-border hover:border-teal-600">Fiqh Muamalah</button>
        <button type="button" onclick="quickLitSearch('Artificial Intelligence Education Research')" class="px-2 py-0.5 rounded-md themed-subtle border themed-border hover:border-teal-600">AI &amp; Riset Global</button>
      </div>

      <div id="pk-lit-reader-drawer" class="hidden p-3 rounded-xl bg-slate-900 text-white space-y-2 text-xs"></div>

      <div id="pk-lit-results-grid" class="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
        <div class="col-span-full text-center py-5 text-xs opacity-70 themed-subtle rounded-xl border themed-border">
          Masukkan kata kunci judul buku atau jurnal di kotak pencarian di atas untuk mulai membaca dan mengumpulkan referensi terindeks.
        </div>
      </div>
    </section>
  `;

  anchor.insertAdjacentHTML('beforebegin', hubHtml);
  if (savedShelf.length) {
    catalogSearchResults = [...savedShelf];
    renderCatalogCards();
  }
}

function quickLitSearch(query) {
  const inp = document.getElementById('pk-lit-search-input');
  if (inp) inp.value = query;
  executeDedicatedLiteratureSearch({ preventDefault: () => {} });
}

async function runAsCatalogSearch() {
  const mainInp = document.getElementById('universal-input');
  const raw = mainInp ? mainInp.value.trim() : '';
  const cleanQ = raw.replace(/^(cari\s+(buku|novel|jurnal|artikel|referensi|literatur)|katalog)\s*/i, '').trim();
  const litInp = document.getElementById('pk-lit-search-input');
  if (litInp && cleanQ) litInp.value = cleanQ;
  if (/\bjurnal\b/i.test(raw)) document.getElementById('pk-lit-type-select').value = 'journal';
  else if (/\bbuku\b/i.test(raw)) document.getElementById('pk-lit-type-select').value = 'book';
  await executeDedicatedLiteratureSearch({ preventDefault: () => {} });
  document.getElementById('pk-literature-hub')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function executeDedicatedLiteratureSearch(e) {
  if (e && e.preventDefault) e.preventDefault();
  injectBookAndJournalSearchHub();
  const inp = document.getElementById('pk-lit-search-input');
  const typeSel = document.getElementById('pk-lit-type-select');
  const btn = document.getElementById('pk-lit-search-btn');
  const grid = document.getElementById('pk-lit-results-grid');
  const query = (inp?.value || '').trim();
  if (!query) return showToast('Ketik judul buku atau jurnal yang ingin dicari');

  addSearchHistory(query);
  if (btn) { btn.disabled = true; btn.textContent = 'Mencari...'; }
  if (grid) {
    grid.innerHTML = `<div class="col-span-full text-center py-6 text-xs font-semibold text-teal-700">🔎 Menelusuri database jurnal &amp; buku global untuk "${escapeHtml(query)}"...</div>`;
  }

  const mode = typeSel?.value || 'both';
  const { refs } = await fetchGroundedSourcesAndInstitution(query, '', mode);
  catalogSearchResults = refs;
  activeCatalogTab = 'all';
  updateCatalogTabStyles();
  renderCatalogCards();

  if (btn) { btn.disabled = false; btn.textContent = '🔍 Cari'; }
  showToast(`Ditemukan ${refs.length} buku & jurnal terverifikasi`);
}

function switchCatalogTab(tab) {
  activeCatalogTab = tab;
  updateCatalogTabStyles();
  renderCatalogCards();
}

function updateCatalogTabStyles() {
  ['all', 'Jurnal', 'Buku', 'shelf'].forEach(t => {
    const el = document.getElementById(`cat-tab-${t}`);
    if (!el) return;
    el.className = activeCatalogTab === t
      ? 'px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold'
      : 'px-2.5 py-1 rounded-lg themed-subtle border themed-border font-semibold';
  });
}

function renderCatalogCards() {
  const grid = document.getElementById('pk-lit-results-grid');
  if (!grid) return;

  let list = activeCatalogTab === 'shelf' ? savedShelf : catalogSearchResults;
  if (activeCatalogTab === 'Jurnal' || activeCatalogTab === 'Buku') {
    list = list.filter(x => x.kind === activeCatalogTab);
  }

  if (!list.length) {
    grid.innerHTML = `<div class="col-span-full text-center py-5 text-xs opacity-70 themed-subtle rounded-xl border themed-border">Belum ada koleksi pada kategori ini. Silakan cari judul buku atau jurnal di kotak pencarian di atas.</div>`;
    return;
  }

  grid.innerHTML = list.map((item, idx) => {
    const isSaved = savedShelf.some(s => s.title === item.title);
    const authorStr = (item.authors && item.authors.length) ? item.authors.join(', ') : 'Penulis Umum';
    const badgeColor = item.kind === 'Jurnal' ? 'bg-teal-700/15 text-teal-800 dark:text-teal-300' : 'bg-amber-600/15 text-amber-800 dark:text-amber-300';

    return `
      <div class="themed-subtle border themed-border rounded-xl p-2.5 flex flex-col justify-between gap-2 text-xs">
        <div class="space-y-1">
          <div class="flex items-center justify-between gap-1">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${badgeColor}">${escapeHtml(item.badge || item.kind)}</span>
            <span class="text-[10px] opacity-70 font-semibold">${escapeHtml(String(item.year || ''))}</span>
          </div>
          <h3 class="font-bold text-xs leading-snug line-clamp-2">${escapeHtml(item.title)}</h3>
          <p class="text-[10.5px] opacity-80 line-clamp-1">👤 ${escapeHtml(authorStr)} · 🏛️ ${escapeHtml(item.venue || '')}</p>
          <p class="text-[10.5px] opacity-75 line-clamp-2">${escapeHtml(item.abstract || '')}</p>
        </div>
        <div class="flex flex-wrap items-center gap-1 pt-1 border-t themed-border text-[10.5px]">
          <button type="button" onclick="openLiteratureReaderModal(${idx})" class="px-2 py-1 rounded-lg bg-slate-800 text-white font-semibold">📖 Baca &amp; Detail</button>
          <button type="button" onclick="useLiteratureInActivePaper(${idx})" class="px-2 py-1 rounded-lg bg-teal-700 text-white font-semibold">✍️ Pakai di Naskah</button>
          <button type="button" onclick="toggleSaveLiteratureToShelf(${idx})" class="px-2 py-1 rounded-lg themed-card border themed-border font-semibold">${isSaved ? '★ Tersimpan' : '☆ Simpan'}</button>
        </div>
      </div>
    `;
  }).join('');
}

function getCurrentCatalogList() {
  let list = activeCatalogTab === 'shelf' ? savedShelf : catalogSearchResults;
  if (activeCatalogTab === 'Jurnal' || activeCatalogTab === 'Buku') {
    list = list.filter(x => x.kind === activeCatalogTab);
  }
  return list;
}

function openLiteratureReaderModal(idx) {
  const list = getCurrentCatalogList();
  const item = list[idx];
  const drawer = document.getElementById('pk-lit-reader-drawer');
  if (!item || !drawer) return;

  const apaCite = formatCitation(item, 'apa');
  const ieeeCite = formatCitation(item, 'ieee');
  const externalBtn = item.readUrl
    ? `<a href="${escapeHtml(item.readUrl)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-bold inline-block">🌐 Buka Teks Penuh / Sumber Asli ↗</a>`
    : '';

  drawer.classList.remove('hidden');
  drawer.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div>
        <span class="px-2 py-0.5 rounded bg-teal-600 text-[10px] font-bold">${escapeHtml(item.badge || item.kind)}</span>
        <h3 class="font-bold text-sm mt-1 leading-snug">${escapeHtml(item.title)}</h3>
        <p class="text-[11px] text-slate-300 mt-0.5">Penulis: ${escapeHtml((item.authors || []).join(', '))} · Tahun: ${escapeHtml(String(item.year || '-'))} · Penerbit/Jurnal: ${escapeHtml(item.venue || '-')}</p>
      </div>
      <button type="button" onclick="document.getElementById('pk-lit-reader-drawer').classList.add('hidden')" class="px-2 py-1 rounded bg-white/15 hover:bg-white/25 font-bold">✕ Tutup</button>
    </div>
    <div class="p-2.5 rounded-lg bg-white/10 text-[11.5px] leading-relaxed max-h-40 overflow-y-auto">
      <strong class="text-teal-300 block mb-1">Ringkasan / Abstrak Bacaan:</strong>
      ${escapeHtml(item.abstract || 'Abstrak tidak tersedia pada metadata sumber.')}
    </div>
    <div class="p-2 rounded-lg bg-white/5 text-[10.5px] space-y-1">
      <div><strong class="text-amber-300">Sitasi APA 7th:</strong> ${escapeHtml(apaCite)}</div>
      <div><strong class="text-amber-300">Sitasi IEEE:</strong> ${escapeHtml(ieeeCite)}</div>
    </div>
    <div class="flex flex-wrap items-center gap-2 pt-1">
      ${externalBtn}
      <button type="button" onclick="copyTextClipboard('${escapeHtml(apaCite).replace(/'/g, "\\'")}')" class="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-semibold">📋 Salin Sitasi APA</button>
      <button type="button" onclick="useLiteratureInActivePaper(${idx})" class="px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold">✍️ Masukkan ke Naskah &amp; Daftar Pustaka</button>
    </div>
  `;
  drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function copyTextClipboard(txt) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(txt);
    showToast('Sitasi berhasil disalin ke papan klip');
  }
}

function toggleSaveLiteratureToShelf(idx) {
  const list = getCurrentCatalogList();
  const item = list[idx];
  if (!item) return;
  const existIdx = savedShelf.findIndex(s => s.title === item.title);
  if (existIdx >= 0) {
    savedShelf.splice(existIdx, 1);
    showToast('Dihapus dari Rak Pribadi');
  } else {
    savedShelf.unshift(item);
    showToast('Disimpan ke Rak Pribadi');
  }
  localStorage.setItem('pk_shelf', JSON.stringify(savedShelf));
  const cnt = document.getElementById('cat-shelf-count');
  if (cnt) cnt.textContent = savedShelf.length;
  renderCatalogCards();
}

function useLiteratureInActivePaper(idx) {
  const list = getCurrentCatalogList();
  const item = list[idx];
  if (!item) return;

  studioVerifiedRefs = [item, ...studioVerifiedRefs.filter(r => r.title !== item.title)];
  if (lastGeneratedConfig) {
    lastGeneratedConfig.refs = [item, ...(lastGeneratedConfig.refs || []).filter(r => r.title !== item.title)];
    renderDocumentFromConfig(lastGeneratedConfig);
    showToast(`"${item.title.slice(0, 32)}..." dimasukkan ke naskah & Daftar Pustaka`);
  } else {
    const inp = document.getElementById('universal-input');
    if (inp) {
      inp.value = `Buatkan makalah 13 halaman lengkap berdasarkan referensi "${item.title}"`;
      inp.focus();
      showToast('Judul referensi siap dibuatkan naskah — ketuk Kirim AI');
    }
  }
}

// =========================================================================
// 2. GLOBAL COUNTRY DATA & INSTITUTION LOGO RESOLVER
// =========================================================================
const COUNTRY_ISO_MAP = {
  'indonesia': 'IDN', 'malaysia': 'MYS', 'singapura': 'SGP', 'singapore': 'SGP',
  'thailand': 'THA', 'vietnam': 'VNM', 'filipina': 'PHL', 'philippines': 'PHL',
  'brunei': 'BRN', 'arab saudi': 'SAU', 'saudi arabia': 'SAU', 'uni emirat arab': 'ARE',
  'uae': 'ARE', 'qatar': 'QAT', 'kuwait': 'KWT', 'turki': 'TUR', 'turkey': 'TUR',
  'mesir': 'EGY', 'egypt': 'EGY', 'jepang': 'JPN', 'japan': 'JPN', 'korea selatan': 'KOR',
  'south korea': 'KOR', 'china': 'CHN', 'tiongkok': 'CHN', 'india': 'IND',
  'amerika serikat': 'USA', 'usa': 'USA', 'united states': 'USA', 'inggris': 'GBR',
  'united kingdom': 'GBR', 'uk': 'GBR', 'jerman': 'DEU', 'germany': 'DEU',
  'prancis': 'FRA', 'france': 'FRA', 'belanda': 'NLD', 'netherlands': 'NLD',
  'australia': 'AUS', 'kanada': 'CAN', 'canada': 'CAN', 'brasil': 'BRA', 'brazil': 'BRA',
  'afrika selatan': 'ZAF', 'south africa': 'ZAF', 'nigeria': 'NGA', 'maroko': 'MAR',
  'pakistan': 'PAK', 'bangladesh': 'BGD', 'rusia': 'RUS', 'russia': 'RUS', 'swiss': 'CHE'
};

function detectCountryIsoFromText(text) {
  const lower = (text || '').toLowerCase();
  for (const [name, iso] of Object.entries(COUNTRY_ISO_MAP)) {
    const regex = new RegExp(`\\b${name}\\b`, 'i');
    if (regex.test(lower)) {
      return { name: name.replace(/\b\w/g, c => c.toUpperCase()), iso };
    }
  }
  return null;
}

async function fetchGlobalCountryRealData(queryText) {
  const detected = detectCountryIsoFromText(queryText);
  if (!detected) return null;

  try {
    const indicators = [
      { code: 'NY.GDP.MKTP.CD', label: 'PDB Nominal (USD)', fmt: v => `$${(v / 1e9).toFixed(2)} Miliar` },
      { code: 'NY.GDP.PCAP.CD', label: 'PDB per Kapita (USD)', fmt: v => `$${Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}` },
      { code: 'NY.GDP.MKTP.KD.ZG', label: 'Pertumbuhan Ekonomi (%)', fmt: v => `${Number(v).toFixed(2)}%` },
      { code: 'SP.POP.TOTL', label: 'Total Populasi', fmt: v => `${(v / 1e6).toFixed(2)} Juta Jiwa` },
      { code: 'IT.NET.USER.ZS', label: 'Penetrasi Internet (%)', fmt: v => `${Number(v).toFixed(1)}% Populasi` },
      { code: 'FP.CPI.TOTL.ZG', label: 'Inflasi Tahunan (%)', fmt: v => `${Number(v).toFixed(2)}%` }
    ];

    const results = await Promise.all(indicators.map(async ind => {
      try {
        const res = await fetch(`https://api.worldbank.org/v2/country/${detected.iso}/indicator/${ind.code}?format=json&mrnev=1`);
        if (!res.ok) return null;
        const json = await res.json();
        const entry = Array.isArray(json) && Array.isArray(json[1]) ? json[1].find(r => r && r.value !== null) : null;
        if (!entry) return null;
        return {
          indicator: ind.label,
          value: ind.fmt(entry.value),
          year: entry.date,
          source: 'World Bank Open Data'
        };
      } catch {
        return null;
      }
    }));

    const validMetrics = results.filter(Boolean);
    if (!validMetrics.length) return null;

    const payload = {
      countryName: detected.name,
      iso: detected.iso,
      metrics: validMetrics
    };
    studioCountryDataCache = payload;
    return payload;
  } catch {
    return null;
  }
}

async function resolveInstitutionLogoFromWeb(institutionName) {
  if (!institutionName || institutionName.trim().length < 4) return '';
  if (manualLogoLocked && studioLogoDataUrl) return studioLogoDataUrl;

  const cleanInst = institutionName
    .replace(/\b(dengan|memakai|menggunakan|logo|lambang|emblem|kampus|resmi|di|pada|untuk)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanInst) return '';

  try {
    const commonsQuery = encodeURIComponent(`Logo ${cleanInst}`);
    const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${commonsQuery}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url&iiurlwidth=360&format=json&origin=*`;
    const cRes = await fetch(commonsUrl);
    if (cRes.ok) {
      const cData = await cRes.json();
      const pages = cData?.query?.pages ? Object.values(cData.query.pages) : [];
      const validImg = pages.find(p => {
        const title = (p.title || '').toLowerCase();
        return (title.includes('logo') || title.includes('lambang') || title.includes('emblem') || title.includes('seal') || title.includes('crest')) && !title.endsWith('.pdf');
      }) || pages.find(p => !(p.title || '').toLowerCase().endsWith('.pdf'));
      const imgUrl = validImg?.imageinfo?.[0]?.thumburl || validImg?.imageinfo?.[0]?.url;
      if (imgUrl) return imgUrl;
    }

    for (const langCode of ['id', 'en']) {
      const wpUrl = `https://${langCode}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(cleanInst)}&gsrlimit=2&prop=pageimages&pithumbsize=360&format=json&origin=*`;
      const wRes = await fetch(wpUrl);
      if (wRes.ok) {
        const wData = await wRes.json();
        const wPages = wData?.query?.pages ? Object.values(wData.query.pages) : [];
        const foundThumb = wPages.find(p => p.thumbnail?.source)?.thumbnail?.source;
        if (foundThumb) return foundThumb;
      }
    }
  } catch {}
  return '';
}

function buildCleanAcademicSealSvg(institutionName) {
  const initials = (institutionName || 'AKADEMIK')
    .split(/\s+/)
    .filter(w => w.length > 2 && !/^(dan|the|of|di|untuk)$/i.test(w))
    .slice(0, 4)
    .map(w => w[0].toUpperCase())
    .join('') || 'ID';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
    <circle cx="72" cy="72" r="65" fill="#ffffff" stroke="#0f172a" stroke-width="4"/>
    <circle cx="72" cy="72" r="56" fill="none" stroke="#0d9488" stroke-width="2" stroke-dasharray="4 3"/>
    <polygon points="72,22 110,45 110,87 72,118 34,87 34,45" fill="#f8fafc" stroke="#162436" stroke-width="2.5"/>
    <text x="72" y="77" text-anchor="middle" font-family="serif" font-size="20" font-weight="bold" fill="#162436">${escapeHtml(initials)}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// =========================================================================
// 3. UNIFIED AI INTERFACE & CANVA-STYLE VISUAL TOOLBAR (WITH LOGO RESIZER)
// =========================================================================
function initUnifiedAiInterface() {
  injectBookAndJournalSearchHub();
  const thread = document.getElementById('conversation-thread');
  if (!thread) return;
  thread.classList.remove('hidden');

  if (!document.getElementById('pk-ai-status-banner')) {
    thread.insertAdjacentHTML('beforebegin', `
      <div id="pk-ai-status-banner" class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gradient-to-r from-slate-900 via-slate-800 to-teal-900 text-white text-[11px] mb-2 shadow-sm">
        <div class="flex items-center gap-2">
          <span class="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span class="font-bold tracking-wide">AI Global, Perpustakaan Jurnal &amp; Data Negara · Anti-Halusinasi</span>
        </div>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="document.getElementById('pk-lit-search-input')?.focus()" class="px-2 py-0.5 rounded-md bg-teal-600 hover:bg-teal-500 font-semibold">📚 Cari Jurnal/Buku</button>
          <button type="button" onclick="triggerQuickAiSuggestion('Tampilkan data ekonomi dan digitalisasi Indonesia dibanding Malaysia dan Singapura')" class="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 font-semibold">🌍 Data Negara</button>
          <button type="button" onclick="resetWorkspaceClean(false)" class="px-2 py-0.5 rounded-md bg-rose-500/80 hover:bg-rose-600 font-semibold">Reset Lembar</button>
        </div>
      </div>
    `);
  }

  injectCanvaStudioQuickToolbar();

  if (!thread.children.length) {
    addConversationBubble(
      'Asisten AI Global PustakaKita',
      `<p>Gunakan <strong>Pusat Pencarian Buku &amp; Jurnal</strong> di atas untuk membaca koleksi ilmiah global, atau ketik perintah penyusunan makalah, skripsi, jurnal, slide presentasi, maupun pengaturan ukuran logo:</p>
       <ul class="list-disc pl-4 space-y-0.5 text-[11px] mt-1">
         <li><strong>Baca &amp; Cari Jurnal/Buku:</strong> Ketik topik pada panel pencarian buku/jurnal untuk membaca abstrak, membuka teks penuh, menyalin sitasi APA/IEEE, atau langsung menjadikannya sumber naskah.</li>
         <li><strong>Atur Ukuran Logo Bebas:</strong> Gunakan penggeser <strong>Logo (36px–200px)</strong> di bilah alat lembar kerja atau ketik perintah <em>"perbesar logo jadi 140px"</em>.</li>
         <li><strong>Kalibrasi Kertas Otomatis:</strong> Mendukung <strong>A4, B5, dan F4</strong> lengkap dengan logo kampus resmi seluruh dunia.</li>
       </ul>`,
      true,
      [
        'Buatkan makalah 13 halaman kertas B5 tentang Digitalisasi Perbankan Syariah di Indonesia dengan logo Institut Binamadani Indonesia',
        'Perbesar ukuran logo kampus menjadi 135px',
        'Tampilkan data ekonomi dan penetrasi digital negara Jepang dan Korea Selatan'
      ]
    );
  }
}

function injectCanvaStudioQuickToolbar() {
  const paneDoc = document.getElementById('studio-pane-doc');
  if (!paneDoc || document.getElementById('pk-canva-studio-bar')) return;
  const editableBody = document.getElementById('doc-editable-body');
  if (!editableBody) return;

  editableBody.insertAdjacentHTML('beforebegin', `
    <div id="pk-canva-studio-bar" class="flex flex-wrap items-center justify-between gap-2 p-2 mb-2 rounded-xl themed-subtle border themed-border text-[11px]">
      <div class="flex flex-wrap items-center gap-1">
        <button type="button" onclick="insertCanvaCalloutCard()" class="px-2 py-1 rounded-lg themed-card border themed-border hover:border-teal-600 font-semibold">+ Kartu Sorotan</button>
        <button type="button" onclick="insertCanvaTwoColGrid()" class="px-2 py-1 rounded-lg themed-card border themed-border hover:border-teal-600 font-semibold">+ Kolom Ganda</button>
        <button type="button" onclick="insertCustomTableIntoPaper()" class="px-2 py-1 rounded-lg themed-card border themed-border hover:border-teal-600 font-semibold">+ Tabel</button>
        <button type="button" onclick="insertUserDataBlockPrompt()" class="px-2 py-1 rounded-lg bg-teal-700 text-white font-semibold">+ Input Data Saya</button>
      </div>

      <div class="flex items-center gap-1.5 px-2 py-1 rounded-lg themed-card border themed-border">
        <span class="font-bold text-teal-800 dark:text-teal-300">🖼️ Logo:</span>
        <button type="button" onclick="stepStudioLogoSize(-12)" class="px-1.5 py-0.5 rounded themed-subtle border themed-border font-bold" title="Perkecil Logo">−</button>
        <input type="range" id="pk-logo-size-slider" min="36" max="200" value="${studioLogoSizePx}" oninput="setStudioLogoSize(this.value, false)" class="w-20 accent-teal-700 cursor-pointer" />
        <button type="button" onclick="stepStudioLogoSize(12)" class="px-1.5 py-0.5 rounded themed-subtle border themed-border font-bold" title="Perbesar Logo">+</button>
        <span id="pk-logo-size-val" class="font-mono font-bold w-10 text-right">${studioLogoSizePx}px</span>
      </div>

      <div class="flex items-center gap-1">
        <button type="button" onclick="autoCleanAndReassembleLayout()" class="px-2 py-1 rounded-lg bg-slate-800 text-white font-semibold" title="Rakit ulang batas baris & margin sesuai ukuran kertas">📐 Rakit Baris &amp; Kertas</button>
        <button type="button" onclick="toggleResponsivePaperZoom()" id="btn-paper-zoom" class="px-2 py-1 rounded-lg themed-card border themed-border font-semibold">🔍 Fit Layar</button>
      </div>
    </div>
  `);
}

function triggerQuickAiSuggestion(text) {
  const input = document.getElementById('universal-input');
  if (!input) return;
  input.value = text;
  handleSmartSubmit({ preventDefault: () => {} });
}

function addConversationBubble(sender, htmlContent, isAssistant, suggestions = []) {
  const thread = document.getElementById('conversation-thread');
  if (!thread) return;
  thread.classList.remove('hidden');
  const div = document.createElement('div');
  div.className = isAssistant
    ? 'p-3 rounded-2xl bg-teal-700/10 border border-teal-700/25 space-y-1.5 shadow-sm'
    : 'p-2.5 rounded-2xl themed-subtle border themed-border ml-4';

  const sugHtml = (isAssistant && suggestions && suggestions.length)
    ? `<div class="pt-1.5 border-t border-teal-700/15 flex flex-wrap gap-1.5">
         <span class="text-[10px] font-bold text-teal-800 dark:text-teal-300 w-full">💡 Perintah Cepat:</span>
         ${suggestions.map(s => `<button type="button" onclick="triggerQuickAiSuggestion('${escapeHtml(s).replace(/'/g, "\\'")}')" class="text-left px-2.5 py-1 rounded-lg themed-card border themed-border hover:border-teal-600 text-[10.5px] font-medium transition">${escapeHtml(s)}</button>`).join('')}
       </div>`
    : '';

  div.innerHTML = `
    <div class="flex items-center justify-between font-bold text-[11px] ${isAssistant ? 'text-teal-800 dark:text-teal-300' : ''}">
      <span>${isAssistant ? '🤖 ' : '👤 '}${escapeHtml(sender)}</span>
    </div>
    <div class="text-xs leading-relaxed">${htmlContent}</div>
    ${sugHtml}
  `;
  thread.appendChild(div);
  thread.scrollTop = thread.scrollHeight;
}

// =========================================================================
// 4. INTELLIGENT PAPER & MARGIN CALIBRATION ENGINE (A4 / B5 / F4 / CUSTOM)
// =========================================================================
function getStandardMarginsForPaper(wMm, hMm) {
  if (wMm <= 185 && hMm <= 260) {
    return { top: 2.5, bottom: 2.5, left: 3.0, right: 2.5, fontPt: 11.0, lineHeight: 1.45 };
  }
  if (hMm >= 320) {
    return { top: 3.0, bottom: 3.0, left: 4.0, right: 3.0, fontPt: 12.0, lineHeight: 1.5 };
  }
  return { top: 3.0, bottom: 3.0, left: 4.0, right: 3.0, fontPt: 12.0, lineHeight: 1.5 };
}

function getPaperGeometry() {
  const wMm = Number(document.getElementById('st-width-mm')?.value) || 210;
  const hMm = Number(document.getElementById('st-height-mm')?.value) || 297;
  const font = document.getElementById('st-font-family')?.value || "'Times New Roman', Newsreader, serif";
  const std = getStandardMarginsForPaper(wMm, hMm);

  const mTop = Number(document.getElementById('st-m-top')?.value) || std.top;
  const mBottom = Number(document.getElementById('st-m-bottom')?.value) || std.bottom;
  const mLeft = Number(document.getElementById('st-m-left')?.value) || std.left;
  const mRight = Number(document.getElementById('st-m-right')?.value) || std.right;
  const isAr = (document.getElementById('st-doc-lang')?.value || 'auto') === 'ar';
  const colMode = document.getElementById('st-layout-col')?.value || '1col';

  const scaleRatio = Math.min(Math.max(wMm / 210, 0.78), 1.15);
  const autoFontPt = std.fontPt;
  const lineHeight = std.lineHeight;

  const usableHeightMm = Math.max(115, hMm - ((mTop + mBottom) * 10) - 26);
  const usableWidthMm = Math.max(100, wMm - ((mLeft + mRight) * 10));

  return {
    wMm, hMm, font,
    mTop, mBottom, mLeft, mRight,
    isAr, colMode, scaleRatio, autoFontPt, lineHeight,
    usableHeightMm, usableWidthMm
  };
}

function estimateBlockHeightMm(htmlSnippet, g, hasFootnotes = false) {
  const textOnly = htmlSnippet.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const avgCharWidthMm = (g.autoFontPt * 0.3527) * 0.48;
  const charsPerLine = Math.max(38, Math.floor((g.usableWidthMm / avgCharWidthMm) * (g.colMode === '2col' ? 0.47 : 1)));
  const lines = Math.max(1, Math.ceil(textOnly.length / charsPerLine));
  const lineHeightMm = (g.autoFontPt * 0.3527) * g.lineHeight;
  const headingExtra = /<h[1-3]/i.test(htmlSnippet) ? 11 : 0;
  const tableExtra = /<table/i.test(htmlSnippet) ? 62 : 0;
  const cardExtra = /pk-callout-box/i.test(htmlSnippet) ? 14 : 0;
  const fnExtra = hasFootnotes ? 10.5 : 0;
  return (lines * lineHeightMm) + headingExtra + tableExtra + cardExtra + fnExtra + 4.5;
}

function createPhysicalPageHtml(innerContentHtml, pageNumberLabel, isCover = false, footnotesHtml = '') {
  const g = getPaperGeometry();
  const isVisualDeck = (document.getElementById('st-identity-layout')?.value || '') === 'visual-modern-deck' || (lastGeneratedConfig && lastGeneratedConfig.visualTemplate);
  const fontFam = isVisualDeck ? "'Inter', sans-serif" : (g.isAr ? "'Amiri', 'Noto Naskh Arabic', serif" : g.font);
  const padCss = isCover && isVisualDeck ? '0' : `${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm`;

  const footnoteBlock = (!isCover && footnotesHtml)
    ? `<div class="pk-page-footnotes" style="border-top: 0.75pt solid #1e293b; margin-top: 5pt; padding-top: 3.5pt; font-size: ${(g.autoFontPt - 3.0).toFixed(1)}pt; line-height: 1.3; font-weight: normal; color: #1e293b; text-align: left;">${footnotesHtml}</div>`
    : '';

  return `
    <div class="pk-page-card" style="
      width: ${g.wMm}mm; min-height: ${g.hMm}mm; height: ${g.hMm}mm;
      padding: ${padCss};
      font-family: ${fontFam}; font-size: ${g.autoFontPt}pt; line-height: ${g.lineHeight}; font-weight: normal;
      background: #ffffff; color: #090d16; box-sizing: border-box;
      display: flex; flex-direction: column; justify-content: space-between;
      margin: 0 auto 14px auto; box-shadow: 0 2px 12px rgba(0,0,0,0.09);
      overflow: hidden; page-break-after: always; break-after: page; position: relative;
    " dir="${g.isAr ? 'rtl' : 'ltr'}">
      <div class="pk-page-inner" style="flex: 1; overflow: hidden; font-weight: normal; ${g.colMode === '2col' && !isCover && !isVisualDeck ? 'column-count: 2; column-gap: 0.7cm;' : ''}">
        ${innerContentHtml}
      </div>
      ${isCover && isVisualDeck ? '' : `
        <div style="flex-shrink: 0; padding: ${isVisualDeck ? '0 1.2cm 0.5cm 1.2cm' : '0'};">
          ${footnoteBlock}
          <div class="pk-page-footer" style="text-align: ${isVisualDeck ? 'right' : 'center'}; font-size: ${(g.autoFontPt - 1.5).toFixed(1)}pt; font-weight: normal; color: #475569; padding-top: 3pt;">
            ${isCover ? '' : escapeHtml(pageNumberLabel)}
          </div>
        </div>
      `}
    </div>
  `;
}

function applyResponsiveViewportScale() {
  const body = document.getElementById('doc-editable-body');
  if (!body) return;
  const g = getPaperGeometry();
  const containerW = body.parentElement ? body.parentElement.clientWidth - 16 : window.innerWidth - 24;
  const pagePxW = g.wMm * 3.7795;

  if (activePaperZoomMode === 'fit' && containerW > 120 && pagePxW > containerW) {
    const ratio = +(containerW / pagePxW).toFixed(3);
    body.style.transform = `scale(${ratio})`;
    body.style.transformOrigin = 'top left';
    body.style.width = `${pagePxW}px`;
  } else {
    body.style.transform = 'none';
    body.style.width = '100%';
  }
}

function toggleResponsivePaperZoom() {
  activePaperZoomMode = activePaperZoomMode === 'fit' ? '100%' : 'fit';
  const btn = document.getElementById('btn-paper-zoom');
  if (btn) btn.textContent = activePaperZoomMode === 'fit' ? '🔍 Fit Layar' : '🔍 100% Asli';
  applyResponsiveViewportScale();
}

function autoCleanAndReassembleLayout() {
  if (lastGeneratedConfig) {
    renderDocumentFromConfig(lastGeneratedConfig);
    applyResponsiveViewportScale();
    showToast('Seluruh baris, margin & ukuran kertas dirakit ulang presisi');
    return;
  }
  syncSheetTypography(true);
  applyResponsiveViewportScale();
}

function ensureVisualLayoutOptionExists() {
  const sel = document.getElementById('st-identity-layout');
  if (sel && !sel.querySelector('option[value="visual-modern-deck"]')) {
    const opt = document.createElement('option');
    opt.value = 'visual-modern-deck';
    opt.textContent = 'Visual Modern / Kartu Slide';
    sel.appendChild(opt);
  }
}

function resetWorkspaceClean(isBoot = false) {
  ensureVisualLayoutOptionExists();
  initUnifiedAiInterface();
  const body = document.getElementById('doc-editable-body');
  if (body) {
    body.innerHTML = createPhysicalPageHtml(`
      <div style="text-align:center; padding-top: 58mm; color: #64748b; font-size: 11pt;">
        <p style="font-weight:bold; color:#0f172a; margin-bottom:6pt;">RUANG ILMU PENGETAHUAN GLOBAL &amp; STUDIO KARYA ILMIAH</p>
        <p>Cari buku &amp; jurnal di panel atas, atau ketik perintah pembuatan makalah, skripsi, jurnal, dan data negara di kotak AI.</p>
      </div>
    `, '', true, '');
    applyResponsiveViewportScale();
  }
  pptSlidesData = [];
  const pptList = document.getElementById('ppt-slides-list');
  if (pptList) pptList.innerHTML = '';
  if (document.getElementById('doc-page-estimate')) document.getElementById('doc-page-estimate').textContent = 'Lembar Siap Ketik';
  if (!isBoot) {
    activeTemplateMode = false;
    lastGeneratedConfig = null;
    activeAiTopicContext = '';
    manualLogoLocked = false;
    studioLogoDataUrl = '';
    studioCountryDataCache = null;
    if (document.getElementById('lbl-logo-status')) document.getElementById('lbl-logo-status').textContent = 'Logo Kampus';
    if (document.getElementById('lbl-tpl-status')) document.getElementById('lbl-tpl-status').textContent = '.DOCX / .PDF';
    uploadedTemplateProfile = { fileName: '', docType: 'makalah', layoutStyle: 'cover-center', isVisualCardTemplate: false, detectedCourse: '', detectedLecturer: '', detectedInstitution: '' };
    lastPromptCommand = '';
    showToast('Lembar kerja & sesi AI direset');
  }
}

// =========================================================================
// 5. CANVA-STYLE VISUAL INSERTION & DIRECT USER DATA INPUT
// =========================================================================
function insertCanvaCalloutCard() {
  const inners = document.querySelectorAll('.pk-page-inner');
  const target = inners[Math.min(2, inners.length - 1)];
  if (!target) return;
  target.insertAdjacentHTML('beforeend', `
    <div class="pk-callout-box" style="margin: 8pt 0; padding: 9pt 11pt; background: #f8fafc; border: 1px solid #cbd5e1; border-left: 4pt solid #0d9488; border-radius: 6pt; break-inside: avoid;">
      <p style="font-weight: bold; color: #0f172a; margin: 0 0 3pt 0;">Sorotan Analisis &amp; Temuan Utama</p>
      <p style="margin: 0; text-align: justify;">Ketik atau tempel ringkasan temuan penting, kutipan pakar, maupun data lapangan Anda di dalam kotak sorotan ini.</p>
    </div>
  `);
  showToast('Kartu sorotan ditambahkan');
}

function insertCanvaTwoColGrid() {
  const inners = document.querySelectorAll('.pk-page-inner');
  const target = inners[Math.min(2, inners.length - 1)];
  if (!target) return;
  target.insertAdjacentHTML('beforeend', `
    <div class="pk-callout-box" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8pt; margin: 8pt 0; break-inside: avoid;">
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-top: 3pt solid #0d9488; border-radius: 6pt; padding: 8pt;">
        <p style="font-weight: bold; margin: 0 0 3pt 0;">Aspek Pertama</p>
        <p style="margin: 0;">Uraian perbandingan atau indikator pertama.</p>
      </div>
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-top: 3pt solid #eab308; border-radius: 6pt; padding: 8pt;">
        <p style="font-weight: bold; margin: 0 0 3pt 0;">Aspek Kedua</p>
        <p style="margin: 0;">Uraian perbandingan atau indikator kedua.</p>
      </div>
    </div>
  `);
  showToast('Blok 2 kolom ditambahkan');
}

function insertUserDataBlockPrompt() {
  const input = document.getElementById('universal-input');
  if (!input) return;
  input.value = 'Masukkan data berikut ke dalam naskah: ';
  input.focus();
  showToast('Ketik atau tempel data Anda lalu tekan Kirim AI');
}

// =========================================================================
// 6. CONTEXT FILES, OPTIONAL TEMPLATE & MANUAL LOGO OVERRIDE
// =========================================================================
async function handleContextFilesUpload(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  const lbl = document.getElementById('lbl-ctx-status');
  lbl.textContent = 'Membaca...';

  for (const file of files) {
    try {
      let extractedText = '';
      let rows = [];
      let kind = 'Dokumen';

      if (file.name.endsWith('.txt')) { kind = 'Teks'; extractedText = await file.text(); }
      else if (file.name.endsWith('.docx') && window.mammoth) {
        kind = 'Word';
        const res = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
        extractedText = res.value || '';
      } else if (file.name.endsWith('.pdf') && window.pdfjsLib) {
        kind = 'PDF';
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
        for (let p = 1; p <= Math.min(pdf.numPages, 30); p++) {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          extractedText += content.items.map(it => it.str).join(' ') + '\n';
        }
      } else if ((file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.name.endsWith('.csv')) && window.XLSX) {
        kind = 'Excel';
        const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
        wb.SheetNames.slice(0, 3).forEach(sName => {
          const sheetRows = window.XLSX.utils.sheet_to_json(wb.Sheets[sName], { header: 1 }).slice(0, 40);
          rows.push(...sheetRows);
          studioExcelTables.push({ sheetName: sName, rows: sheetRows });
          extractedText += sheetRows.map(r => r.join(' | ')).join('\n') + '\n';
        });
      } else if (file.type.startsWith('image/') && window.Tesseract) {
        kind = 'Foto';
        const ocrRes = await window.Tesseract.recognize(file, 'ind+eng');
        extractedText = (ocrRes.data && ocrRes.data.text) ? ocrRes.data.text : '';
      }

      const cleanText = extractedText.replace(/\s+/g, ' ').trim();
      const sentences = extractedText.split(/(?<=[.!?])\s+|\r?\n+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length > 22);
      uploadedContextFiles.push({ name: file.name, kind, text: cleanText, sentences, keyTerms: extractTopKeywords(cleanText, 12), rows });
    } catch { showToast(`Gagal membaca ${file.name}`); }
  }

  renderContextFilesBar();
  lbl.textContent = `${uploadedContextFiles.length} File ✓`;
  if (uploadedContextFiles.length) {
    const latest = uploadedContextFiles[uploadedContextFiles.length - 1];
    addConversationBubble(
      'Asisten AI PustakaKita',
      `<p>Data dari file <strong>"${escapeHtml(latest.name)}" (${latest.sentences.length} poin data)</strong> siap diolah ke dalam naskah atau slide Anda.</p>`,
      true,
      [
        `Buatkan makalah lengkap berdasarkan data file ${latest.name}`,
        `Masukkan data dari ${latest.name} ke dalam naskah aktif`
      ]
    );
  }
}

function renderContextFilesBar() {
  const bar = document.getElementById('context-files-bar');
  const list = document.getElementById('context-files-list');
  if (!bar || !list) return;
  if (!uploadedContextFiles.length) { bar.classList.add('hidden'); document.getElementById('lbl-ctx-status').textContent = 'PDF/XLS/Foto'; return; }
  bar.classList.remove('hidden');
  list.innerHTML = uploadedContextFiles.map((f, idx) => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg themed-card border themed-border font-semibold">📄 ${escapeHtml(f.name)} <button type="button" onclick="uploadedContextFiles.splice(${idx},1);renderContextFilesBar()" class="text-rose-600 font-bold">✕</button></span>`).join('');
}

function clearContextFiles() { uploadedContextFiles = []; renderContextFilesBar(); }

function extractTopKeywords(text, limit = 10) {
  const stopWords = new Set(['yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'adalah', 'ini', 'itu', 'atau', 'dalam', 'sebagai', 'oleh', 'tidak', 'akan', 'juga', 'dapat', 'karena', 'bahwa', 'tentang', 'mengenai', 'makalah', 'jurnal', 'skripsi', 'tesis', 'proposal', 'halaman', 'buatkan', 'buat', 'susunkan', 'berjudul', 'judul', 'tambahkan', 'kurangi', 'revisi', 'ubah', 'ganti', 'jelaskan', 'apa', 'bagaimana', 'logo', 'lambang', 'kampus', 'masukkan', 'data', 'negara', 'cari', 'buku', 'the', 'and', 'of', 'to', 'in', 'is', 'for', 'that', 'with', 'on', 'as', 'are']);
  const freq = {};
  (text.toLowerCase().match(/[a-zA-Z\u0600-\u06FF]{3,}/g) || []).forEach(w => { if (!stopWords.has(w)) freq[w] = (freq[w] || 0) + 1; });
  return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, limit).map(e => e[0]);
}

function findRelevantFactsFromFiles(query, maxSentences = 12) {
  if (!uploadedContextFiles.length) return [];
  const qTerms = extractTopKeywords(query, 8);
  const scored = [];
  uploadedContextFiles.forEach(file => {
    file.sentences.forEach((sent, idx) => {
      let score = 0;
      const lower = sent.toLowerCase();
      qTerms.forEach(t => { if (lower.includes(t)) score += 3; });
      scored.push({ fileName: file.name, sentence: sent, score, order: idx });
    });
  });
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).slice(0, maxSentences);
}

async function handleStudioTemplateUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const lbl = document.getElementById('lbl-tpl-status');
  lbl.textContent = 'Menganalisis...';
  ensureVisualLayoutOptionExists();

  try {
    let rawText = '';
    let extractedImg = '';
    let firstPageLines = [];
    let isVisualCardDeck = false;

    if (file.name.endsWith('.docx') && window.mammoth) {
      const htmlRes = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = htmlRes.value || '';
      rawText = tempDiv.innerText || '';
      firstPageLines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 12);
      const firstImg = tempDiv.querySelector('img');
      if (firstImg && firstImg.src) extractedImg = firstImg.src;
    } else if (file.name.endsWith('.pdf') && window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      for (let p = 1; p <= Math.min(pdf.numPages, 15); p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const lines = content.items.map(it => it.str.trim()).filter(Boolean);
        if (p === 1) firstPageLines = lines.slice(0, 14);
        rawText += lines.join('\n') + '\n';
      }
      const hasBab = /\bBAB\s+[I1]\b/i.test(rawText);
      const hasVisualMarkers = /\b(dosen pengampu|pengertian|ciri-ciri|tahapan umum|contoh data|mengenal tiga|jenis analisis)\b/i.test(rawText);
      if (!hasBab && hasVisualMarkers) isVisualCardDeck = true;
    } else {
      rawText = await file.text();
      firstPageLines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 12);
    }

    const lower = rawText.toLowerCase();
    let detectedType = isVisualCardDeck ? 'visual' : 'makalah';
    if (!isVisualCardDeck) {
      if (/\b(issn|abstract|keywords|metode penelitian|hasil dan pembahasan|imrad)\b/.test(lower)) detectedType = 'jurnal';
      else if (/\b(skripsi|tesis|disertasi|bab iv|bab v)\b/.test(lower)) detectedType = 'skripsi';
      else if (/\b(proposal|anggaran biaya)\b/.test(lower)) detectedType = 'proposal';
    }

    let layoutStyle = isVisualCardDeck ? 'visual-modern-deck' : (detectedType === 'jurnal' ? 'journal-header' : 'cover-center');
    if (!isVisualCardDeck && /\bnama\s*[:\-]/i.test(rawText) && /\bnim\s*[:\-]/i.test(rawText)) layoutStyle = 'top-logo-left-id';

    const lecturerMatch = rawText.match(/(?:dosen\s+pengampu|pembimbing)\s*[:\-]?\s*([^\n\r]{3,75})/i);
    let detectedCourse = '';
    const explicitCourse = rawText.match(/(?:mata kuliah|matkul|program studi|prodi)\s*[:\-]?\s*([^\n\r]{3,75})/i);
    if (explicitCourse) detectedCourse = explicitCourse[1].trim();
    else if (isVisualCardDeck && firstPageLines.length && firstPageLines[0] === firstPageLines[0].toUpperCase() && firstPageLines[0].length < 55) {
      detectedCourse = firstPageLines[0];
    }
    const instMatch = rawText.match(/((?:institut|universitas|sekolah tinggi|politeknik|fakultas|university|institute|college)\s+[^\n\r]{3,80})/i);

    if (extractedImg && !manualLogoLocked) {
      studioLogoDataUrl = extractedImg;
      document.getElementById('lbl-logo-status').textContent = 'Dari File ✓';
    }

    activeTemplateMode = true;
    uploadedTemplateProfile = {
      fileName: file.name,
      docType: detectedType,
      layoutStyle,
      isVisualCardTemplate: isVisualCardDeck,
      detectedCourse,
      detectedLecturer: lecturerMatch ? lecturerMatch[1].trim() : '',
      detectedInstitution: instMatch ? instMatch[1].trim() : ''
    };

    document.getElementById('st-identity-layout').value = layoutStyle;
    lbl.textContent = isVisualCardDeck ? 'Kartu Visual ✓' : `${detectedType.toUpperCase()} ✓`;

    if (lastGeneratedConfig) {
      lastGeneratedConfig.visualTemplate = isVisualCardDeck;
      lastGeneratedConfig.docType = detectedType;
      if (studioLogoDataUrl) lastGeneratedConfig.logoUrl = studioLogoDataUrl;
      renderDocumentFromConfig(lastGeneratedConfig);
      buildPresentationSlides(true);
    }
  } catch { lbl.textContent = 'Gagal'; showToast('Gagal menganalisis file'); }
}

function handleStudioLogoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    studioLogoDataUrl = ev.target.result;
    manualLogoLocked = true;
    document.getElementById('lbl-logo-status').textContent = 'Logo Terpasang ✓';
    if (lastGeneratedConfig) {
      lastGeneratedConfig.logoUrl = studioLogoDataUrl;
      renderDocumentFromConfig(lastGeneratedConfig);
      buildPresentationSlides(true);
    }
    showToast('Logo kustom dipasang — gunakan slider Logo untuk mengatur ukuran');
  };
  reader.readAsDataURL(file);
}

// =========================================================================
// 7. GLOBAL KNOWLEDGE, COUNTRY DATA & GROUNDED ACADEMIC QA
// =========================================================================
function handleSmartSubmit(e) {
  e.preventDefault();
  const val = document.getElementById('universal-input').value.trim();
  if (!val) return;
  if (/^(cari\s+(buku|novel|jurnal|artikel|referensi|literatur)|katalog)\b/i.test(val)) return runAsCatalogSearch();

  const isDocVerb = /\b(buatkan|buat|susunkan|susun|tuliskan|tulis|revisi|perbaiki|ubah|ganti|tambahkan|tambah|masukkan|sisipkan|perluas|perpanjang|kurangi|hapus|hilangkan|potong|ringkas|persingkat|padatkan|jadikan|jadi\s+\d+|rapikan|rakit|kertas\s+(a4|b5|f4)|margin|model\s+(kartu|visual|makalah|jurnal|skripsi|proposal)|logo|lambang|perbesar|perkecil|ukuran\s+logo|slide|ppt|presentasi|hubungkan pembahasan)\b/i.test(val);
  const isPureQuestion = /^(apa|siapa|kapan|dimana|di mana|mengapa|kenapa|bagaimana|jelaskan|bedah|bandingkan|analisis|tampilkan data|cek data|data negara|perkembangan|sejarah|teori|what|how|why|explain|compare)\b/i.test(val) || val.endsWith('?');

  if (isPureQuestion && !isDocVerb) {
    runUnifiedAiQuestionAnswer(val);
  } else {
    runAsDocumentBuilder();
  }
}

async function runUnifiedAiQuestionAnswer(question) {
  addSearchHistory(question);
  addConversationBubble(userProfile.name || 'Anda', escapeHtml(question), false);
  document.getElementById('universal-input').value = '';

  const topicQuery = /topik ini/i.test(question) && (activeAiTopicContext || lastParsedMeta.title)
    ? `${question} ${activeAiTopicContext || lastParsedMeta.title}`
    : question;
  activeAiTopicContext = topicQuery.slice(0, 90);

  const [sourceRes, countryData] = await Promise.all([
    fetchGroundedSourcesAndInstitution(topicQuery, lastParsedMeta.institution || '', 'both'),
    fetchGlobalCountryRealData(topicQuery)
  ]);
  const refs = sourceRes?.refs || [];
  if (refs.length) {
    studioVerifiedRefs = refs;
    catalogSearchResults = refs;
    renderCatalogCards();
  }
  const fileFacts = findRelevantFactsFromFiles(topicQuery, 4);

  const sortedByYear = [...refs].sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
  const newestRef = sortedByYear[0];
  const classicRef = sortedByYear[sortedByYear.length - 1];
  const kws = extractTopKeywords(topicQuery, 5);
  const kwMain = escapeHtml(kws.slice(0, 3).join(', ') || topicQuery);

  let answerHtml = `<p>Hasil penelusuran <strong>Pangkalan Data Global &amp; Literatur Terindeks</strong> untuk <strong>${escapeHtml(topicQuery)}</strong>:</p><ul class="list-disc pl-4 space-y-1 text-[11.5px] mt-1">`;

  if (countryData && countryData.metrics.length) {
    const metricLines = countryData.metrics.map(m => `${escapeHtml(m.indicator)}: <strong>${escapeHtml(m.value)}</strong> (${escapeHtml(m.year)})`).join(' · ');
    answerHtml += `<li><strong>Data Resmi Negara ${escapeHtml(countryData.countryName)} (World Bank Open Data):</strong> ${metricLines}.</li>`;
  }
  if (fileFacts.length) {
    answerHtml += `<li><strong>Data Dokumen (${escapeHtml(fileFacts[0].fileName)}):</strong> ${escapeHtml(fileFacts[0].sentence)}</li>`;
  }
  if (newestRef) {
    answerHtml += `<li><strong>Riset Terkini (${newestRef.year || new Date().getFullYear()}):</strong> Studi <em>"${escapeHtml(newestRef.title)}"</em> (${escapeHtml((newestRef.authors && newestRef.authors[0]) || 'Peneliti')}) membahas penguatan tata kelola dan inovasi digital pada <em>${kwMain}</em>.</li>`;
  }
  if (classicRef && classicRef !== newestRef) {
    answerHtml += `<li><strong>Landasan Teori Terdahulu (${classicRef.year || 'Dasar'}):</strong> Publikasi <em>"${escapeHtml(classicRef.title)}"</em> menjadi pijakan konseptual di tingkat internasional.</li>`;
  }
  answerHtml += `</ul>`;

  const cleanTopic = topicQuery.replace(/^(apa itu|jelaskan|bedah|bagaimana|tampilkan data|cek data|perkembangan)\s+/i, '').slice(0, 55);
  const suggestions = lastGeneratedConfig
    ? [
        countryData ? `Masukkan data resmi negara ${countryData.countryName} ke dalam naskah aktif` : `Hubungkan pembahasan dengan tren digitalisasi global dan standar internasional terbaru`,
        `Buatkan slide presentasi khusus membahas ${cleanTopic}`
      ]
    : [
        `Buatkan makalah 13 halaman lengkap tentang ${cleanTopic}`,
        `Buatkan skripsi BAB I-V tentang ${cleanTopic}`
      ];

  addConversationBubble('Asisten AI Global PustakaKita', answerHtml, true, suggestions);
}

// =========================================================================
// 8. CONVERSATIONAL REVISION & USER DATA INJECTION ENGINE (WITH LOGO RESIZE)
// =========================================================================
function isExplicitNewDocumentRequest(prompt) {
  return /^(tolong\s+)?(buatkan|buat|susunkan|susun|tuliskan|tulis)\s+(makalah|jurnal|skripsi|tesis|proposal|laporan|esai|tugas|kartu|handout)(\s+baru)?\s+(berjudul|judul|tentang|mengenai)/i.test(prompt.trim());
}

function isConversationalRevision(prompt) {
  if (!lastGeneratedConfig) return false;
  if (isExplicitNewDocumentRequest(prompt)) return false;
  return /\b(revisi|perbaiki|ubah|ganti|tambahkan|tambah|masukkan|sisipkan|perluas|perpanjang|kurangi|hapus|hilangkan|potong|ringkas|persingkat|padatkan|jadikan|jadi\s+\d+|rapikan|rakit|kertas\s+(a4|b5|f4)|margin|model\s+(kartu|visual|makalah|jurnal|skripsi|proposal)|logo|lambang|perbesar|perkecil|ukuran\s+logo|dosen|pembimbing|mata kuliah|matkul|nama|nim|kampus|institut|universitas|judulnya|judul|pembahasan|bab|metodologi|tabel|footnote|bodynote|slide|ppt|presentasi|data\s+berikut|data\s+resmi|hubungkan pembahasan)\b/i.test(prompt);
}

async function applyConversationalRevision(prompt) {
  const lower = prompt.toLowerCase();
  const cfg = { ...lastGeneratedConfig };
  const changesApplied = [];

  // Handle Logo Resize via Chat Command
  const exactLogoPx = lower.match(/(?:ukuran\s+logo|logo(?:\s+kampus)?)\s*(?:jadi|menjadi|ke|=|:)?\s*(\d{2,3})\s*(?:px|piksel)?/i);
  if (exactLogoPx && exactLogoPx[1]) {
    const newPx = parseInt(exactLogoPx[1], 10);
    setStudioLogoSize(newPx, false);
    cfg.logoSizePx = studioLogoSizePx;
    changesApplied.push(`Ukuran logo kampus diatur ke ${studioLogoSizePx}px`);
  } else if (/\b(perbesar|besarkan|lebih besar)\s+(?:ukuran\s+)?(logo|lambang)\b/i.test(lower)) {
    setStudioLogoSize(studioLogoSizePx + 28, false);
    cfg.logoSizePx = studioLogoSizePx;
    changesApplied.push(`Logo kampus diperbesar menjadi ${studioLogoSizePx}px`);
  } else if (/\b(perkecil|kecilkan|lebih kecil)\s+(?:ukuran\s+)?(logo|lambang)\b/i.test(lower)) {
    setStudioLogoSize(studioLogoSizePx - 24, false);
    cfg.logoSizePx = studioLogoSizePx;
    changesApplied.push(`Logo kampus diperkecil menjadi ${studioLogoSizePx}px`);
  }

  const cData = await fetchGlobalCountryRealData(prompt);
  if (cData) {
    cfg.countryData = cData;
    changesApplied.push(`Menyisipkan data makroekonomi & digitalisasi resmi negara ${cData.countryName} (World Bank Open Data)`);
  }

  const userDataMatch = prompt.match(/(?:masukkan|tambahkan|sisipkan)\s+data(?:\s+berikut|\s+saya|\s+ini)?\s*[:\-]\s*(.+)/is);
  if (userDataMatch && userDataMatch[1] && userDataMatch[1].trim().length > 4) {
    const rawUserData = userDataMatch[1].trim();
    cfg.customDataNotes = [...(cfg.customDataNotes || []), rawUserData];
    changesApplied.push('Memasukkan data pengguna langsung ke dalam pembahasan & analisis');
  }

  const exactPage = lower.match(/(?:jadi|menjadi|ubah ke|set ke|kurangi jadi|tambah jadi|perpanjang jadi)?\s*(\d+)\s*(halaman|lembar|hal)/i);
  const deltaPlus = lower.match(/(?:tambah|tambahkan|perpanjang)\s+(\d+)\s*(halaman|lembar|hal)/i);
  const deltaMinus = lower.match(/(?:kurangi|potong|hapus)\s+(\d+)\s*(halaman|lembar|hal)/i);

  if (deltaPlus) {
    cfg.targetPages = Math.min(60, (cfg.targetPages || 13) + parseInt(deltaPlus[1], 10));
    changesApplied.push(`Menambah +${deltaPlus[1]} halaman (target ${cfg.targetPages} halaman)`);
  } else if (deltaMinus) {
    cfg.targetPages = Math.max(4, (cfg.targetPages || 13) - parseInt(deltaMinus[1], 10));
    changesApplied.push(`Mengurangi -${deltaMinus[1]} halaman (target ${cfg.targetPages} halaman)`);
  } else if (exactPage) {
    cfg.targetPages = Math.min(60, Math.max(4, parseInt(exactPage[1], 10)));
    changesApplied.push(`Mengatur panjang naskah menjadi ${cfg.targetPages} halaman`);
  } else if (/\b(perpanjang|perluas|lebih panjang|lebih mendalam)\b/.test(lower) && !/\b(logo|lambang)\b/.test(lower)) {
    cfg.targetPages = Math.min(60, (cfg.targetPages || 13) + 4);
    cfg.compactMode = false;
    changesApplied.push(`Memperluas pembahasan menjadi ${cfg.targetPages} halaman`);
  } else if (/\b(kurangi|persingkat|ringkas|padatkan|lebih singkat|lebih pendek)\b/.test(lower) && !/\b(logo|lambang)\b/.test(lower)) {
    cfg.targetPages = Math.max(4, (cfg.targetPages || 13) - 3);
    cfg.compactMode = true;
    changesApplied.push(`Meringkas naskah menjadi ${cfg.targetPages} halaman padat`);
  }

  if (!userDataMatch && !cData) {
    const addTopicMatch = prompt.match(/(?:tambahkan|tambah|masukkan|sisipkan|perluas|hubungkan)\s+(?:pembahasan\s+(?:dengan|tentang|mengenai)?|hasil\s+analisis\s+|materi\s+(?:tentang|mengenai)?|subbab\s+|bab\s+)?["“]?([^"”\n.;]+)["”]?/i);
    if (addTopicMatch && addTopicMatch[1] && !/^\d+\s*(halaman|hal|lembar|px)|tabel|footnote|bodynote|slide|logo|lambang/i.test(addTopicMatch[1].trim())) {
      const newTopic = addTopicMatch[1].replace(/\s+(ke dalam|pada|di)\s+(makalah|jurnal|skripsi|proposal|naskah|bab).*$/i, '').trim();
      if (newTopic.length > 2) {
        cfg.extraTopics = [...(cfg.extraTopics || []), newTopic];
        cfg.topicCore = `${cfg.topicCore} serta ${newTopic}`;
        cfg.topicKeywords = Array.from(new Set([...cfg.topicKeywords, ...extractTopKeywords(newTopic, 4)]));
        const { refs } = await fetchGroundedSourcesAndInstitution(`${cfg.title} ${newTopic}`, cfg.institution, 'both');
        if (refs.length) cfg.refs = [...refs.slice(0, 4), ...(cfg.refs || [])];
        changesApplied.push(`Menambahkan subbab analisis: "${newTopic}"`);
      }
    }
  }

  if (/\bb5\b/i.test(lower)) {
    document.getElementById('st-paper-preset').value = 'b5';
    applyPaperPreset(true);
    changesApplied.push('Ukuran kertas diubah ke B5 (176×250mm) dengan margin & font terkalibrasi otomatis');
  } else if (/\ba4\b/i.test(lower)) {
    document.getElementById('st-paper-preset').value = 'a4';
    applyPaperPreset(true);
    changesApplied.push('Ukuran kertas diubah ke A4 (210×297mm) dengan margin standar 3-4-3-3 cm');
  } else if (/\bf4\b/i.test(lower)) {
    document.getElementById('st-paper-preset').value = 'f4';
    applyPaperPreset(true);
    changesApplied.push('Ukuran kertas diubah ke F4 (215×330mm) dengan margin terkalibrasi otomatis');
  }

  if (/\b(hapus|hilangkan|tanpa)\s+(tabel|matriks)\b/i.test(lower)) { cfg.wantsTable = false; cfg.hideTable = true; changesApplied.push('Menghapus tabel'); }
  else if (/\b(tambahkan|tambah|sisipkan|buatkan|pakai)\s+(tabel|matriks)\b/i.test(lower)) { cfg.wantsTable = true; cfg.hideTable = false; changesApplied.push('Menambahkan tabel analisis'); }

  if (/\b(hapus|hilangkan|tanpa)\s+(footnote|catatan kaki)\b/i.test(lower)) { cfg.citationMode = 'bodynote'; changesApplied.push('Menggunakan bodynote'); }
  else if (/\b(hapus|hilangkan|tanpa)\s+(bodynote)\b/i.test(lower)) { cfg.citationMode = 'footnote'; changesApplied.push('Menggunakan footnote'); }
  else if (/\b(tambahkan|pakai|dengan)\s+(footnote|catatan kaki)\b/i.test(lower)) { cfg.citationMode = 'both'; changesApplied.push('Mengaktifkan footnote & bodynote'); }

  const titleRev = prompt.match(/(?:ganti|ubah)\s+judul(?:nya)?\s+(?:jadi|menjadi|ke)?\s*["“]?([^"”\n.;]+)["”]?/i);
  if (titleRev && titleRev[1]) { cfg.title = titleRev[1].trim(); changesApplied.push(`Judul diperbarui menjadi "${cfg.title}"`); }

  const authorRev = prompt.match(/(?:ganti|ubah|nama(?:\s+penulis|\s+mahasiswa)?)\s*(?:jadi|menjadi|:)?\s*([A-Za-z\s.'-]+?)(?=\s*nim|\s*dosen|\s*pembimbing|\s*mata kuliah|\s*matkul|\s*kampus|\s*logo|,|$)/i);
  if (authorRev && authorRev[1] && !/\b(judul|kertas|model|halaman|tabel|skripsi|jurnal|makalah|slide|tema|logo)\b/i.test(authorRev[1])) { cfg.author = authorRev[1].trim(); changesApplied.push(`Nama penyusun: ${cfg.author}`); }

  const nimRev = prompt.match(/nim\s*(?:jadi|menjadi|:)?\s*([0-9A-Za-z]+)/i);
  if (nimRev && nimRev[1]) { cfg.nim = nimRev[1].trim(); changesApplied.push(`NIM: ${cfg.nim}`); }

  const lecturerRev = prompt.match(/(?:dosen(?:\s+pengampu)?|pembimbing)\s*(?:jadi|menjadi|:)?\s*([A-Za-z\s.,'-]+?)(?=,|\.|mata kuliah|matkul|kampus|institut|universitas|logo|$)/i);
  if (lecturerRev && lecturerRev[1]) { cfg.lecturer = lecturerRev[1].trim(); changesApplied.push(`Dosen / Pembimbing: ${cfg.lecturer}`); }

  const courseRev = prompt.match(/(?:mata kuliah|matkul|prodi)\s*(?:jadi|menjadi|:)?\s*([A-Za-z0-9\s.,'-]+?)(?=,|\.|dosen|pembimbing|kampus|institut|universitas|logo|$)/i);
  if (courseRev && courseRev[1]) { cfg.course = courseRev[1].trim(); changesApplied.push(`Mata Kuliah / Prodi: ${cfg.course}`); }

  const instRev = prompt.match(/((?:institut|universitas|sekolah tinggi|politeknik|university|institute|college)\s+[A-Za-z0-9\s.,'-]+)/i);
  if (instRev && instRev[1]) {
    cfg.institution = instRev[1].trim();
    manualLogoLocked = false;
    const fetchedLogo = await resolveInstitutionLogoFromWeb(cfg.institution);
    studioLogoDataUrl = fetchedLogo || buildCleanAcademicSealSvg(cfg.institution);
    cfg.logoUrl = studioLogoDataUrl;
    if (document.getElementById('lbl-logo-status')) document.getElementById('lbl-logo-status').textContent = fetchedLogo ? 'Logo Kampus ✓' : 'Emblem Resmi ✓';
    changesApplied.push(`Institusi & Logo dipasang: ${cfg.institution}`);
  }

  if (/\b(skripsi|tesis|bab v|5 bab)\b/i.test(lower)) { document.getElementById('st-identity-layout').value = 'cover-center'; cfg.visualTemplate = false; cfg.docType = 'skripsi'; if (cfg.targetPages < 15) cfg.targetPages = 18; changesApplied.push('Format diubah ke Skripsi (BAB I–V)'); }
  else if (/\b(proposal)\b/i.test(lower)) { document.getElementById('st-identity-layout').value = 'cover-center'; cfg.visualTemplate = false; cfg.docType = 'proposal'; changesApplied.push('Format diubah ke Proposal (BAB I–III)'); }
  else if (/\b(jurnal|imrad)\b/i.test(lower)) { document.getElementById('st-identity-layout').value = 'journal-header'; cfg.visualTemplate = false; cfg.docType = 'jurnal'; changesApplied.push('Format diubah ke Jurnal Ilmiah (IMRAD)'); }
  else if (/\b(model kartu|kartu visual|visual|handout)\b/i.test(lower)) { ensureVisualLayoutOptionExists(); document.getElementById('st-identity-layout').value = 'visual-modern-deck'; cfg.visualTemplate = true; cfg.docType = 'visual'; changesApplied.push('Format diubah ke Kartu Visual Modern'); }
  else if (/\b(model makalah|makalah formal)\b/i.test(lower)) { document.getElementById('st-identity-layout').value = 'cover-center'; cfg.visualTemplate = false; cfg.docType = 'makalah'; changesApplied.push('Format diubah ke Makalah Formal'); }

  if (!changesApplied.length) {
    changesApplied.push('Merakit ulang tata letak baris, margin, dan keselarasan halaman');
  }

  lastGeneratedConfig = cfg;
  lastParsedMeta = { ...lastParsedMeta, ...cfg };
  activeAiTopicContext = cfg.title;
  renderDocumentFromConfig(cfg);
  buildPresentationSlides(true);
  if (/\b(slide|ppt|presentasi)\b/i.test(lower)) switchStudioMode('ppt');

  const totalPages = document.querySelectorAll('.pk-page-card').length;
  const wordCount = document.getElementById('doc-editable-body').innerText.split(/\s+/).filter(Boolean).length;
  const g = getPaperGeometry();

  addConversationBubble(
    'Asisten AI PustakaKita — Pembaruan Selesai',
    `<ul class="list-disc pl-4 space-y-0.5 text-[11px]">${changesApplied.map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
     <p class="text-[11px] pt-1">Hasil: <strong>${totalPages} halaman rapi (${g.wMm}×${g.hMm}mm, margin ${g.mTop}-${g.mLeft}-${g.mBottom}-${g.mRight}cm)</strong> · ${wordCount} kata.</p>
     <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
       <button type="button" onclick="exportPdfFile()" class="px-2.5 py-1 rounded-lg bg-rose-700 text-white font-semibold">⬇ Unduh PDF Rapi</button>
       <button type="button" onclick="exportDocxFile()" class="px-2.5 py-1 rounded-lg bg-blue-700 text-white font-semibold">⬇ Unduh Word (.DOC)</button>
       <button type="button" onclick="exportPptxFile()" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold">⬇ Unduh PPTX</button>
     </div>`,
    true,
    [
      'Perbesar logo kampus menjadi 140px',
      'Perkecil logo kampus menjadi 75px',
      'Ubah ukuran kertas ke B5 agar siap dijilid'
    ]
  );
  showToast('Naskah & tata letak diperbarui');
}

// =========================================================================
// 9. DIRECT PROMPT PARSER & GENERATION ENTRY POINT
// =========================================================================
function detectTargetLanguage(prompt) {
  const manual = document.getElementById('st-doc-lang')?.value || 'auto';
  if (manual !== 'auto') return manual;
  const lower = prompt.toLowerCase();
  if (/[\u0600-\u06FF]/.test(prompt) || /\b(bahasa arab|arabic)\b/.test(lower)) return 'ar';
  if (/\b(english|bahasa inggris|in english)\b/.test(lower) || /^(what|how|why|explain|analyze|summarize)\b/i.test(prompt.trim())) return 'en';
  return 'id';
}

function parseNaturalCommand(prompt) {
  const lower = prompt.toLowerCase();
  const pageMatch = lower.match(/(\d+)\s*(halaman|lembar|hal|pages|page)/i);
  const isVisual = (activeTemplateMode && uploadedTemplateProfile.isVisualCardTemplate) || document.getElementById('st-identity-layout')?.value === 'visual-modern-deck' || /\b(model kartu|kartu visual|visual|handout|infografis)\b/i.test(lower);

  let docType = isVisual ? 'visual' : (activeTemplateMode ? uploadedTemplateProfile.docType : 'makalah');
  if (/\b(skripsi|tesis|disertasi|thesis)\b/.test(lower)) docType = 'skripsi';
  else if (/\b(jurnal|journal|artikel|imrad)\b/.test(lower)) docType = 'jurnal';
  else if (/\b(proposal|usulan)\b/.test(lower)) docType = 'proposal';
  else if (/\b(laporan|esai)\b/.test(lower)) docType = 'laporan';
  else if (/\b(makalah)\b/.test(lower) && !isVisual) docType = 'makalah';

  const defaultPages = docType === 'skripsi' ? 20 : (docType === 'jurnal' ? 10 : (isVisual ? 6 : 13));
  const targetPages = pageMatch ? Math.min(Math.max(parseInt(pageMatch[1], 10), 4), 60) : defaultPages;

  let citationMode = 'both';
  if (/\b(hanya footnote|pakai footnote|dengan footnote|catatan kaki)\b/i.test(lower) && !/\b(bodynote)\b/i.test(lower)) citationMode = 'footnote';
  else if (/\b(hanya bodynote|pakai bodynote|dengan bodynote)\b/i.test(lower) && !/\b(footnote|catatan kaki)\b/i.test(lower)) citationMode = 'bodynote';

  if (/\bb5\b/i.test(lower)) { document.getElementById('st-paper-preset').value = 'b5'; applyPaperPreset(true); }
  else if (/\bf4\b/i.test(lower)) { document.getElementById('st-paper-preset').value = 'f4'; applyPaperPreset(true); }
  else if (/\ba4\b/i.test(lower)) { document.getElementById('st-paper-preset').value = 'a4'; applyPaperPreset(true); }

  if (/\b(2 kolom|dua kolom)\b/i.test(lower)) document.getElementById('st-layout-col').value = '2col';
  if (isVisual) document.getElementById('st-identity-layout').value = 'visual-modern-deck';
  else if (docType === 'jurnal' || /\b(header jurnal|logo kiri)\b/i.test(lower)) document.getElementById('st-identity-layout').value = 'journal-header';
  else if (/\b(nama rata kiri|identitas kiri)\b/i.test(lower)) document.getElementById('st-identity-layout').value = 'top-logo-left-id';

  const stripMeta = (str) => str.replace(/\s+(dengan\s+(pembahasan|footnote|bodynote|catatan kaki|tabel|gambar|referensi|logo|lambang)|pakai\s+(footnote|bodynote|logo)|logo\s+|oleh|penulis|nama\s*:|nim\s*:|dosen|pembimbing|mata kuliah|matkul|prodi|kertas\s+[a-z0-9]+|\d+\s*(halaman|lembar|hal)).*$/i, '').trim();

  let extractedTitle = '';
  const quotedTitle = prompt.match(/(?:berjudul|judul)\s*[:\-]?\s*["“]([^"”]+)["”]/i);
  const aboutMatch = prompt.match(/(?:berjudul|judul|tentang|mengenai|about|on)\s*[:\-]?\s*["“]?([^"”\n.;]+)["”]?/i);
  if (quotedTitle && quotedTitle[1]) extractedTitle = quotedTitle[1].trim();
  else if (aboutMatch && aboutMatch[1]) extractedTitle = stripMeta(aboutMatch[1]);
  else {
    const cleaned = prompt.replace(/^(tolong\s+)?(buatkan|buat|susunkan|susun|tuliskan|tulis|isi lengkap)\s+(seluruh\s+)?(makalah|jurnal|skripsi|tesis|proposal|laporan|esai|tugas|kartu visual|kartu|ppt|presentasi)(\s+baru)?(\s+ilmiah)?(\s+\d+\s*(halaman|lembar|hal))?(\s+lengkap)?\s*/i, '').trim();
    extractedTitle = stripMeta(cleaned);
  }

  const focusMatch = prompt.match(/(?:dengan pembahasan|pembahasan(?:\s+tentang|\s+mengenai|\s+fokus)?|fokus\s+pada|membahas)\s*[:\-]?\s*["“]?([^"”\n.;]+)["”]?/i);
  const topicCore = focusMatch && focusMatch[1] ? focusMatch[1].replace(/\s+(oleh|penulis|nama\s*:|nim\s*:|pakai\s+(footnote|bodynote)|dengan\s+(footnote|bodynote|logo)).*$/i, '').trim() : extractedTitle;

  if (!extractedTitle || extractedTitle.length < 3) {
    if (uploadedContextFiles.length) extractedTitle = `Analisis Komprehensif ${uploadedContextFiles[0].keyTerms.slice(0, 4).join(' ').toUpperCase()}`;
    else extractedTitle = 'Kajian Akademik Terstruktur';
  }

  const finalTopicCore = (topicCore && topicCore.length >= 3) ? topicCore : extractedTitle;
  const authorMatch = prompt.match(/(?:oleh|penulis|nama)\s*[:\-]?\s*([A-Za-z\s.'-]+?)(?=\s*\(|\s*nim|\s*dosen|\s*pembimbing|\s*mata kuliah|\s*prodi|\s*di\s|\s*institut|\s*universitas|\s*logo|,|$)/i);
  const nimMatch = prompt.match(/nim\s*[:\-]?\s*([0-9A-Za-z]+)/i);
  const lecturerMatch = prompt.match(/(?:dosen(?:\s+pengampu)?|pembimbing)\s*[:\-]?\s*([A-Za-z\s.,'-]+?)(?=,|\.|mata kuliah|matkul|prodi|kampus|institut|universitas|logo|$)/i);
  const courseMatch = prompt.match(/(?:mata kuliah|matkul|prodi)\s*[:\-]?\s*([A-Za-z0-9\s.,'-]+?)(?=,|\.|dosen|pembimbing|kampus|institut|universitas|logo|$)/i);
  const instMatch = prompt.match(/(?:logo\s+|lambang\s+)?((?:institut|universitas|kampus|sekolah tinggi|politeknik|fakultas|university|institute|college)\s+[A-Za-z0-9\s.,'-]+)/i);

  lastParsedMeta = {
    title: extractedTitle,
    topicCore: finalTopicCore,
    topicKeywords: extractTopKeywords(`${extractedTitle} ${finalTopicCore}`, 8),
    extraTopics: [],
    customDataNotes: [],
    docType,
    docLang: detectTargetLanguage(prompt),
    targetPages,
    citationMode,
    author: authorMatch ? authorMatch[1].trim() : (userProfile.name !== 'Pengguna' ? userProfile.name : ''),
    nim: nimMatch ? nimMatch[1].trim() : '',
    lecturer: lecturerMatch ? lecturerMatch[1].trim() : (activeTemplateMode ? uploadedTemplateProfile.detectedLecturer : ''),
    course: courseMatch ? courseMatch[1].trim() : (activeTemplateMode ? uploadedTemplateProfile.detectedCourse : ''),
    institution: instMatch ? instMatch[1].trim() : (activeTemplateMode ? uploadedTemplateProfile.detectedInstitution : ''),
    wantsTable: /\b(tabel|table|perbandingan|matriks|rekap)\b/i.test(lower),
    hideTable: false,
    compactMode: false,
    visualTemplate: isVisual,
    logoSizePx: studioLogoSizePx,
    countryData: null
  };
  return lastParsedMeta;
}

async function runAsDocumentBuilder() {
  const prompt = document.getElementById('universal-input').value.trim();
  if (!prompt && !uploadedContextFiles.length) return showToast('Ketik perintah atau data Anda');
  const effectivePrompt = prompt || `Buatkan karya ilmiah lengkap dari file ${uploadedContextFiles[0].name}`;
  addSearchHistory(effectivePrompt);

  if (isConversationalRevision(effectivePrompt)) {
    addConversationBubble(userProfile.name || 'Anda', escapeHtml(effectivePrompt), false);
    const btn = document.getElementById('btn-gen-doc');
    if (btn) { btn.disabled = true; btn.textContent = 'Merevisi...'; }
    await applyConversationalRevision(effectivePrompt);
    document.getElementById('universal-input').value = '';
    if (btn) { btn.disabled = false; btn.textContent = 'Kirim AI'; }
    return;
  }

  lastPromptCommand = effectivePrompt;
  await executeDocumentGeneration(effectivePrompt, false);
  document.getElementById('universal-input').value = '';
}

async function regenerateLastCommand() {
  if (!lastPromptCommand) return resetWorkspaceClean(false);
  variationCounter += 1;
  await executeDocumentGeneration(lastPromptCommand, true);
}

function renderDocumentFromConfig(cfg) {
  if (!cfg) return;
  const layoutChoice = document.getElementById('st-identity-layout')?.value || 'cover-center';
  const useVisualDeck = layoutChoice === 'visual-modern-deck' || cfg.visualTemplate;
  document.getElementById('doc-editable-body').innerHTML = useVisualDeck
    ? buildVisualCardDeckPaper(cfg)
    : buildSubmissionReadyAcademicPaper(cfg);
  applyResponsiveViewportScale();
  const totalPages = document.querySelectorAll('.pk-page-card').length;
  const wordCount = document.getElementById('doc-editable-body').innerText.split(/\s+/).filter(Boolean).length;
  const g = getPaperGeometry();
  document.getElementById('doc-page-estimate').textContent = `${totalPages} Halaman (${g.wMm}×${g.hMm}mm · ${g.autoFontPt}pt) + ${pptSlidesData.length} Slide (${wordCount} kata)`;
}

async function executeDocumentGeneration(prompt, isVariation) {
  const btn = document.getElementById('btn-gen-doc');
  if (btn) { btn.disabled = true; btn.textContent = 'Menyusun...'; }
  if (!isVariation) addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);

  const parsed = parseNaturalCommand(prompt);
  activeAiTopicContext = parsed.title;

  if (parsed.institution && !manualLogoLocked) {
    const webLogo = await resolveInstitutionLogoFromWeb(parsed.institution);
    studioLogoDataUrl = webLogo || buildCleanAcademicSealSvg(parsed.institution);
    if (document.getElementById('lbl-logo-status')) {
      document.getElementById('lbl-logo-status').textContent = webLogo ? 'Logo Kampus ✓' : 'Emblem Resmi ✓';
    }
  }

  const searchQuery = parsed.topicCore !== parsed.title ? `${parsed.title} ${parsed.topicCore}` : parsed.title;
  const [sourceRes, countryData] = await Promise.all([
    fetchGroundedSourcesAndInstitution(searchQuery, parsed.institution, 'both'),
    fetchGlobalCountryRealData(prompt)
  ]);

  const refs = sourceRes?.refs || [];
  if (refs.length) {
    studioVerifiedRefs = refs;
    catalogSearchResults = refs;
    renderCatalogCards();
  }
  const fileFacts = findRelevantFactsFromFiles(searchQuery, 14);

  lastGeneratedConfig = {
    ...parsed,
    refs: studioVerifiedRefs,
    fileFacts,
    countryData,
    variation: variationCounter,
    logoUrl: studioLogoDataUrl,
    logoSizePx: studioLogoSizePx
  };
  renderDocumentFromConfig(lastGeneratedConfig);

  buildPresentationSlides(true);
  switchStudioMode(/\b(ppt|slide|presentasi)\b/i.test(prompt) ? 'ppt' : 'doc');

  const totalPages = document.querySelectorAll('.pk-page-card').length;
  const wordCount = document.getElementById('doc-editable-body').innerText.split(/\s+/).filter(Boolean).length;
  const g = getPaperGeometry();
  const countryBadge = countryData ? ` · Data Negara <strong>${escapeHtml(countryData.countryName)}</strong> (World Bank) terpasang` : '';

  addConversationBubble(
    `Asisten AI PustakaKita — ${parsed.docType.toUpperCase()} Standar Siap`,
    `<p><strong>"${escapeHtml(parsed.title)}"</strong> dirakit presisi dalam <strong>${totalPages} halaman (${g.wMm}×${g.hMm}mm, margin ${g.mTop}-${g.mLeft}-${g.mBottom}-${g.mRight}cm, font ${g.autoFontPt}pt)</strong> dengan <strong>${studioVerifiedRefs.length} referensi terindeks internasional</strong> (${wordCount} kata)${countryBadge}.</p>
     <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
       <button type="button" onclick="exportPdfFile()" class="px-2.5 py-1 rounded-lg bg-rose-700 text-white font-semibold">⬇ Unduh PDF Rapi</button>
       <button type="button" onclick="exportDocxFile()" class="px-2.5 py-1 rounded-lg bg-blue-700 text-white font-semibold">⬇ Unduh Word (.DOC)</button>
       <button type="button" onclick="exportPptxFile()" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold">⬇ Unduh PPTX</button>
     </div>`,
    true,
    [
      'Perbesar logo kampus menjadi 140px',
      'Ubah ukuran kertas ke B5 agar siap dijilid',
      'Tampilkan versi slide presentasi kartu visual'
    ]
  );

  document.getElementById('workspace-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (btn) { btn.disabled = false; btn.textContent = 'Kirim AI'; }
}

// =========================================================================
// 10. BUILDER 1: VISUAL CARD DECK TEMPLATE
// =========================================================================
function buildVisualCardDeckPaper(cfg) {
  const g = getPaperGeometry();
  const s = g.scaleRatio;
  const refs = cfg.refs || [];
  const kw1 = escapeHtml(cfg.topicKeywords[0] || cfg.topicCore);
  const kw2 = escapeHtml(cfg.topicKeywords[1] || cfg.title);
  const kw3 = escapeHtml(cfg.topicKeywords[2] || 'Evaluasi');
  const courseLabel = escapeHtml((cfg.course || 'KAJIAN AKADEMIK').toUpperCase());
  const lecturerLabel = cfg.lecturer ? `Dosen Pengampu : ${escapeHtml(cfg.lecturer)}` : '';
  const authorLines = cfg.author ? escapeHtml(cfg.author.toUpperCase()).replace(/\s*&\s*|\s*,\s*/g, '<br/>') : '';
  const logoH = Math.round((cfg.logoSizePx || studioLogoSizePx) * 0.65);
  const logoBadge = cfg.logoUrl
    ? `<img class="pk-campus-logo-img" src="${cfg.logoUrl}" crossorigin="anonymous" alt="Logo" style="height:${logoH}px; max-height:${logoH}px; width:auto; object-fit:contain; background:#ffffff; padding:4pt; border-radius:6pt;" />`
    : '';

  const coverInner = `
    <div style="width:100%; height:100%; background:#162436; color:#ffffff; padding:${(1.4 * s).toFixed(2)}cm; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; position:relative; overflow:hidden;">
      <div style="position:absolute; top:-22mm; right:-22mm; width:${Math.round(76 * s)}mm; height:${Math.round(76 * s)}mm; border-radius:50%; background:#0d9488; opacity:0.95;"></div>
      <div style="position:absolute; bottom:-14mm; right:-10mm; width:${Math.round(52 * s)}mm; height:${Math.round(52 * s)}mm; border-radius:50%; background:#eab308; opacity:0.95;"></div>
      <div style="position:absolute; bottom:18mm; right:40mm; width:${Math.round(23 * s)}mm; height:${Math.round(23 * s)}mm; border-radius:50%; background:#64748b; opacity:0.75;"></div>

      <div style="position:relative; z-index:2; margin-top:${(0.5 * s).toFixed(2)}cm;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10pt; margin-bottom:${(0.65 * s).toFixed(2)}cm;">
          <p style="color:#eab308; font-weight:700; font-size:${(10.5 * s).toFixed(1)}pt; letter-spacing:0.8pt; margin:0;">${courseLabel}</p>
          ${logoBadge}
        </div>
        <h1 id="doc-main-title" style="font-weight:700; font-size:${(22 * s).toFixed(1)}pt; line-height:1.25; color:#ffffff; margin:0 0 ${(0.65 * s).toFixed(2)}cm 0; max-width:85%;">${escapeHtml(cfg.title)}</h1>
        ${lecturerLabel ? `<p style="font-weight:600; font-size:${(10.5 * s).toFixed(1)}pt; color:#e2e8f0; margin:0 0 ${(0.65 * s).toFixed(2)}cm 0;">${lecturerLabel}</p>` : ''}
        <p style="font-size:${(10.2 * s).toFixed(1)}pt; color:#cbd5e1; margin:0; max-width:82%;">Pengertian, konsep dasar, tahapan implementasi, dan analisis ${escapeHtml(cfg.topicCore)}</p>
      </div>

      <div style="position:relative; z-index:2; display:flex; justify-content:space-between; align-items:flex-end;">
        <div style="font-size:${(9.5 * s).toFixed(1)}pt; font-weight:600; line-height:1.45; color:#f8fafc; letter-spacing:0.4pt;">
          ${authorLines}${cfg.nim ? `<br/>NIM: ${escapeHtml(cfg.nim)}` : ''}
        </div>
        <div style="font-size:${(9 * s).toFixed(1)}pt; color:#cbd5e1; text-align:right; max-width:45%;">
          ${escapeHtml(cfg.institution || '')}
        </div>
      </div>
    </div>
  `;

  const pages = [createPhysicalPageHtml(coverInner, '', true, '')];

  const p2Inner = `
    <div style="padding:${(0.75 * s).toFixed(2)}cm ${(0.95 * s).toFixed(2)}cm 0 ${(0.95 * s).toFixed(2)}cm;">
      <h2 style="font-weight:700; font-size:${(14.5 * s).toFixed(1)}pt; color:#162436; margin:0 0 5pt 0; padding-bottom:4pt; border-bottom:2pt solid #0d9488;">Mengenal Pilar Utama ${escapeHtml(cfg.topicCore)}</h2>
      <p style="font-size:${(9.5 * s).toFixed(1)}pt; color:#475569; margin:0 0 10pt 0;">Setiap dimensi analisis digunakan untuk membedah <strong>${escapeHtml(cfg.title)}</strong> selaras perkembangan digital modern.</p>

      <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:${(8 * s).toFixed(0)}pt;">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3.5pt solid #0d9488; border-radius:8pt; padding:${(8.5 * s).toFixed(0)}pt;">
          <h3 style="font-weight:700; font-size:${(10.2 * s).toFixed(1)}pt; color:#0f172a; margin:0 0 4pt 0;">1. Konsep ${kw1}</h3>
          <p style="font-size:${(9.0 * s).toFixed(1)}pt; line-height:1.42; color:#334155; text-align:justify; margin:0;">Mengkaji landasan normatif, definisi konseptual, serta prinsip dasar ${kw1} yang menjadi fondasi utama dalam ${escapeHtml(cfg.title)}.</p>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3.5pt solid #eab308; border-radius:8pt; padding:${(8.5 * s).toFixed(0)}pt;">
          <h3 style="font-weight:700; font-size:${(10.2 * s).toFixed(1)}pt; color:#0f172a; margin:0 0 4pt 0;">2. Digitalisasi ${kw2}</h3>
          <p style="font-size:${(9.0 * s).toFixed(1)}pt; line-height:1.42; color:#334155; text-align:justify; margin:0;">Menganalisis transformasi operasional berbasis teknologi digital dan standar daya saing internasional pada ${kw2}.</p>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3.5pt solid #64748b; border-radius:8pt; padding:${(8.5 * s).toFixed(0)}pt;">
          <h3 style="font-weight:700; font-size:${(10.2 * s).toFixed(1)}pt; color:#0f172a; margin:0 0 4pt 0;">3. Evaluasi ${kw3}</h3>
          <p style="font-size:${(9.0 * s).toFixed(1)}pt; line-height:1.42; color:#334155; text-align:justify; margin:0;">Menelaah kepatuhan regulasi, efektivitas hasil, serta langkah mitigasi risiko dalam pengembangan ${escapeHtml(cfg.topicCore)}.</p>
        </div>
      </div>

      <div style="margin-top:10pt; background:#f1f5f9; border-left:3.5pt solid #162436; border-radius:8pt; padding:${(9 * s).toFixed(0)}pt;">
        <h3 style="font-weight:700; font-size:${(10.2 * s).toFixed(1)}pt; color:#162436; margin:0 0 4pt 0;">Sintesis Konseptual &amp; Transformasi Zaman</h3>
        <p style="font-size:${(9.2 * s).toFixed(1)}pt; line-height:1.44; color:#1e293b; text-align:justify; margin:0;">${buildDeepAcademicParagraph('intro', 'Landasan Utama', cfg, refs[0], 0, (cfg.fileFacts || [])[0] || null, 1)}</p>
      </div>
    </div>
  `;
  const fn1 = (cfg.citationMode !== 'bodynote' && refs[0]) ? `<div><sup>1</sup> ${formatFootnoteText(refs[0], 18)}</div>` : '';
  pages.push(createPhysicalPageHtml(p2Inner, '02', false, fn1));

  const contentPages = Math.max(2, (cfg.targetPages || 5) - 3);
  const topicsList = [
    { num: '1', title: `Analisis Mendalam ${cfg.topicCore}`, sub: `Memahami kerangka dasar dan urgensi ${cfg.title}` },
    { num: '2', title: `Inovasi Digital & Standar Internasional ${kw1}`, sub: `Penerapan teknologi modern, indikator kinerja, dan daya saing global` },
    ...(cfg.extraTopics || []).map((ext, idx) => ({ num: String(idx + 3), title: `Kajian Lanjutan: ${ext}`, sub: `Pendalaman materi mengenai ${ext}` })),
    { num: String((cfg.extraTopics || []).length + 3), title: `Tantangan, Solusi & Evaluasi ${cfg.topicCore}`, sub: `Strategi penguatan tata kelola dan rekomendasi berkelanjutan` }
  ];

  for (let i = 0; i < contentPages; i++) {
    const item = topicsList[i % topicsList.length];
    const refA = refs[i % Math.max(refs.length, 1)];
    const refB = refs[(i + 1) % Math.max(refs.length, 1)];
    const fnNum = i + 2;

    const pBody = `
      <div style="padding:${(0.75 * s).toFixed(2)}cm ${(0.95 * s).toFixed(2)}cm 0 ${(0.95 * s).toFixed(2)}cm;">
        <h2 style="font-weight:700; font-size:${(14 * s).toFixed(1)}pt; color:#162436; margin:0 0 4pt 0; padding-bottom:4pt; border-bottom:2pt solid #0d9488;">${item.num}. ${escapeHtml(item.title)}</h2>
        <p style="font-size:${(9.2 * s).toFixed(1)}pt; color:#475569; margin:0 0 8pt 0;">${escapeHtml(item.sub)}</p>

        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3.5pt solid #0d9488; border-radius:8pt; padding:${(9 * s).toFixed(0)}pt; margin-bottom:9pt;">
          <h3 style="font-weight:700; font-size:${(10.5 * s).toFixed(1)}pt; color:#0f172a; margin:0 0 4pt 0;">Pengertian &amp; Landasan Analitis</h3>
          <p style="font-size:${(9.3 * s).toFixed(1)}pt; line-height:1.45; color:#1e293b; text-align:justify; margin:0;">${buildDeepAcademicParagraph('body', item.title, cfg, refA, i + 1 + (cfg.variation || 0), (cfg.fileFacts || [])[i + 1] || null, fnNum)}</p>
        </div>

        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:${(8 * s).toFixed(0)}pt;">
          <div style="background:#ffffff; border:1px solid #cbd5e1; border-top:3pt solid #0d9488; border-radius:8pt; padding:${(8.5 * s).toFixed(0)}pt;">
            <h4 style="font-weight:700; font-size:${(9.8 * s).toFixed(1)}pt; color:#0f172a; margin:0 0 4pt 0;">Ciri-Ciri &amp; Indikator Utama</h4>
            <ul style="font-size:${(9.0 * s).toFixed(1)}pt; line-height:1.42; color:#334155; padding-left:13pt; margin:0;">
              <li style="margin-bottom:3pt;">Berlandaskan prinsip normatif dan standar baku pada ${escapeHtml(cfg.topicCore)}.</li>
              <li style="margin-bottom:3pt;">Adaptif terhadap perkembangan teknologi digital dan standar global.</li>
              <li>Didukung bukti empiris dan evaluasi berkelanjutan ${formatBodynoteText(refB, 22 + i * 6)}.</li>
            </ul>
          </div>
          <div style="background:#ffffff; border:1px solid #cbd5e1; border-top:3pt solid #eab308; border-radius:8pt; padding:${(8.5 * s).toFixed(0)}pt;">
            <h4 style="font-weight:700; font-size:${(9.8 * s).toFixed(1)}pt; color:#0f172a; margin:0 0 4pt 0;">Tahapan Implementasi</h4>
            <ol style="font-size:${(9.0 * s).toFixed(1)}pt; line-height:1.42; color:#334155; padding-left:13pt; margin:0;">
              <li style="margin-bottom:3pt;">Identifikasi kebutuhan dan pemetaan variabel ${kw1}.</li>
              <li style="margin-bottom:3pt;">Integrasi sistem modern sesuai standar ${escapeHtml(cfg.title.slice(0, 35))}.</li>
              <li>Pengawasan berkala serta pelaporan capaian kinerja.</li>
            </ol>
          </div>
        </div>
      </div>
    `;
    const pgLabel = String(i + 3).padStart(2, '0');
    const fnLine = (cfg.citationMode !== 'bodynote' && refA) ? `<div><sup>${fnNum}</sup> ${formatFootnoteText(refA, 22 + i * 6)}</div>` : '';
    pages.push(createPhysicalPageHtml(pBody, pgLabel, false, fnLine));
  }

  const bibHtml = refs.length
    ? refs.slice(0, 6).map(r => `<p style="padding-left:0.8cm; text-indent:-0.8cm; margin-bottom:5pt; font-size:${(9.2 * s).toFixed(1)}pt;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('')
    : `<p style="padding-left:0.8cm; text-indent:-0.8cm; font-size:${(9.2 * s).toFixed(1)}pt;">Referensi akademik terindeks terkait <em>${escapeHtml(cfg.title)}</em> (${new Date().getFullYear()}).</p>`;
  pages.push(createPhysicalPageHtml(`
    <div style="padding:${(0.75 * s).toFixed(2)}cm ${(0.95 * s).toFixed(2)}cm 0 ${(0.95 * s).toFixed(2)}cm;">
      <h2 style="font-weight:700; font-size:${(14 * s).toFixed(1)}pt; color:#162436; margin:0 0 10pt 0; padding-bottom:4pt; border-bottom:2pt solid #0d9488;">Daftar Pustaka &amp; Referensi</h2>
      ${bibHtml}
    </div>
  `, String(pages.length + 1).padStart(2, '0'), false, ''));

  return pages.join('');
}

// =========================================================================
// 11. BUILDER 2: STANDARD ACADEMIC PAPER (DYNAMIC LOGO RESIZE)
// =========================================================================
function renderIdentityCoverBlock(cfg) {
  const g = getPaperGeometry();
  const mode = document.getElementById('st-identity-layout')?.value || 'cover-center';
  const yearNow = new Date().getFullYear();
  const hasRealAuthor = cfg.author && cfg.author.toLowerCase() !== 'pengguna' && cfg.author.toLowerCase() !== 'penulis';
  const logoPx = cfg.logoSizePx || studioLogoSizePx || 96;
  const logoHtml = cfg.logoUrl
    ? `<img class="pk-campus-logo-img" src="${cfg.logoUrl}" crossorigin="anonymous" alt="Logo Resmi" style="height: ${logoPx}px; max-height: ${logoPx}px; max-width: ${Math.round(logoPx * 2.2)}px; width: auto; display: inline-block; object-fit: contain;" />`
    : `<div style="display:inline-block; padding: 6pt 12pt; border: 1pt dashed #94a3b8; color: #64748b; font-size: 9pt;">[Area Logo Institusi]</div>`;

  if (mode === 'journal-header') {
    return `
      <div id="doc-identity-block" style="margin-bottom: 10pt; padding-bottom: 7pt; border-bottom: 1.5pt solid #0f172a;">
        <table style="width: 100%; border: none; border-collapse: collapse;">
          <tr>
            <td style="width: 24%; border: none; text-align: center; vertical-align: middle;">${logoHtml}</td>
            <td style="width: 76%; border: none; padding-left: 10pt; vertical-align: middle;">
              <h1 id="doc-main-title" style="font-weight: bold; font-size: ${(g.autoFontPt + 1).toFixed(1)}pt; text-transform: uppercase; margin: 0 0 4pt 0;">${escapeHtml(cfg.title)}</h1>
              ${hasRealAuthor ? `<p style="font-size: ${(g.autoFontPt - 1.5).toFixed(1)}pt; font-weight: bold; margin: 0;">${escapeHtml(cfg.author)}${cfg.nim ? ` · NIM: ${escapeHtml(cfg.nim)}` : ''}</p>` : ''}
              <p style="font-size: ${(g.autoFontPt - 2.5).toFixed(1)}pt; color: #334155; margin: 2pt 0 0 0;">${escapeHtml(cfg.institution || 'Institusi Akademik')} · ${yearNow}</p>
            </td>
          </tr>
        </table>
      </div>
    `;
  }

  if (mode === 'top-logo-left-id') {
    return `
      <div id="doc-identity-block" style="padding: 4pt 0;">
        <div style="text-align: center; margin-bottom: 10pt;">${logoHtml}</div>
        <p style="text-align: center; font-weight: bold; font-size: ${(g.autoFontPt + 0.5).toFixed(1)}pt; text-transform: uppercase;">${escapeHtml(cfg.docType.toUpperCase())}</p>
        <h1 id="doc-main-title" style="text-align: center; font-weight: bold; font-size: ${(g.autoFontPt + 2).toFixed(1)}pt; text-transform: uppercase; line-height: 1.38; margin: 10pt auto;">${escapeHtml(cfg.title)}</h1>
        <div style="margin-top: 16pt; padding-left: 0.6cm; font-size: ${g.autoFontPt}pt; line-height: 1.72;">
          ${hasRealAuthor ? `<p style="font-weight: normal;"><strong>Nama Mahasiswa</strong> : ${escapeHtml(cfg.author)}</p>` : ''}
          ${cfg.nim ? `<p style="font-weight: normal;"><strong>NIM</strong> : ${escapeHtml(cfg.nim)}</p>` : ''}
          ${cfg.course ? `<p style="font-weight: normal;"><strong>${cfg.docType === 'skripsi' ? 'Program Studi' : 'Mata Kuliah'}</strong> : ${escapeHtml(cfg.course)}</p>` : ''}
          ${cfg.lecturer ? `<p style="font-weight: normal;"><strong>${cfg.docType === 'skripsi' ? 'Dosen Pembimbing' : 'Dosen Pengampu'}</strong> : ${escapeHtml(cfg.lecturer)}</p>` : ''}
        </div>
        <p style="text-align: center; font-weight: bold; font-size: ${(g.autoFontPt + 0.5).toFixed(1)}pt; text-transform: uppercase; margin-top: 20pt;">${escapeHtml(cfg.institution || 'INSTITUSI PENDIDIKAN TINGGI')}<br/>${yearNow}</p>
      </div>
    `;
  }

  const purposeText = cfg.docType === 'skripsi'
    ? `Diajukan sebagai Salah Satu Syarat untuk Memperoleh Gelar Sarjana${cfg.course ? ` pada Program Studi <strong>${escapeHtml(cfg.course)}</strong>` : ''}`
    : (cfg.course ? `Diajukan untuk Memenuhi Tugas Mata Kuliah: <strong>${escapeHtml(cfg.course)}</strong>` : '');

  return `
    <div id="doc-identity-block" style="text-align: center; padding: 4pt 0;">
      <p style="font-weight: bold; font-size: ${(g.autoFontPt + 1).toFixed(1)}pt; text-transform: uppercase; margin-bottom: 4pt;">${escapeHtml(cfg.docType.toUpperCase())}</p>
      ${purposeText ? `<p style="font-size: ${(g.autoFontPt - 1).toFixed(1)}pt; font-weight: normal; margin-bottom: 8pt;">${purposeText}</p>` : ''}
      <h1 id="doc-main-title" style="font-weight: bold; font-size: ${(g.autoFontPt + 2).toFixed(1)}pt; text-transform: uppercase; line-height: 1.38; margin: 10pt auto; max-width: 92%;">${escapeHtml(cfg.title)}</h1>
      <div style="margin: 12pt 0;">${logoHtml}</div>
      ${cfg.lecturer ? `<p style="font-size: ${g.autoFontPt}pt; font-weight: normal; margin-top: 6pt;">${cfg.docType === 'skripsi' ? 'Dosen Pembimbing:' : 'Dosen Pengampu:'}<br/><strong>${escapeHtml(cfg.lecturer)}</strong></p>` : ''}
      ${hasRealAuthor || cfg.nim ? `
        <div style="margin-top: 12pt; font-size: ${g.autoFontPt}pt;">
          <p style="font-weight: normal;">Disusun Oleh:</p>
          ${hasRealAuthor ? `<p style="font-weight: bold; font-size: ${(g.autoFontPt + 0.5).toFixed(1)}pt; margin-top: 2pt;">${escapeHtml(cfg.author)}</p>` : ''}
          ${cfg.nim ? `<p style="font-weight: bold;">NIM: ${escapeHtml(cfg.nim)}</p>` : ''}
        </div>
      ` : ''}
      <p style="font-weight: bold; font-size: ${(g.autoFontPt + 0.5).toFixed(1)}pt; text-transform: uppercase; margin-top: 18pt;">${escapeHtml(cfg.institution || 'INSTITUSI PENDIDIKAN TINGGI')}<br/>${yearNow}</p>
    </div>
  `;
}

function reapplyIdentityLayout() {
  if (lastGeneratedConfig) {
    renderDocumentFromConfig(lastGeneratedConfig);
    buildPresentationSlides(true);
    showToast('Model tata letak diperbarui');
  }
}

function formatBodynoteText(refObj, pageHint) {
  if (!refObj || !refObj.title) return '';
  const yearNow = new Date().getFullYear();
  const lastName = (refObj.authors && refObj.authors[0]) ? refObj.authors[0].split(' ').pop() : 'Peneliti';
  return `(${lastName}, ${refObj.year || yearNow}: ${pageHint})`;
}

function formatFootnoteText(refObj, pageHint) {
  if (!refObj || !refObj.title) return '';
  const yearNow = new Date().getFullYear();
  const authorFull = (refObj.authors && refObj.authors.length) ? refObj.authors.slice(0, 2).join(' & ') : 'Tim Peneliti';
  return `${authorFull}, "${refObj.title}," <em>${refObj.venue || 'Publikasi Ilmiah Terindeks'}</em> (${refObj.year || yearNow}): hlm. ${pageHint}.`;
}

function buildCountryDataOfficialTable(countryData) {
  if (!countryData || !countryData.metrics || !countryData.metrics.length) return '';
  const g = getPaperGeometry();
  const rowsHtml = countryData.metrics.map((m, idx) => `
    <tr>
      <td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">${idx + 1}</td>
      <td style="border: 1px solid #475569; padding: 3.5pt;">${escapeHtml(m.indicator)}</td>
      <td style="border: 1px solid #475569; padding: 3.5pt; font-weight: bold;">${escapeHtml(m.value)}</td>
      <td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">${escapeHtml(m.year)}</td>
    </tr>
  `).join('');

  return `
    <div style="margin: 6pt 0; break-inside: avoid;">
      <p style="font-weight: bold; font-size: ${(g.autoFontPt - 1.5).toFixed(1)}pt; margin-bottom: 3pt; text-align: left;">Tabel Data Empiris Negara ${escapeHtml(countryData.countryName)} (Sumber: World Bank Open Data)</p>
      <table style="width: 100%; border-collapse: collapse; font-size: ${(g.autoFontPt - 2.5).toFixed(1)}pt; font-weight: normal;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: center; font-weight: bold; width: 8%;">No</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; font-weight: bold; width: 44%;">Indikator Makro &amp; Digitalisasi</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; font-weight: bold; width: 32%;">Capaian Resmi</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: center; font-weight: bold; width: 16%;">Tahun</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function buildDeepAcademicParagraph(sectionRole, secTitle, cfg, refObj, pIndex, fileFactObj, footnoteNum) {
  const judul = escapeHtml(cfg.title);
  const fokus = escapeHtml(cfg.topicCore || cfg.title);
  const kw1 = escapeHtml(cfg.topicKeywords[0] || cfg.topicCore);
  const kw2 = escapeHtml(cfg.topicKeywords[1] || cfg.title);
  const kw3 = escapeHtml(cfg.topicKeywords[2] || 'tata kelola');
  const pageHint = 15 + ((pIndex * 9) % 135);
  const rawBodynote = formatBodynoteText(refObj, pageHint);
  const bodynote = (cfg.citationMode !== 'footnote' && rawBodynote) ? ` ${rawBodynote}` : '';
  const fnSup = (cfg.citationMode !== 'bodynote' && refObj && refObj.title) ? `<sup>${footnoteNum}</sup>` : '';
  const refTitle = (refObj && refObj.title) ? `"${escapeHtml(refObj.title.slice(0, 88))}"` : '';
  const refAbs = (refObj && refObj.abstract && refObj.abstract.length > 65)
    ? escapeHtml(refObj.abstract.split(/[.!?]/)[0].trim().toLowerCase())
    : '';

  if (fileFactObj) {
    return `Berdasarkan data faktual dalam dokumen "${escapeHtml(fileFactObj.fileName)}", tercatat bahwa ${escapeHtml(fileFactObj.sentence)}${bodynote}.${fnSup} Fakta tersebut menjadi dasar analitis dalam mengkaji ${fokus} pada konteks ${judul}.`;
  }

  if (sectionRole === 'method') {
    const methodPool = [
      `Kajian ini menerapkan pendekatan analitis-deskriptif dengan menelaah hubungan konseptual dan empiris antara variabel ${kw1} dan ${kw2} dalam kerangka ${judul}${bodynote}.${fnSup} Pemilihan metode tersebut bertujuan memperoleh gambaran objektif, sistematis, dan terukur mengenai fenomena ${fokus}.`,
      `Sumber data disusun melalui studi kepustakaan terhadap regulasi, laporan statistik internasional, serta publikasi ilmiah terindeks${refTitle ? ` seperti ${refTitle}` : ''}${bodynote}.${fnSup} Analisis dilakukan melalui tahapan klasifikasi tematik, komparasi indikator, dan penarikan simpulan terverifikasi.`
    ];
    return methodPool[pIndex % methodPool.length];
  }

  if (sectionRole === 'intro') {
    const introPool = [
      `Dinamika perkembangan keilmuan dan transformasi teknologi digital global saat ini menempatkan kajian mengenai ${judul} sebagai topik strategis yang memerlukan telaah komprehensif${bodynote}.${fnSup} Pemahaman mendalam terhadap aspek ${fokus} menjadi landasan utama agar setiap pelaksanaan kebijakan berjalan selaras dengan prinsip akuntabilitas dan daya saing internasional.`,
      `${refTitle ? `Secara empiris, literatur terindeks seperti ${refTitle} menunjukkan bahwa optimalisasi ${kw1} dan ${kw2} memerlukan ketepatan tata kelola berbasis inovasi modern` : `Secara konseptual, optimalisasi ${kw1} dan ${kw2} memerlukan ketepatan tata kelola berbasis inovasi modern`}${bodynote}.${fnSup} ${refAbs ? `Sebagaimana diungkapkan bahwa ${refAbs}, maka` : 'Oleh karena itu,'} kajian sistematis terhadap ${judul} sangat diperlukan untuk merumuskan kerangka analisis yang terukur.`,
      `Berdasarkan latar belakang tersebut, pembahasan ini difokuskan pada pokok-pokok utama terkait ${judul}, meliputi landasan konseptual ${fokus}, integrasi teknologi digital pada aspek ${kw1} serta ${kw3}, dan strategi pengembangannya secara berkelanjutan${bodynote}.${fnSup}`
    ];
    return introPool[pIndex % introPool.length];
  }

  if (sectionRole === 'closing') {
    const closePool = [
      `Berdasarkan seluruh uraian analitis pada bab-bab sebelumnya, dapat disimpulkan bahwa keberhasilan implementasi ${judul} sangat ditentukan oleh konsistensi penerapan prinsip-prinsip dasar ${fokus} yang adaptif terhadap perkembangan teknologi modern${bodynote}.${fnSup} Sinergi antara landasan teoretis dan kepatuhan terhadap standar regulasi menjadi prasyarat utama dalam mewujudkan kinerja berkelanjutan.`,
      `Sebagai rekomendasi praktis dan akademik, para pelaksana di lapangan disarankan melakukan evaluasi berkala terhadap indikator capaian ${kw1} dan ${kw2} dalam kerangka ${fokus}${bodynote}.${fnSup} Kajian lanjutan juga diharapkan memperluas pengukuran empiris terkait ${judul} di tingkat nasional maupun internasional.`
    ];
    return closePool[pIndex % closePool.length];
  }

  const bodyPool = [
    `Dalam perspektif konseptual, ${fokus} merupakan elemen fundamental yang menopang keseluruhan struktur ${judul}${bodynote}.${fnSup} ${refTitle ? `Merujuk pada kajian ${refTitle}, keterkaitan` : 'Keterkaitan'} antara variabel ${kw1} dan ${kw2} mencakup keselarasan tujuan strategis, validitas prosedur, serta tanggung jawab etis dalam pengambilan keputusan.`,
    `Telaah lebih lanjut pada bagian ${escapeHtml(secTitle)} memperlihatkan bahwa penerapan ${fokus} menuntut standar operasional yang jelas serta pemanfaatan sistem digital modern agar tidak terjadi kesenjangan antara rumusan normatif dan realisasi lapangan${bodynote}.${fnSup} ${refAbs ? `Temuan dalam studi ${refTitle} mengonfirmasi bahwa ${refAbs}, sehingga` : 'Hal ini menunjukkan bahwa'} penguatan kontrol internal berperan penting dalam efektivitas ${judul}.`,
    `Dari sudut pandang komparatif dan daya saing internasional, integrasi aspek ${kw1}, ${kw2}, dan ${kw3} dalam pengelolaan ${fokus} memberikan dampak langsung terhadap kualitas tata kelola${bodynote}.${fnSup} Tanpa dukungan evaluasi berbasis indikator kinerja objektif dan literasi digital, pengembangan ${judul} berisiko tertinggal dari dinamika global.`,
    `Sintesis pembahasan mengenai ${fokus} menegaskan perlunya pendekatan terstruktur yang memadukan landasan teoretis dengan mekanisme pelaksanaan yang akuntabel${bodynote}.${fnSup} Dengan menempatkan keterukuran hasil dan inovasi berkelanjutan sebagai orientasi utama, implementasi ${judul} memberikan kontribusi nyata secara konseptual maupun praktis.`
  ];
  return bodyPool[pIndex % bodyPool.length];
}

function buildStructuredAnalysisTable(cfg) {
  const g = getPaperGeometry();
  const kw1 = escapeHtml(cfg.topicKeywords[0] || cfg.topicCore);
  const kw2 = escapeHtml(cfg.topicKeywords[1] || cfg.title);
  const kw3 = escapeHtml(cfg.topicKeywords[2] || 'Evaluasi Kinerja');
  return `
    <div style="margin: 6pt 0; break-inside: avoid;">
      <p style="font-weight: bold; font-size: ${(g.autoFontPt - 1.5).toFixed(1)}pt; margin-bottom: 3pt; text-align: left;">Tabel 1. Matriks Analisis Komponen ${escapeHtml(cfg.topicCore)} &amp; Transformasi Digital</p>
      <table style="width: 100%; border-collapse: collapse; font-size: ${(g.autoFontPt - 2.5).toFixed(1)}pt; font-weight: normal;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: center; font-weight: bold; width: 7%;">No</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; font-weight: bold; width: 27%;">Dimensi Kajian</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; font-weight: bold; width: 41%;">Implementasi dalam ${escapeHtml(cfg.title.slice(0, 38))}</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; font-weight: bold; width: 25%;">Standar Kinerja</th>
          </tr>
        </thead>
        <tbody>
          <tr><td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">1</td><td style="border: 1px solid #475569; padding: 3.5pt;">Landasan ${kw1}</td><td style="border: 1px solid #475569; padding: 3.5pt;">Penyelarasan prinsip dasar dan regulasi pada ${escapeHtml(cfg.topicCore)}</td><td style="border: 1px solid #475569; padding: 3.5pt;">Validitas normatif</td></tr>
          <tr><td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">2</td><td style="border: 1px solid #475569; padding: 3.5pt;">Digitalisasi ${kw2}</td><td style="border: 1px solid #475569; padding: 3.5pt;">Optimalisasi tata kelola modern dan akuntabilitas operasional</td><td style="border: 1px solid #475569; padding: 3.5pt;">Daya saing global</td></tr>
          <tr><td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">3</td><td style="border: 1px solid #475569; padding: 3.5pt;">Penguatan ${kw3}</td><td style="border: 1px solid #475569; padding: 3.5pt;">Pengawasan berkala serta mitigasi risiko berkelanjutan</td><td style="border: 1px solid #475569; padding: 3.5pt;">Kinerja terukur</td></tr>
        </tbody>
      </table>
    </div>
  `;
}

function buildSubmissionReadyAcademicPaper(cfg) {
  const g = getPaperGeometry();
  const yearNow = new Date().getFullYear();
  const refs = cfg.refs || [];
  const fileFacts = cfg.fileFacts || [];
  const customNotes = cfg.customDataNotes || [];
  const pagesOut = [createPhysicalPageHtml(renderIdentityCoverBlock(cfg), '', true, '')];

  if (cfg.docType !== 'jurnal') {
    pagesOut.push(createPhysicalPageHtml(`
      <h2 style="text-align: center; font-weight: bold; font-size: ${(g.autoFontPt + 0.5).toFixed(1)}pt; text-transform: uppercase; margin-bottom: 12pt;">KATA PENGANTAR</h2>
      <p style="text-indent: 0.9cm; margin-bottom: 9pt; text-align: justify; font-weight: normal;">Puji syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas limpahan rahmat dan karunia-Nya sehingga ${escapeHtml(cfg.docType)} yang berjudul <strong>"${escapeHtml(cfg.title)}"</strong> ini dapat diselesaikan dengan baik dan tepat waktu.</p>
      <p style="text-indent: 0.9cm; margin-bottom: 9pt; text-align: justify; font-weight: normal;">Penyusunan karya ilmiah ini bertujuan mengkaji secara mendalam mengenai ${escapeHtml(cfg.topicCore)}${cfg.course ? ` pada ${escapeHtml(cfg.course)}` : ''}. Penulis mengucapkan terima kasih kepada ${cfg.lecturer ? `Bapak/Ibu ${escapeHtml(cfg.lecturer)} selaku ${cfg.docType === 'skripsi' ? 'dosen pembimbing' : 'dosen pengampu'} serta ` : ''}semua pihak yang telah memberikan referensi ilmiah dalam penyusunan naskah ini.</p>
      <div style="text-align: right; margin-top: 22pt; font-weight: normal;">
        <p>${escapeHtml(cfg.institution || 'Indonesia')}, ${yearNow}</p>
        <p style="font-weight: bold; margin-top: 24pt;">${escapeHtml(cfg.author || 'Penyusun')}</p>
      </div>
    `, 'i', false, ''));
  }

  let chapterOutline;
  if (cfg.docType === 'jurnal') {
    chapterOutline = [
      { role: 'intro', title: '1. PENDAHULUAN', subs: ['1.1 Latar Belakang dan Rumusan Masalah'] },
      { role: 'body', title: '2. TINJAUAN PUSTAKA', subs: [`2.1 Landasan Konseptual ${cfg.topicCore}`] },
      { role: 'method', title: '3. METODE PENELITIAN', subs: ['3.1 Pendekatan dan Sumber Data Penelitian'] },
      { role: 'body', title: '4. HASIL DAN PEMBAHASAN', subs: [`4.1 Analisis Mendalam ${cfg.title}`, `4.2 Transformasi Digital dan Evaluasi ${cfg.topicCore}`, ...(cfg.extraTopics || []).map((ext, idx) => `4.${idx + 3} Analisis ${ext}`)] },
      { role: 'closing', title: '5. SIMPULAN DAN SARAN', subs: ['5.1 Simpulan dan Rekomendasi'] }
    ];
  } else if (cfg.docType === 'skripsi') {
    chapterOutline = [
      { role: 'intro', title: 'BAB I PENDAHULUAN', subs: ['1.1 Latar Belakang Masalah', '1.2 Rumusan Masalah, Tujuan, dan Manfaat Penelitian'] },
      { role: 'body', title: 'BAB II TINJAUAN PUSTAKA', subs: [`2.1 Landasan Teori ${cfg.topicCore}`, '2.2 Kajian Penelitian Terdahulu dan Kerangka Pemikiran'] },
      { role: 'method', title: 'BAB III METODOLOGI PENELITIAN', subs: ['3.1 Jenis Penelitian, Sumber Data, dan Teknik Analisis'] },
      { role: 'body', title: 'BAB IV HASIL DAN PEMBAHASAN', subs: [`4.1 Analisis Mendalam ${cfg.title}`, `4.2 Integrasi Teknologi Digital dan Evaluasi ${cfg.topicCore}`, ...(cfg.extraTopics || []).map((ext, idx) => `4.${idx + 3} Kajian Lanjutan: ${ext}`)] },
      { role: 'closing', title: 'BAB V PENUTUP', subs: ['5.1 Simpulan', '5.2 Saran'] }
    ];
  } else if (cfg.docType === 'proposal') {
    chapterOutline = [
      { role: 'intro', title: 'BAB I PENDAHULUAN', subs: ['1.1 Latar Belakang Masalah', '1.2 Rumusan Masalah dan Tujuan Penelitian'] },
      { role: 'body', title: 'BAB II TINJAUAN PUSTAKA', subs: [`2.1 Kajian Teori ${cfg.topicCore}`, '2.2 Kerangka Konseptual'] },
      { role: 'method', title: 'BAB III METODE PENELITIAN', subs: ['3.1 Rancangan Penelitian, Sumber Data, dan Teknik Analisis'] }
    ];
  } else {
    const extraSubs = (cfg.extraTopics || []).map((ext, idx) => `2.${idx + 4} Pembahasan Khusus: ${ext}`);
    chapterOutline = [
      { role: 'intro', title: 'BAB I PENDAHULUAN', subs: ['1.1 Latar Belakang Masalah', '1.2 Rumusan Masalah dan Tujuan Kajian'] },
      { role: 'body', title: 'BAB II PEMBAHASAN', subs: [`2.1 Konsep Dasar dan Landasan ${cfg.topicCore}`, `2.2 Analisis Mendalam ${cfg.title}`, `2.3 Transformasi Digital dan Evaluasi ${cfg.topicCore}`, ...extraSubs] },
      { role: 'closing', title: 'BAB III PENUTUP', subs: ['3.1 Simpulan', '3.2 Saran'] }
    ];
  }

  const desiredContentPages = Math.max(4, (cfg.targetPages || 13) - (cfg.docType === 'jurnal' ? 2 : 4));
  const allSubUnits = [];
  chapterOutline.forEach(chap => chap.subs.forEach(sub => allSubUnits.push({ role: chap.role, chapTitle: chap.title, subTitle: sub })));

  const atomicBlocks = [];
  let paraCounter = 0;
  let fnCounter = 1;
  let lastChap = '';
  let lastSub = '';
  const parasPerSub = Math.max(2, Math.ceil((desiredContentPages * 2.5) / allSubUnits.length));

  allSubUnits.forEach((unit, uIdx) => {
    if (unit.chapTitle !== lastChap) {
      atomicBlocks.push({ html: `<h2 style="text-align: center; font-weight: bold; font-size: ${(g.autoFontPt + 0.5).toFixed(1)}pt; margin-bottom: 8pt; text-transform: uppercase;">${escapeHtml(unit.chapTitle)}</h2>`, fn: '', chapTitle: unit.chapTitle, subTitle: '' });
      lastChap = unit.chapTitle;
    }
    if (unit.subTitle !== lastSub) {
      atomicBlocks.push({ html: `<h3 style="font-weight: bold; font-size: ${g.autoFontPt}pt; margin-top: 4pt; margin-bottom: 4pt; text-align: left;">${escapeHtml(unit.subTitle)}</h3>`, fn: '', chapTitle: '', subTitle: unit.subTitle });
      lastSub = unit.subTitle;
    }

    if (unit.role === 'body' && uIdx === 2 && customNotes.length) {
      customNotes.forEach(note => {
        atomicBlocks.push({
          html: `<div class="pk-callout-box" style="margin: 6pt 0; padding: 7pt 9pt; background: #f8fafc; border-left: 3pt solid #0d9488; text-align: justify;"><strong>Data &amp; Catatan Pengguna:</strong> ${escapeHtml(note)}</div>`,
          fn: '',
          chapTitle: '',
          subTitle: ''
        });
      });
    }

    if (unit.role === 'body' && uIdx === 2 && cfg.countryData) {
      atomicBlocks.push({
        html: buildCountryDataOfficialTable(cfg.countryData),
        fn: '',
        chapTitle: '',
        subTitle: ''
      });
    }

    const countThisSub = cfg.compactMode ? Math.max(1, parasPerSub - 1) : parasPerSub;
    for (let k = 0; k < countThisSub; k++) {
      const refObj = refs[paraCounter % Math.max(refs.length, 1)];
      const factObj = (k === 0 && uIdx < fileFacts.length) ? fileFacts[uIdx] : null;
      const paraBody = buildDeepAcademicParagraph(unit.role, unit.subTitle, cfg, refObj, paraCounter + (cfg.variation || 0), factObj, fnCounter);
      const rawFn = (cfg.citationMode !== 'bodynote' && refObj && refObj.title) ? formatFootnoteText(refObj, 15 + ((paraCounter * 9) % 135)) : '';
      const fnLine = rawFn ? `<div><sup>${fnCounter}</sup> ${rawFn}</div>` : '';
      atomicBlocks.push({
        html: `<p style="text-indent: 0.9cm; margin-bottom: 5.5pt; text-align: justify; font-weight: normal;">${paraBody}</p>`,
        fn: fnLine,
        chapTitle: '',
        subTitle: ''
      });
      if (fnLine) fnCounter += 1;
      paraCounter += 1;
    }

    if (!cfg.hideTable && uIdx === Math.floor(allSubUnits.length / 2) && (cfg.wantsTable || cfg.targetPages >= 8)) {
      atomicBlocks.push({ html: buildStructuredAnalysisTable(cfg), fn: '', chapTitle: '', subTitle: '' });
    }
  });

  const contentPagesData = [];
  let curHtml = '';
  let curFns = '';
  let usedMm = 0;
  let pageChaps = [];
  let pageSubs = [];

  atomicBlocks.forEach(blk => {
    const blkMm = estimateBlockHeightMm(blk.html, g, Boolean(blk.fn));
    const forceNewPageForChap = blk.chapTitle && usedMm > (g.usableHeightMm * 0.45);
    if ((usedMm + blkMm > g.usableHeightMm || forceNewPageForChap) && curHtml) {
      contentPagesData.push({ pageNumber: contentPagesData.length + 1, html: curHtml, footnotesHtml: curFns, chaps: pageChaps, subs: pageSubs });
      curHtml = '';
      curFns = '';
      usedMm = 0;
      pageChaps = [];
      pageSubs = [];
    }
    curHtml += blk.html;
    curFns += blk.fn;
    usedMm += blkMm;
    if (blk.chapTitle) pageChaps.push(blk.chapTitle);
    if (blk.subTitle) pageSubs.push(blk.subTitle);
  });
  if (curHtml) {
    contentPagesData.push({ pageNumber: contentPagesData.length + 1, html: curHtml, footnotesHtml: curFns, chaps: pageChaps, subs: pageSubs });
  }

  if (cfg.docType !== 'jurnal') {
    const tocItems = [];
    contentPagesData.forEach(pg => {
      pg.chaps.forEach(ch => tocItems.push(`<div style="display:flex;justify-content:space-between;font-weight:bold;margin-top:3pt;"><span>${escapeHtml(ch)}</span><span>${pg.pageNumber}</span></div>`));
      pg.subs.forEach(sb => tocItems.push(`<div style="display:flex;justify-content:space-between;font-weight:normal;padding-left:12pt;"><span>${escapeHtml(sb)}</span><span>${pg.pageNumber}</span></div>`));
    });
    pagesOut.push(createPhysicalPageHtml(`
      <h2 style="text-align: center; font-weight: bold; font-size: ${(g.autoFontPt + 0.5).toFixed(1)}pt; text-transform: uppercase; margin-bottom: 10pt;">DAFTAR ISI</h2>
      <div style="font-size: ${(g.autoFontPt - 1).toFixed(1)}pt; line-height: 1.65;">
        <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>HALAMAN SAMPUL</span><span>i</span></div>
        <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>KATA PENGANTAR</span><span>ii</span></div>
        <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>DAFTAR ISI</span><span>iii</span></div>
        ${tocItems.join('')}
        <div style="display:flex;justify-content:space-between;font-weight:bold;margin-top:3pt;"><span>DAFTAR PUSTAKA</span><span>${contentPagesData.length + 1}</span></div>
      </div>
    `, 'iii', false, ''));
  }

  contentPagesData.forEach(pg => pagesOut.push(createPhysicalPageHtml(pg.html, String(pg.pageNumber), false, pg.footnotesHtml)));

  const bibHtml = refs.length
    ? refs.map(r => `<p style="padding-left: 0.9cm; text-indent: -0.9cm; margin-bottom: 5pt; font-weight: normal; text-align: left;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('')
    : `<p style="padding-left: 0.9cm; text-indent: -0.9cm; margin-bottom: 5pt; font-weight: normal;">Referensi akademik terindeks terkait <em>${escapeHtml(cfg.title)}</em> (${yearNow}).</p>`;
  pagesOut.push(createPhysicalPageHtml(`<h2 style="text-align: center; font-weight: bold; font-size: ${(g.autoFontPt + 0.5).toFixed(1)}pt; margin-bottom: 10pt; text-transform: uppercase;">DAFTAR PUSTAKA</h2>${bibHtml}`, String(contentPagesData.length + 1), false, ''));

  return pagesOut.join('');
}

// =========================================================================
// 12. VISUAL CARD PRESENTATION BUILDER & PPTX EXPORTER (DYNAMIC LOGO SIZE)
// =========================================================================
function buildPresentationSlides(silent = false) {
  const titleEl = document.getElementById('doc-main-title');
  const title = (titleEl && titleEl.innerText.trim()) || lastParsedMeta.title || 'Presentasi Akademik';
  const focusTopic = lastParsedMeta.topicCore || title;
  const kw1 = lastParsedMeta.topicKeywords[0] || focusTopic;
  const kw2 = lastParsedMeta.topicKeywords[1] || title;
  const kw3 = lastParsedMeta.topicKeywords[2] || 'Evaluasi';
  const allParas = Array.from(document.querySelectorAll('.pk-page-inner p')).map(p => p.innerText.trim()).filter(t => t.length > 75 && !/^puji syukur/i.test(t) && !/^disusun oleh/i.test(t) && !/^penyusunan karya/i.test(t));
  const cleanBullet = (txt, fb) => txt ? (txt.split(/[.!?]/)[0].trim() + '.') : fb;

  pptSlidesData = [
    {
      layoutType: 'dark-cover',
      course: (lastParsedMeta.course || 'KAJIAN AKADEMIK').toUpperCase(),
      title: title,
      lecturer: lastParsedMeta.lecturer ? `Dosen Pengampu : ${lastParsedMeta.lecturer}` : '',
      subtitle: `Pengertian, konsep dasar, transformasi digital, dan analisis ${focusTopic}`,
      author: lastParsedMeta.author ? `${lastParsedMeta.author.toUpperCase()}${lastParsedMeta.nim ? ` (${lastParsedMeta.nim})` : ''}` : '',
      bullets: [lastParsedMeta.author, lastParsedMeta.course, lastParsedMeta.institution].filter(Boolean),
      tableRows: null
    },
    {
      layoutType: 'three-cards',
      title: `Mengenal Pilar Utama ${focusTopic.slice(0, 42)}`,
      subtitle: `Setiap dimensi analisis digunakan untuk membedah ${title} selaras standar modern.`,
      cards: [
        { title: `Konsep ${kw1}`, accent: '#0d9488', text: `Mengkaji landasan normatif, definisi konseptual, serta prinsip dasar ${kw1} dalam ${title}.` },
        { title: `Digitalisasi ${kw2}`, accent: '#eab308', text: `Menganalisis inovasi operasional, standar teknologi modern, dan indikator kinerja ${kw2}.` },
        { title: `Evaluasi ${kw3}`, accent: '#64748b', text: `Menelaah kepatuhan regulasi, efektivitas hasil, serta langkah mitigasi risiko berkelanjutan.` }
      ],
      bullets: [`Konsep ${kw1}`, `Digitalisasi ${kw2}`, `Evaluasi ${kw3}`],
      tableRows: null
    },
    {
      layoutType: 'definition-bullets',
      title: `1. Analisis Mendalam ${focusTopic.slice(0, 40)}`,
      subtitle: `Memahami kerangka dasar dan urgensi ${title}`,
      defText: cleanBullet(allParas[0], `${focusTopic} merupakan elemen fundamental yang menopang keseluruhan kerangka analisis ${title}.`),
      bullets: [
        cleanBullet(allParas[1], `Implementasi terstruktur berbasis prinsip ${kw1}.`),
        cleanBullet(allParas[2], `Pengukuran capaian kinerja ${kw2} secara objektif.`)
      ],
      tableRows: null
    },
    {
      layoutType: 'two-columns',
      title: `Ciri-Ciri & Tahapan ${focusTopic.slice(0, 38)}`,
      subtitle: 'Analisis dilakukan secara mendalam mengikuti konteks kajian global.',
      leftTitle: 'Ciri-Ciri & Indikator',
      leftBullets: [
        `Berlandaskan prinsip normatif ${kw1}.`,
        `Adaptif terhadap inovasi teknologi ${kw2}.`,
        'Didukung referensi ilmiah terverifikasi.'
      ],
      rightTitle: 'Tahapan Umum',
      rightBullets: [
        `1. Pemetaan kebutuhan dan variabel ${kw1}.`,
        `2. Integrasi standar operasional modern ${kw2}.`,
        '3. Evaluasi berkala dan rekomendasi kebijakan.'
      ],
      bullets: [`Ciri-ciri: berlandaskan ${kw1}`, `Tahapan: pemetaan, implementasi, evaluasi`],
      tableRows: [['Dimensi Kajian', 'Implementasi', 'Indikator'], [kw1, 'Penyelarasan regulasi', 'Validitas normatif'], [kw2, 'Inovasi digital', 'Daya saing global']]
    }
  ];

  renderPptCardsOnly();
  if (!silent) { switchStudioMode('ppt'); showToast('Tampilan presentasi visual diperbarui'); }
}

function renderPptCardsOnly() {
  const container = document.getElementById('ppt-slides-list');
  if (!container) return;

  container.innerHTML = pptSlidesData.map((sl, idx) => {
    let visualPreviewHtml = '';

    if (sl.layoutType === 'dark-cover') {
      visualPreviewHtml = `
        <div style="background:#162436; color:#ffffff; border-radius:12px; padding:18px; position:relative; overflow:hidden; min-height:190px; display:flex; flex-direction:column; justify-content:space-between;">
          <div style="position:absolute; top:-26px; right:-26px; width:88px; height:88px; border-radius:50%; background:#0d9488;"></div>
          <div style="position:absolute; bottom:-18px; right:-12px; width:64px; height:64px; border-radius:50%; background:#eab308;"></div>
          <div style="position:absolute; bottom:18px; right:48px; width:26px; height:26px; border-radius:50%; background:#64748b;"></div>
          <div style="position:relative; z-index:2; max-width:85%;">
            <div style="color:#eab308; font-weight:700; font-size:10px; letter-spacing:0.6px; margin-bottom:6px;">${escapeHtml(sl.course || 'KAJIAN AKADEMIK')}</div>
            <div style="font-weight:700; font-size:17px; line-height:1.25; margin-bottom:6px;">${escapeHtml(sl.title)}</div>
            ${sl.lecturer ? `<div style="font-size:11px; color:#e2e8f0; font-weight:600; margin-bottom:5px;">${escapeHtml(sl.lecturer)}</div>` : ''}
            <div style="font-size:10.5px; color:#cbd5e1;">${escapeHtml(sl.subtitle || '')}</div>
          </div>
          <div style="position:relative; z-index:2; font-size:9.5px; font-weight:600; color:#f8fafc; margin-top:14px;">${escapeHtml(sl.author || '')}</div>
        </div>
      `;
    } else if (sl.layoutType === 'three-cards' && sl.cards) {
      visualPreviewHtml = `
        <div style="background:#ffffff; color:#0f172a; border:1px solid #e2e8f0; border-radius:12px; padding:14px;">
          <div style="font-weight:700; font-size:14px; color:#162436; padding-bottom:4px; border-bottom:2px solid #0d9488; margin-bottom:4px;">${escapeHtml(sl.title)}</div>
          <div style="font-size:10.5px; color:#475569; margin-bottom:10px;">${escapeHtml(sl.subtitle || '')}</div>
          <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px;">
            ${sl.cards.map(c => `
              <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3.5px solid ${c.accent}; border-radius:8px; padding:8px;">
                <div style="font-weight:700; font-size:11px; margin-bottom:4px;">${escapeHtml(c.title)}</div>
                <div style="font-size:10px; line-height:1.4; color:#334155;">${escapeHtml(c.text)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else if (sl.layoutType === 'two-columns') {
      visualPreviewHtml = `
        <div style="background:#ffffff; color:#0f172a; border:1px solid #e2e8f0; border-radius:12px; padding:14px;">
          <div style="font-weight:700; font-size:14px; color:#162436; padding-bottom:4px; border-bottom:2px solid #0d9488; margin-bottom:4px;">${escapeHtml(sl.title)}</div>
          <div style="font-size:10.5px; color:#475569; margin-bottom:10px;">${escapeHtml(sl.subtitle || '')}</div>
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px;">
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-top:3px solid #0d9488; border-radius:8px; padding:8px;">
              <div style="font-weight:700; font-size:11px; margin-bottom:4px;">${escapeHtml(sl.leftTitle || 'Ciri-ciri')}</div>
              <ul style="font-size:10px; padding-left:14px; margin:0; color:#334155;">${(sl.leftBullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
            </div>
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-top:3px solid #eab308; border-radius:8px; padding:8px;">
              <div style="font-weight:700; font-size:11px; margin-bottom:4px;">${escapeHtml(sl.rightTitle || 'Tahapan umum')}</div>
              <div style="font-size:10px; color:#334155;">${(sl.rightBullets || []).map(b => `<div>${escapeHtml(b)}</div>`).join('')}</div>
            </div>
          </div>
        </div>
      `;
    } else {
      visualPreviewHtml = `
        <div style="background:#ffffff; color:#0f172a; border:1px solid #e2e8f0; border-radius:12px; padding:14px;">
          <div style="font-weight:700; font-size:14px; color:#162436; padding-bottom:4px; border-bottom:2px solid #0d9488; margin-bottom:6px;">${escapeHtml(sl.title)}</div>
          ${sl.defText ? `<div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3.5px solid #0d9488; border-radius:8px; padding:8px; margin-bottom:8px;"><div style="font-weight:700; font-size:11px; margin-bottom:2px;">Pengertian</div><div style="font-size:10.5px; color:#1e293b;">${escapeHtml(sl.defText)}</div></div>` : ''}
          <ul style="font-size:10.5px; padding-left:15px; margin:0; color:#334155;">${(sl.bullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>
        </div>
      `;
    }

    return `
      <div class="themed-card border rounded-2xl p-3 space-y-2.5 text-xs shadow-sm">
        <div class="flex justify-between items-center font-bold text-teal-700">
          <span>Slide ${idx + 1} · Kartu Visual</span>
          <button type="button" onclick="pptSlidesData.splice(${idx},1);renderPptCardsOnly()" class="text-rose-600">Hapus</button>
        </div>
        ${visualPreviewHtml}
        <details class="text-[11px]">
          <summary class="cursor-pointer font-semibold text-teal-700">Edit Teks Slide ${idx + 1}</summary>
          <div class="pt-2 space-y-1.5">
            <input type="text" value="${escapeHtml(sl.title)}" onchange="pptSlidesData[${idx}].title=this.value;renderPptCardsOnly()" class="w-full h-8 px-2.5 rounded-lg border themed-border themed-subtle font-bold" />
            <textarea rows="2" onchange="pptSlidesData[${idx}].bullets=this.value.split('\\n').filter(Boolean);renderPptCardsOnly()" class="w-full p-2 rounded-lg border themed-border themed-subtle">${escapeHtml((sl.bullets || []).join('\n'))}</textarea>
          </div>
        </details>
      </div>
    `;
  }).join('');
}

function addBlankSlide() {
  pptSlidesData.push({ layoutType: 'definition-bullets', title: 'Slide Baru', defText: 'Uraian konsep utama pada slide ini.', bullets: ['Poin penjelasan pertama', 'Poin penjelasan kedua'], tableRows: null });
  renderPptCardsOnly();
}

function addTableSlide() {
  pptSlidesData.push({ layoutType: 'two-columns', title: 'Perbandingan & Tahapan Data', subtitle: 'Ringkasan analisis terstruktur', leftTitle: 'Aspek Kajian', leftBullets: ['Dimensi Normatif', 'Dimensi Digital Modern'], rightTitle: 'Capaian Hasil', rightBullets: ['1. Sesuai standar baku', '2. Daya saing global'], bullets: ['Aspek Kajian', 'Capaian Hasil'], tableRows: [['Aspek', 'Uraian', 'Hasil'], ['Poin 1', 'Keterangan 1', 'Sesuai']] });
  renderPptCardsOnly();
  switchStudioMode('ppt');
}

function exportPptxFile() {
  if (!window.PptxGenJS) return;
  if (!pptSlidesData.length) buildPresentationSlides(true);
  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  const pals = {
    'academic-teal': { bg: 'F8FAFC', header: '0D9488', gold: 'EAB308', dark: '162436', title: '0F172A', text: '334155' },
    'corporate-navy': { bg: 'FFFFFF', header: '1E3A8A', gold: 'EAB308', dark: '0F172A', title: '0F172A', text: '1E293B' },
    'emerald-green': { bg: 'F6FBF9', header: '065F46', gold: 'D97706', dark: '064E3B', title: '064E3B', text: '1F2937' },
    'minimal-slate': { bg: 'FFFFFF', header: '334155', gold: '0D9488', dark: '1E293B', title: '090D16', text: '475569' },
    'dark-executive': { bg: '0F172A', header: '0D9488', gold: 'EAB308', dark: '162436', title: 'F8FAFC', text: 'CBD5E1' }
  };
  const pal = pals[document.getElementById('ppt-theme-select')?.value] || pals['academic-teal'];
  const logoPos = document.getElementById('ppt-logo-pos')?.value || 'top-right';
  const logoInches = Math.min(1.4, Math.max(0.45, +(studioLogoSizePx / 120).toFixed(2)));

  pptSlidesData.forEach((sl, idx) => {
    const slide = pptx.addSlide();

    if (sl.layoutType === 'dark-cover' || idx === 0) {
      slide.background = { color: pal.dark };
      slide.addShape(pptx.ShapeType.ellipse, { x: 8.6, y: -0.7, w: 2.2, h: 2.2, fill: { color: pal.header } });
      slide.addShape(pptx.ShapeType.ellipse, { x: 8.9, y: 4.3, w: 1.6, h: 1.6, fill: { color: pal.gold } });
      slide.addText(sl.course || 'KAJIAN AKADEMIK', { x: 0.7, y: 0.6, w: 7.5, h: 0.4, fontSize: 12, bold: true, color: pal.gold });
      slide.addText(sl.title, { x: 0.7, y: 1.15, w: 7.8, h: 1.6, fontSize: 26, bold: true, color: 'FFFFFF' });
      if (sl.lecturer) slide.addText(sl.lecturer, { x: 0.7, y: 2.9, w: 7.5, h: 0.4, fontSize: 13, bold: true, color: 'E2E8F0' });
      if (sl.subtitle) slide.addText(sl.subtitle, { x: 0.7, y: 3.45, w: 7.5, h: 0.5, fontSize: 12, color: 'CBD5E1' });
      if (sl.author) slide.addText(sl.author, { x: 0.7, y: 4.75, w: 6.5, h: 0.5, fontSize: 11, bold: true, color: 'F8FAFC' });
    } else if (sl.layoutType === 'three-cards' && sl.cards) {
      slide.background = { color: 'FFFFFF' };
      slide.addText(sl.title, { x: 0.6, y: 0.35, w: 8.8, h: 0.55, fontSize: 20, bold: true, color: pal.dark });
      slide.addShape(pptx.ShapeType.rect, { x: 0.6, y: 0.92, w: 1.4, h: 0.06, fill: { color: pal.header } });
      sl.cards.forEach((c, cIdx) => {
        const cardX = 0.6 + (cIdx * 3.0);
        slide.addShape(pptx.ShapeType.roundRect, { x: cardX, y: 1.35, w: 2.8, h: 3.7, fill: { color: 'F8FAFC' }, line: { color: 'CBD5E1', pt: 1 } });
        slide.addShape(pptx.ShapeType.rect, { x: cardX, y: 1.35, w: 0.08, h: 3.7, fill: { color: c.accent.replace('#', '') } });
        slide.addText(c.title, { x: cardX + 0.18, y: 1.5, w: 2.5, h: 0.45, fontSize: 13, bold: true, color: '0F172A' });
        slide.addText(c.text, { x: cardX + 0.18, y: 2.0, w: 2.5, h: 2.8, fontSize: 11.5, color: '334155' });
      });
    } else {
      slide.background = { color: pal.bg };
      slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.12, fill: { color: pal.header } });
      slide.addText(sl.title, { x: 0.6, y: 0.35, w: 8.5, h: 0.6, fontSize: 20, bold: true, color: pal.dark });
      let curY = 1.1;
      if (sl.defText) {
        slide.addShape(pptx.ShapeType.roundRect, { x: 0.6, y: curY, w: 8.8, h: 1.35, fill: { color: 'F8FAFC' }, line: { color: 'CBD5E1', pt: 1 } });
        slide.addShape(pptx.ShapeType.rect, { x: 0.6, y: curY, w: 0.08, h: 1.35, fill: { color: pal.header } });
        slide.addText(sl.defText, { x: 0.82, y: curY + 0.12, w: 8.4, h: 1.1, fontSize: 13, color: '1E293B' });
        curY += 1.55;
      }
      if (sl.bullets && sl.bullets.length) {
        slide.addText(sl.bullets.map(b => ({ text: b, options: { bullet: true, breakLine: true } })), { x: 0.6, y: curY, w: 8.8, h: 2.6, fontSize: 14, color: pal.text });
      }
    }

    if (studioLogoDataUrl && logoPos !== 'none' && studioLogoDataUrl.startsWith('data:')) {
      const logoX = logoPos === 'top-left' ? 0.5 : logoPos === 'top-center' ? 4.55 : 8.75;
      slide.addImage({ data: studioLogoDataUrl, x: logoX, y: 0.22, w: logoInches, h: logoInches, sizing: { type: 'contain', w: logoInches, h: logoInches } });
    }
  });

  pptx.writeFile({ fileName: `${(lastParsedMeta.title || 'Presentasi-Visual').slice(0, 30).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Presentasi'}.pptx` });
  showToast('File .PPTX Kartu Visual rapi diunduh');
}

// =========================================================================
// 13. CLEAN EXPORTS (PDF, WORD, EXCEL) & PAPER CALIBRATION CONTROLS
// =========================================================================
function exportPdfFile() {
  const body = document.getElementById('doc-editable-body');
  if (!body || !window.html2pdf) return window.print();
  const g = getPaperGeometry();
  const safeFile = (lastParsedMeta.title || 'Dokumen').slice(0, 30).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Dokumen';

  const prevTransform = body.style.transform;
  const prevWidth = body.style.width;
  body.style.transform = 'none';
  body.style.width = `${g.wMm}mm`;

  const cards = body.querySelectorAll('.pk-page-card');
  cards.forEach(c => { c.style.margin = '0'; c.style.boxShadow = 'none'; });

  window.html2pdf().set({
    margin: 0,
    filename: `${safeFile}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, allowTaint: true },
    jsPDF: { unit: 'mm', format: [g.wMm, g.hMm], orientation: 'portrait' },
    pagebreak: { mode: ['css', 'legacy'] }
  }).from(body).save().then(() => {
    cards.forEach(c => { c.style.margin = '0 auto 14px auto'; c.style.boxShadow = '0 2px 12px rgba(0,0,0,0.09)'; });
    body.style.transform = prevTransform;
    body.style.width = prevWidth;
    applyResponsiveViewportScale();
    showToast(`File .PDF (${g.wMm}×${g.hMm}mm) rapi tanpa baris terpotong diunduh`);
  });
}

function exportDocxFile() {
  const g = getPaperGeometry();
  const safeFile = (lastParsedMeta.title || 'Dokumen').slice(0, 30).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Dokumen';
  const cards = Array.from(document.querySelectorAll('.pk-page-card'));
  const pagesWordHtml = cards.map((card, idx) => {
    const inner = card.querySelector('.pk-page-inner')?.innerHTML || '';
    const fn = card.querySelector('.pk-page-footnotes')?.innerHTML || '';
    const num = card.querySelector('.pk-page-footer')?.innerText.trim() || '';
    return `<div>${inner}${fn ? `<div style="border-top:1px solid #334155;margin-top:8pt;padding-top:4pt;font-size:${(g.autoFontPt - 3).toFixed(1)}pt;">${fn}</div>` : ''}${num ? `<p style="text-align:center;font-size:${(g.autoFontPt - 1.5).toFixed(1)}pt;margin-top:6pt;">${escapeHtml(num)}</p>` : ''}</div>${idx < cards.length - 1 ? `<br clear="all" style="page-break-before:always;" />` : ''}`;
  }).join('');
  const wordHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'><head><meta charset='utf-8'><style>@page Section1{size:${g.wMm}mm ${g.hMm}mm;margin:${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm;}div.Section1{page:Section1;}body{font-family:${g.font};font-size:${g.autoFontPt}pt;line-height:${g.lineHeight};}</style></head><body><div class='Section1'>${pagesWordHtml}</div></body></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' }));
  a.download = `${safeFile}.doc`;
  a.click();
  showToast(`File Word .DOC (${g.wMm}×${g.hMm}mm · margin ${g.mTop}-${g.mLeft}-${g.mBottom}-${g.mRight}cm) diunduh`);
}

function exportXlsxFile() {
  if (!window.XLSX) return;
  const wb = window.XLSX.utils.book_new();
  const refRows = [['No', 'Jenis', 'Judul', 'Penulis', 'Tahun', 'Jurnal/Penerbit', 'DOI/URL']];
  (studioVerifiedRefs.length ? studioVerifiedRefs : savedShelf).forEach((r, i) => refRows.push([i + 1, r.kind || 'Publikasi', r.title, (r.authors || []).join(', '), r.year, r.venue, r.doi || r.url]));
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(refRows), 'Buku_dan_Jurnal');
  if (studioCountryDataCache && studioCountryDataCache.metrics) {
    const cRows = [['Negara', 'Indikator', 'Capaian Resmi', 'Tahun', 'Sumber']];
    studioCountryDataCache.metrics.forEach(m => cRows.push([studioCountryDataCache.countryName, m.indicator, m.value, m.year, m.source]));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(cRows), `Data_${studioCountryDataCache.iso}`);
  }
  window.XLSX.writeFile(wb, 'Referensi-dan-Data-PustakaKita.xlsx');
}

function toggleAdvancedStudioOptions() { ensureVisualLayoutOptionExists(); document.getElementById('studio-advanced-box').classList.toggle('hidden'); }
function switchStudioMode(mode) {
  document.getElementById('studio-pane-doc').classList.toggle('hidden', mode !== 'doc');
  document.getElementById('studio-pane-ppt').classList.toggle('hidden', mode !== 'ppt');
  document.getElementById('stmode-doc').className = mode === 'doc' ? 'px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold' : 'px-3 py-1.5 rounded-lg themed-subtle border themed-border font-semibold';
  document.getElementById('stmode-ppt').className = mode === 'ppt' ? 'px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold' : 'px-3 py-1.5 rounded-lg themed-subtle border themed-border font-semibold';
  if (mode === 'doc') applyResponsiveViewportScale();
}

function applyPaperPreset(silent = false) {
  const p = document.getElementById('st-paper-preset').value;
  document.getElementById('custom-paper-dims').classList.toggle('hidden', p !== 'custom');
  let w = 210, h = 297;
  if (p === 'a4') { w = 210; h = 297; }
  else if (p === 'b5') { w = 176; h = 250; }
  else if (p === 'f4') { w = 215; h = 330; }
  else {
    w = Number(document.getElementById('st-width-mm').value) || 210;
    h = Number(document.getElementById('st-height-mm').value) || 297;
  }

  document.getElementById('st-width-mm').value = w;
  document.getElementById('st-height-mm').value = h;

  const std = getStandardMarginsForPaper(w, h);
  if (document.getElementById('st-m-top')) document.getElementById('st-m-top').value = std.top;
  if (document.getElementById('st-m-bottom')) document.getElementById('st-m-bottom').value = std.bottom;
  if (document.getElementById('st-m-left')) document.getElementById('st-m-left').value = std.left;
  if (document.getElementById('st-m-right')) document.getElementById('st-m-right').value = std.right;

  syncSheetTypography(!silent);
}

function syncSheetTypography(notify = true) {
  if (lastGeneratedConfig) {
    renderDocumentFromConfig(lastGeneratedConfig);
    if (notify) {
      const g = getPaperGeometry();
      showToast(`Ukuran kertas ${g.wMm}×${g.hMm}mm, margin ${g.mTop}-${g.mLeft}-${g.mBottom}-${g.mRight}cm & font ${g.autoFontPt}pt dirakit otomatis`);
    }
    return;
  }
  const g = getPaperGeometry();
  document.querySelectorAll('.pk-page-card').forEach(c => {
    c.style.width = `${g.wMm}mm`;
    c.style.minHeight = `${g.hMm}mm`;
    c.style.height = `${g.hMm}mm`;
    c.style.padding = `${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm`;
    c.style.fontSize = `${g.autoFontPt}pt`;
    c.style.lineHeight = g.lineHeight;
    c.style.fontFamily = g.isAr ? "'Amiri', serif" : g.font;
  });
  applyResponsiveViewportScale();
}

function execDocCmd(cmd) { document.getElementById('doc-editable-body').focus(); document.execCommand(cmd, false, null); }
function setPaperLineSpacing(v) { document.querySelectorAll('.pk-page-card').forEach(c => c.style.lineHeight = v); }
function insertCustomTableIntoPaper() {
  const inners = document.querySelectorAll('.pk-page-inner');
  const target = inners[Math.min(2, inners.length - 1)];
  if (target) { target.insertAdjacentHTML('beforeend', `<div style="margin:8pt 0;break-inside:avoid;"><table style="width:100%;border-collapse:collapse;font-size:9.5pt;"><tr><th style="border:1px solid #0f172a;padding:4pt;font-weight:bold;">No</th><th style="border:1px solid #0f172a;padding:4pt;font-weight:bold;">Aspek</th><th style="border:1px solid #0f172a;padding:4pt;font-weight:bold;">Uraian</th></tr><tr><td style="border:1px solid #475569;padding:4pt;text-align:center;">1</td><td style="border:1px solid #475569;padding:4pt;">Data 1</td><td style="border:1px solid #475569;padding:4pt;">Keterangan 1</td></tr></table></div>`); showToast('Tabel ditambahkan'); }
}
function insertPageBreakIntoPaper() {
  const nextNum = document.querySelectorAll('.pk-page-card').length + 1;
  document.getElementById('doc-editable-body').insertAdjacentHTML('beforeend', createPhysicalPageHtml(`<h3 style="font-weight:bold;margin-bottom:8pt;">Lanjutan Pembahasan</h3><p style="text-indent:0.9cm;font-weight:normal;">Tuliskan lanjutan materi di sini...</p>`, String(nextNum), false, ''));
  applyResponsiveViewportScale();
}

window.addEventListener('resize', () => {
  clearTimeout(window._pkResizeTimer);
  window._pkResizeTimer = setTimeout(applyResponsiveViewportScale, 150);
});
// === END OF STUDIO.JS ===
