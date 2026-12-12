// =========================================================================
// PUSTAKAKITA — STUDIO, REAL-TIME INDEXER & MULTI-SCRIPT EXPORT ENGINE
// =========================================================================

const SUPABASE_URL = 'https://fnytxfzkazyaecjypxxr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_hS1bH5nh8NIcngbMxtb7ag_o7w2O1IP';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// State Management
let currentLang = localStorage.getItem('pk_lang') || 'id';
let currentTheme = localStorage.getItem('pk_theme') || 'light';
let savedShelf = JSON.parse(localStorage.getItem('pk_shelf') || '[]');
let privateWorks = JSON.parse(localStorage.getItem('pk_private_works') || '[]');
let userProfile = JSON.parse(localStorage.getItem('pk_user_profile') || '{"name":"Pengguna","shelfName":"Rak Pribadi","shelfIcon":""}');

let publicWorks = [];
let catalogItems = [];
let activeModalItem = null;
let activeCitationFmt = 'apa';

// Studio State
let studioLogoDataUrl = '';
let studioTemplateSections = [];
let studioExcelTables = [];
let studioVerifiedRefs = [];
let pptSlidesData = [];
let coachExtractedText = '';
let variationCounter = 0;

let ownerHash = localStorage.getItem('pk_owner_hash');
if (!ownerHash) {
  ownerHash = 'anon_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('pk_owner_hash', ownerHash);
}

// =========================================================================
// INITIALIZATION
// =========================================================================
document.addEventListener('DOMContentLoaded', async () => {
  setTheme(currentTheme);
  setUiLanguage(currentLang);
  applyProfileToUI();
  switchMainView('explore');
  updateShelfBadges();

  await loadGalleryWorks();
  await loadLiveDiscovery('latest');
  loadDiscussions();
});

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3000);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// =========================================================================
// THEME, LANGUAGE & PROFILE CUSTOMIZATION
// =========================================================================
function setTheme(theme) {
  currentTheme = theme;
  localStorage.setItem('pk_theme', theme);
  const html = document.documentElement;
  html.classList.remove('dark', 'theme-sepia', 'theme-dark');
  if (theme === 'sepia') html.classList.add('theme-sepia');
  if (theme === 'dark') html.classList.add('dark', 'theme-dark');

  ['light', 'sepia', 'dark'].forEach(t => {
    const btn = document.getElementById('btn-theme-' + t);
    if (!btn) return;
    btn.className = t === theme
      ? 'px-1.5 sm:px-2 py-1 rounded-md bg-teal-700 text-white transition'
      : 'px-1.5 sm:px-2 py-1 rounded-md themed-text-muted hover:text-teal-700 transition';
  });
}

function setUiLanguage(lang) {
  currentLang = lang;
  localStorage.setItem('pk_lang', lang);
  const sel = document.getElementById('ui-lang-select');
  if (sel) sel.value = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

function openProfileModal() {
  document.getElementById('prof-user-name').value = userProfile.name || '';
  document.getElementById('prof-shelf-name').value = userProfile.shelfName || 'Rak Pribadi';
  document.getElementById('profile-modal').classList.remove('hidden');
}

function closeProfileModal() {
  document.getElementById('profile-modal').classList.add('hidden');
}

function handleShelfIconUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxDim = 160;
      const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      userProfile.shelfIcon = canvas.toDataURL('image/jpeg', 0.8);
      showToast('Ikon foto galeri siap disimpan');
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function saveUserProfile(e) {
  e.preventDefault();
  userProfile.name = document.getElementById('prof-user-name').value.trim() || 'Pengguna';
  userProfile.shelfName = document.getElementById('prof-shelf-name').value.trim() || 'Rak Pribadi';
  localStorage.setItem('pk_user_profile', JSON.stringify(userProfile));
  applyProfileToUI();
  closeProfileModal();
  showToast('Profil & nama rak diperbarui');
}

function applyProfileToUI() {
  const name = userProfile.name || 'Pengguna';
  const shelf = userProfile.shelfName || 'Rak Pribadi';

  const headerName = document.getElementById('header-user-name');
  if (headerName) headerName.textContent = name;

  const navD = document.getElementById('nav-shelf-label-d');
  const navM = document.getElementById('nav-shelf-label-m');
  const heading = document.getElementById('shelf-custom-heading');
  if (navD) navD.textContent = shelf;
  if (navM) navM.textContent = shelf;
  if (heading) heading.textContent = shelf;

  const stAuthor = document.getElementById('st-author');
  if (stAuthor && !stAuthor.value && name !== 'Pengguna') stAuthor.value = name;

  const chatNick = document.getElementById('chat-nickname');
  if (chatNick && !chatNick.value && name !== 'Pengguna') chatNick.value = name;

  const iconBox = document.getElementById('shelf-icon-preview');
  if (iconBox) {
    if (userProfile.shelfIcon) {
      iconBox.innerHTML = `<img src="${userProfile.shelfIcon}" alt="Ikon Rak" class="w-full h-full object-cover" />`;
    } else {
      iconBox.textContent = shelf.charAt(0).toUpperCase();
    }
  }
}

// =========================================================================
// NAVIGATION
// =========================================================================
function switchMainView(view, e) {
  if (e) e.preventDefault();
  ['explore', 'studio', 'coach', 'shelves', 'discuss'].forEach(v => {
    const sec = document.getElementById('view-' + v);
    if (sec) sec.classList.toggle('hidden', v !== view);

    const dBtn = document.getElementById('dnav-' + v);
    const mBtn = document.getElementById('mnav-' + v);
    if (dBtn) {
      dBtn.className = v === view
        ? 'px-3 py-1.5 rounded-lg bg-teal-700 text-white transition flex items-center gap-1.5'
        : 'px-3 py-1.5 rounded-lg themed-text-muted hover:text-teal-700 transition flex items-center gap-1.5';
    }
    if (mBtn) {
      mBtn.className = v === view
        ? 'py-1.5 px-1 rounded-lg bg-teal-700 text-white transition truncate'
        : 'py-1.5 px-1 rounded-lg themed-text-muted transition truncate';
    }
  });

  if (view === 'shelves') renderShelves();
  if (view === 'discuss') loadDiscussions();
}

// =========================================================================
// LIVE AUTO-UPDATING GLOBAL REPOSITORY (SCOPUS, SINTA, NOVELS, CLASSICS)
// =========================================================================
async function loadLiveDiscovery(mode) {
  const grid = document.getElementById('catalog-grid');
  const statusEl = document.getElementById('results-status');
  const sortEl = document.getElementById('sort-order');

  document.getElementById('search-input').value = '';
  document.getElementById('btn-clear-search').classList.add('hidden');
  sortEl.value = mode === 'oldest' ? 'oldest' : 'newest';

  statusEl.textContent = mode === 'oldest'
    ? 'Menyinkronkan arsip klasik terlama...'
    : 'Menyinkronkan jurnal Scopus, SINTA, novel & karya terbaru...';

  grid.innerHTML = `<div class="col-span-full themed-card border rounded-2xl p-8 text-center text-sm themed-text-muted">Memuat katalog langsung dari repositori internasional &amp; komunitas...</div>`;

  const tasks = [];

  // 1. Live Community Works (Supabase)
  tasks.push(Promise.resolve(
    publicWorks.map(w => ({
      id: 'comm-' + w.id,
      source: 'PustakaKita · Terbitan Baru',
      tier: `${w.category_tag} · Baca Penuh`,
      readerType: 'inline',
      title: w.title,
      authors: [w.creator],
      year: new Date(w.created_at).getFullYear(),
      sortYear: new Date(w.created_at).getFullYear(),
      venue: 'PustakaKita Global Repository',
      doi: '',
      pdfUrl: w.external_url || '',
      url: w.external_url || window.location.href,
      isOA: true,
      abstract: w.description || ''
    }))
  ));

  // 2. Scopus / Global Indexed Articles
  tasks.push(
    fetch(`https://api.openalex.org/works?filter=has_abstract:true,is_oa:true&sort=publication_date:desc&per-page=6`)
      .then(r => r.json())
      .then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / Global · Terbaru')))
      .catch(() => [])
  );

  // 3. SINTA Indonesia Journals
  tasks.push(
    fetch(`https://api.openalex.org/works?filter=institutions.country_code:ID,is_oa:true&sort=publication_date:desc&per-page=5`)
      .then(r => r.json())
      .then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA Indonesia · Terbaru')))
      .catch(() => [])
  );

  // 4. Novels & Classic Books (Project Gutenberg)
  const gutSort = mode === 'oldest' ? 'ascending' : 'popular';
  tasks.push(
    fetch(`https://gutendex.com/books/?topic=fiction&sort=${gutSort}`)
      .then(r => r.json())
      .then(d => (d.results || []).slice(0, 6).map(g => mapGutenbergBook(g)))
      .catch(() => [])
  );

  catalogItems = (await Promise.all(tasks)).flat();
  statusEl.textContent = mode === 'oldest'
    ? 'Katalog Otomatis: Urutan Klasik Terlama → Terbaru'
    : 'Katalog Otomatis: Terbitan Terbaru, Scopus, SINTA & Novel Dunia';
  applyCurrentFilter();
}

function triggerCurrentSearchOrLive() {
  const q = document.getElementById('search-input').value.trim();
  if (q) performGlobalSearch(q, document.getElementById('search-source').value);
  else {
    const src = document.getElementById('search-source').value;
    if (src === 'novels') quickSearchWithSource('Novel', 'novels');
    else if (src === 'sinta') quickSearchWithSource('Indonesia', 'sinta');
    else if (src === 'scopus') quickSearchWithSource('Science', 'scopus');
    else if (src === 'books') quickSearchWithSource('History', 'books');
    else loadLiveDiscovery('latest');
  }
}

function quickSearchWithSource(query, src) {
  document.getElementById('search-input').value = query;
  document.getElementById('search-source').value = src;
  document.getElementById('btn-clear-search').classList.remove('hidden');
  performGlobalSearch(query, src);
}

function handleSearchSubmit(e) {
  e.preventDefault();
  const q = document.getElementById('search-input').value.trim();
  if (!q) return loadLiveDiscovery('latest');
  document.getElementById('btn-clear-search').classList.remove('hidden');
  performGlobalSearch(q, document.getElementById('search-source').value);
}

async function performGlobalSearch(query, source) {
  const grid = document.getElementById('catalog-grid');
  const statusEl = document.getElementById('results-status');
  statusEl.textContent = `Menelusuri "${query}" di basis data global...`;
  grid.innerHTML = `<div class="col-span-full themed-card border rounded-2xl p-8 text-center text-sm themed-text-muted">Mengambil referensi sah Scopus, SINTA, novel, dan buku dunia...</div>`;

  const enc = encodeURIComponent(query);
  const tasks = [];

  if (source === 'all' || source === 'community') {
    const qLower = query.toLowerCase();
    tasks.push(Promise.resolve(
      publicWorks
        .filter(w => (w.title || '').toLowerCase().includes(qLower) || (w.description || '').toLowerCase().includes(qLower))
        .map(w => ({
          id: 'comm-' + w.id,
          source: 'PustakaKita · Komunitas',
          tier: `${w.category_tag} · Baca Penuh`,
          readerType: 'inline',
          title: w.title,
          authors: [w.creator],
          year: new Date(w.created_at).getFullYear(),
          sortYear: new Date(w.created_at).getFullYear(),
          venue: 'PustakaKita Global Repository',
          doi: '',
          pdfUrl: w.external_url || '',
          url: w.external_url || window.location.href,
          isOA: true,
          abstract: w.description || ''
        }))
    ));
  }

  if (source === 'all' || source === 'scopus') {
    tasks.push(
      fetch(`https://api.openalex.org/works?search=${enc}&filter=type:article&per-page=6`)
        .then(r => r.json())
        .then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / Indexed Journal')))
        .catch(() => [])
    );
  }

  if (source === 'all' || source === 'sinta') {
    tasks.push(
      fetch(`https://api.openalex.org/works?search=${enc}&filter=institutions.country_code:ID,type:article&per-page=6`)
        .then(r => r.json())
        .then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA / Garuda Indonesia')))
        .catch(() => [])
    );
  }

  if (source === 'all' || source === 'novels') {
    tasks.push(
      fetch(`https://gutendex.com/books/?search=${enc}`)
        .then(r => r.json())
        .then(d => (d.results || []).slice(0, 6).map(g => mapGutenbergBook(g)))
        .catch(() => [])
    );
  }

  if (source === 'all' || source === 'books') {
    tasks.push(
      fetch(`https://openlibrary.org/search.json?q=${enc}&has_fulltext=true&limit=6`)
        .then(r => r.json())
        .then(d => (d.docs || []).map(b => {
          const iaId = Array.isArray(b.ia) ? b.ia[0] : '';
          const pubYear = Number(b.first_publish_year) || 1900;
          return {
            id: 'ia-' + b.key,
            source: 'Internet Archive · Book',
            tier: iaId ? 'Buku Dunia · Reader Tersemat' : 'Open Library',
            readerType: iaId ? 'archive' : 'abstract',
            iaId: iaId,
            title: b.title || 'Untitled Book',
            authors: (b.author_name || []).slice(0, 3),
            year: b.first_publish_year || 'Klasik',
            sortYear: pubYear,
            venue: (b.publisher && b.publisher[0]) || 'Internet Archive Global Library',
            doi: (b.isbn && b.isbn[0]) ? `ISBN: ${b.isbn[0]}` : '',
            pdfUrl: iaId ? `https://archive.org/download/${iaId}/${iaId}.pdf` : '',
            url: iaId ? `https://archive.org/details/${iaId}` : `https://openlibrary.org${b.key}`,
            isOA: Boolean(iaId),
            abstract: `Buku internasional terverifikasi (${b.edition_count || 1} edisi). Subjek: ${(b.subject || []).slice(0, 5).join(', ') || 'Literatur Umum'}.`
          };
        }))
        .catch(() => [])
    );
  }

  catalogItems = (await Promise.all(tasks)).flat();
  statusEl.textContent = `Hasil pencarian untuk "${query}"`;
  applyCurrentFilter();
}

function mapOpenAlexWork(w, label) {
  const directPdf = w.best_oa_location?.pdf_url || w.primary_location?.pdf_url || '';
  const landingUrl = w.best_oa_location?.landing_page_url || w.open_access?.oa_url || `https://scholar.google.com/scholar?q=${encodeURIComponent(w.title || '')}`;
  const yr = Number(w.publication_year) || 2024;
  return {
    id: 'oa-' + w.id,
    source: label,
    tier: directPdf ? `${label} · PDF` : label,
    readerType: directPdf ? 'pdf' : 'abstract',
    title: w.title || 'Untitled Work',
    authors: (w.authorships || []).slice(0, 4).map(a => a.author?.display_name).filter(Boolean),
    year: yr,
    sortYear: yr,
    venue: w.primary_location?.source?.display_name || 'Academic Repository',
    doi: (w.doi || '').replace('https://doi.org/', ''),
    pdfUrl: directPdf,
    url: landingUrl,
    isOA: Boolean(directPdf || w.open_access?.is_oa),
    abstract: reconstructInvertedAbstract(w.abstract_inverted_index) || 'Abstrak lengkap tersedia pada tautan jurnal atau salinan Google Scholar.'
  };
}

function mapGutenbergBook(g) {
  const birthYear = (g.authors && g.authors[0] && g.authors[0].birth_year) ? Number(g.authors[0].birth_year) + 35 : 1850;
  const txtUrl = g.formats?.['text/plain; charset=utf-8'] || g.formats?.['text/plain; charset=us-ascii'] || '';
  const htmlUrl = g.formats?.['text/html'] || '';
  return {
    id: 'gt-' + g.id,
    source: 'Project Gutenberg · Novel & Buku',
    tier: 'Novel / Buku · Baca Penuh',
    readerType: 'gutenberg',
    gutenbergId: g.id,
    title: g.title,
    authors: (g.authors || []).map(a => a.name),
    year: birthYear < 1950 ? `Klasik (~${birthYear})` : 'Public Domain',
    sortYear: birthYear,
    venue: 'Project Gutenberg Global Library',
    doi: '',
    pdfUrl: txtUrl || htmlUrl,
    url: `https://www.gutenberg.org/ebooks/${g.id}`,
    isOA: true,
    abstract: `Novel / buku lengkap yang dapat dibaca langsung di dalam layar PustakaKita. Subjek: ${(g.subjects || []).slice(0, 4).join('; ') || 'Sastra Dunia'}.`
  };
}

function reconstructInvertedAbstract(inv) {
  if (!inv || typeof inv !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(inv)) {
    positions.forEach(pos => { words[pos] = word; });
  }
  return words.join(' ').trim();
}

function applyCurrentFilter() {
  const oaOnly = document.getElementById('filter-oa-only').checked;
  const sortOrder = document.getElementById('sort-order').value;
  let filtered = oaOnly ? catalogItems.filter(i => i.isOA) : [...catalogItems];

  if (sortOrder === 'newest') filtered.sort((a, b) => (b.sortYear || 0) - (a.sortYear || 0));
  else if (sortOrder === 'oldest') filtered.sort((a, b) => (a.sortYear || 9999) - (b.sortYear || 9999));

  window._renderedCatalog = filtered;
  document.getElementById('results-count').textContent = filtered.length;
  renderCatalog(filtered);
}

function renderCatalog(list) {
  const grid = document.getElementById('catalog-grid');
  if (!list.length) {
    grid.innerHTML = `<div class="col-span-full themed-card border rounded-2xl p-8 text-center text-sm themed-text-muted">Tidak ditemukan publikasi pada filter ini.</div>`;
    return;
  }

  grid.innerHTML = list.map((item, idx) => {
    const isSaved = savedShelf.some(s => s.id === item.id);
    const authorText = item.authors && item.authors.length ? item.authors.join(', ') : 'Penulis Tidak Tercantum';
    return `
      <article class="themed-card border rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-teal-600/60 transition shadow-2xs">
        <div>
          <div class="flex items-center justify-between gap-2 mb-2.5">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-teal-700/10 text-teal-800 dark:text-teal-300">${escapeHtml(item.tier)}</span>
            <span class="text-[11px] font-mono themed-text-muted">${escapeHtml(String(item.year))}</span>
          </div>
          <h3 class="font-serif font-semibold text-base leading-snug line-clamp-2">${escapeHtml(item.title)}</h3>
          <p class="text-xs themed-text-muted mt-1.5 line-clamp-1">${escapeHtml(authorText)}</p>
          <p class="text-[11px] text-teal-700 dark:text-teal-400 font-medium mt-0.5 line-clamp-1">${escapeHtml(item.venue)}</p>
          <p class="text-xs themed-text-muted mt-2.5 line-clamp-3 leading-relaxed">${escapeHtml(item.abstract)}</p>
        </div>
        <div class="pt-3 border-t themed-border flex items-center justify-between gap-2">
          <button type="button" onclick="openCatalogItem(${idx})" class="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition">
            Baca di Web Ini
          </button>
          <button type="button" onclick="toggleSaveItemByIndex(${idx})" class="px-3 py-1.5 rounded-lg border themed-border themed-subtle hover:border-teal-600 text-xs font-semibold transition">
            ${isSaved ? '✓ Tersimpan' : '+ Rak'}
          </button>
        </div>
      </article>
    `;
  }).join('');
}

function openCatalogItem(idx) {
  const list = window._renderedCatalog || catalogItems;
  const item = list[idx];
  if (item) openReaderModal(item);
}

// =========================================================================
// IN-APP READER MODAL & CITATION BRIDGE
// =========================================================================
function switchReaderTab(tab) {
  document.getElementById('reader-pane-read').classList.toggle('hidden', tab !== 'read');
  document.getElementById('reader-pane-cite').classList.toggle('hidden', tab !== 'cite');
  document.getElementById('rtab-read').className = tab === 'read'
    ? 'px-3 py-1 rounded-lg bg-teal-700 text-white font-semibold'
    : 'px-3 py-1 rounded-lg themed-card border themed-border font-semibold';
  document.getElementById('rtab-cite').className = tab === 'cite'
    ? 'px-3 py-1 rounded-lg bg-teal-700 text-white font-semibold'
    : 'px-3 py-1 rounded-lg themed-card border themed-border font-semibold';
}

async function openReaderModal(item) {
  activeModalItem = item;
  document.getElementById('modal-badge').textContent = item.tier || item.source || 'PUBLICATION';
  document.getElementById('modal-title').textContent = item.title;
  const authors = (item.authors && item.authors.length) ? item.authors.join(', ') : 'Anonim';
  document.getElementById('modal-meta').textContent = `${authors} · ${item.year || ''} · ${item.venue || ''}`;
  document.getElementById('modal-abstract').textContent = item.abstract || '';

  const pdfBtn = document.getElementById('modal-pdf-link');
  if (item.pdfUrl) {
    pdfBtn.href = item.pdfUrl;
    pdfBtn.classList.remove('hidden');
  } else {
    pdfBtn.classList.add('hidden');
  }

  document.getElementById('modal-external-link').href = item.url || '#';
  document.getElementById('modal-scholar-link').href = `https://scholar.google.com/scholar?q=${encodeURIComponent(item.title)}`;

  updateModalSaveButton();
  setCitationFormat('apa');
  switchReaderTab('read');
  document.getElementById('reader-modal').classList.remove('hidden');

  const statusEl = document.getElementById('inapp-reader-status');
  const textViewer = document.getElementById('inapp-text-viewer');
  const frameViewer = document.getElementById('inapp-frame-viewer');
  textViewer.classList.add('hidden');
  frameViewer.classList.add('hidden');
  frameViewer.src = 'about:blank';

  if (item.readerType === 'inline') {
    statusEl.textContent = 'Menampilkan naskah lengkap langsung di PustakaKita:';
    textViewer.textContent = item.abstract || '';
    textViewer.classList.remove('hidden');
  } else if (item.readerType === 'gutenberg' && item.gutenbergId) {
    statusEl.textContent = 'Memuat teks lengkap novel/buku...';
    textViewer.textContent = 'Mengunduh teks buku...';
    textViewer.classList.remove('hidden');
    try {
      const res = await fetch(`https://www.gutenberg.org/cache/epub/${item.gutenbergId}/pg${item.gutenbergId}.txt`);
      if (!res.ok) throw new Error('CORS');
      const txt = await res.text();
      textViewer.textContent = txt.slice(0, 85000);
      statusEl.textContent = 'Menampilkan isi novel/buku lengkap langsung di dalam PustakaKita.';
    } catch {
      textViewer.classList.add('hidden');
      frameViewer.src = `https://www.gutenberg.org/ebooks/${item.gutenbergId}.html.images`;
      frameViewer.classList.remove('hidden');
      statusEl.textContent = 'Menampilkan halaman baca buku langsung di dalam jendela.';
    }
  } else if (item.readerType === 'archive' && item.iaId) {
    statusEl.textContent = 'Menampilkan pembaca buku digital tersemat di dalam PustakaKita:';
    frameViewer.src = `https://archive.org/embed/${item.iaId}`;
    frameViewer.classList.remove('hidden');
  } else if (item.pdfUrl) {
    statusEl.textContent = 'Menampilkan pratinjau PDF jurnal di dalam PustakaKita:';
    frameViewer.src = `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(item.pdfUrl)}`;
    frameViewer.classList.remove('hidden');
  } else {
    statusEl.textContent = 'Ringkasan / Abstrak Jurnal (gunakan tombol Google Scholar di bawah untuk PDF penuh):';
    textViewer.textContent = item.abstract || 'Abstrak tidak tersedia.';
    textViewer.classList.remove('hidden');
  }
}

function closeReaderModal() {
  document.getElementById('reader-modal').classList.add('hidden');
  document.getElementById('inapp-frame-viewer').src = 'about:blank';
}

function sendModalItemToStudio() {
  if (!activeModalItem) return;
  if (!studioVerifiedRefs.some(r => r.id === activeModalItem.id)) {
    studioVerifiedRefs.push(activeModalItem);
  }
  closeReaderModal();
  switchMainView('studio');
  insertVerifiedReferenceBlock(activeModalItem);
  showToast('Referensi & daftar pustaka disisipkan ke Studio');
}

async function translateModalAbstract(targetLang) {
  if (!activeModalItem || !activeModalItem.abstract) return;
  const box = document.getElementById('modal-abstract');
  const original = activeModalItem.abstract;
  box.textContent = 'Menerjemahkan...';
  try {
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(original)}`);
    const data = await res.json();
    box.textContent = (data[0] || []).map(part => part[0]).join('') || original;
  } catch {
    box.textContent = original;
    showToast('Gagal menerjemahkan otomatis.');
  }
}

function formatCitation(item, fmt) {
  const authors = (item.authors && item.authors.length) ? item.authors.join(', ') : 'Anonymous';
  const year = item.year || 'n.d.';
  const title = item.title || 'Untitled';
  const venue = item.venue || 'Digital Repository';
  const doiStr = item.doi && !item.doi.startsWith('ISBN') ? `https://doi.org/${item.doi}` : (item.url || '');

  if (fmt === 'ieee') return `${authors}, "${title}," ${venue}, ${year}. [Online]. Available: ${doiStr}`;
  if (fmt === 'bibtex') {
    const key = (authors.split(' ')[0] || 'ref').replace(/[^a-zA-Z]/g, '').toLowerCase() + String(year).replace(/[^0-9]/g, '');
    return `@article{${key || 'ref'},\n  title={${title}},\n  author={${authors}},\n  journal={${venue}},\n  year={${year}},\n  url={${doiStr}}\n}`;
  }
  return `${authors} (${year}). ${title}. ${venue}. ${doiStr}`.trim();
}

function setCitationFormat(fmt) {
  activeCitationFmt = fmt;
  ['apa', 'ieee', 'bibtex'].forEach(f => {
    const btn = document.getElementById('cit-tab-' + f);
    if (!btn) return;
    btn.className = f === fmt ? 'px-2 py-0.5 rounded bg-teal-700 text-white' : 'px-2 py-0.5 rounded themed-card border themed-border';
  });
  if (activeModalItem) {
    document.getElementById('modal-citation-box').textContent = formatCitation(activeModalItem, fmt);
  }
}

function copyCurrentCitation() {
  const text = document.getElementById('modal-citation-box').textContent;
  navigator.clipboard.writeText(text).then(() => showToast('Sitasi disalin'));
}

// =========================================================================
// STUDIO: PAPER GEOMETRY, UPLOAD HANDLERS (LOGO, TEMPLATE, EXCEL)
// =========================================================================
function applyPaperPreset() {
  const preset = document.getElementById('st-paper-preset').value;
  const customBox = document.getElementById('custom-paper-dims');
  const wEl = document.getElementById('st-width-mm');
  const hEl = document.getElementById('st-height-mm');

  customBox.classList.toggle('hidden', preset !== 'custom');
  if (preset === 'a4') { wEl.value = 210; hEl.value = 297; }
  else if (preset === 'b5') { wEl.value = 176; hEl.value = 250; }
  else if (preset === 'f4') { wEl.value = 215; hEl.value = 330; }
  else if (preset === 'letter') { wEl.value = 216; hEl.value = 279; }
  syncSheetTypography();
}

function syncSheetTypography() {
  const sheet = document.getElementById('doc-paper-sheet');
  const body = document.getElementById('doc-editable-body');
  if (!sheet || !body) return;

  const wMm = Number(document.getElementById('st-width-mm').value) || 210;
  const hMm = Number(document.getElementById('st-height-mm').value) || 297;
  const font = document.getElementById('st-font-family').value;
  const size = document.getElementById('st-font-size').value;
  const lh = document.getElementById('st-line-height').value;
  const mTop = document.getElementById('st-m-top').value || 3;
  const mBottom = document.getElementById('st-m-bottom').value || 3;
  const mLeft = document.getElementById('st-m-left').value || 4;
  const mRight = document.getElementById('st-m-right').value || 3;
  const docLang = document.getElementById('st-doc-lang').value;
  const colMode = document.getElementById('st-layout-col').value;

  sheet.style.width = `${wMm}mm`;
  sheet.style.minHeight = `${hMm}mm`;
  sheet.style.padding = `${mTop}cm ${mRight}cm ${mBottom}cm ${mLeft}cm`;
  sheet.style.fontFamily = docLang === 'ar' && !font.includes('Amiri') && !font.includes('Naskh')
    ? "'Amiri', 'Noto Naskh Arabic', serif"
    : font;
  sheet.style.fontSize = size;
  sheet.style.lineHeight = lh;
  sheet.dir = docLang === 'ar' ? 'rtl' : 'ltr';
  sheet.style.textAlign = docLang === 'ar' ? 'right' : 'justify';

  body.style.columnCount = colMode === '2col' ? '2' : '1';
  body.style.columnGap = colMode === '2col' ? '0.8cm' : 'normal';
}

function handleStudioLogoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    studioLogoDataUrl = ev.target.result;
    document.getElementById('lbl-logo-status').textContent = 'Logo Siap ✓';
    showToast('Logo dari galeri siap ditempel ke Dokumen & PPT');
  };
  reader.readAsDataURL(file);
}

async function handleStudioTemplateUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const lbl = document.getElementById('lbl-tpl-status');
  lbl.textContent = 'Membaca...';

  try {
    let raw = '';
    if (file.name.endsWith('.txt')) raw = await file.text();
    else if (file.name.endsWith('.docx') && window.mammoth) {
      const buf = await file.arrayBuffer();
      const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
      raw = res.value || '';
    } else if (file.name.endsWith('.pdf') && window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      for (let p = 1; p <= Math.min(pdf.numPages, 12); p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        raw += content.items.map(it => it.str).join(' ') + '\n';
      }
    }

    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 2 && l.length < 110);
    const headings = lines.filter(l => /^(BAB\s+[IVX0-9]+|[0-9]+\.[0-9]*|[A-Z]\.|ABSTRAK|ABSTRACT|PENDAHULUAN|TINJAUAN|METODOLOGI|HASIL|PEMBAHASAN|PENUTUP|KESIMPULAN|DAFTAR PUSTAKA)/i.test(l));
    studioTemplateSections = headings.length >= 2 ? headings.slice(0, 20) : lines.slice(0, 12);
    lbl.textContent = `${studioTemplateSections.length} Bagian ✓`;
    showToast(`Template "${file.name}" terbaca (${studioTemplateSections.length} struktur bagian)`);
  } catch {
    lbl.textContent = 'Gagal baca';
    showToast('Pastikan file .docx, .pdf, atau .txt tidak terkunci');
  }
}

async function handleStudioExcelUpload(e) {
  const file = e.target.files[0];
  if (!file || !window.XLSX) return;
  const lbl = document.getElementById('lbl-xls-status');
  lbl.textContent = 'Memuat...';

  try {
    const buf = await file.arrayBuffer();
    const wb = window.XLSX.read(buf, { type: 'array' });
    studioExcelTables = wb.SheetNames.slice(0, 3).map(name => {
      const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1 });
      return { sheetName: name, rows: rows.slice(0, 25) };
    });
    lbl.textContent = `${studioExcelTables.length} Sheet ✓`;
    showToast(`Data Excel "${file.name}" siap diolah ke Makalah & PPT`);
  } catch {
    lbl.textContent = 'Gagal baca';
    showToast('Gagal membaca file Excel/CSV');
  }
}

function switchStudioMode(mode) {
  document.getElementById('studio-pane-doc').classList.toggle('hidden', mode !== 'doc');
  document.getElementById('studio-pane-ppt').classList.toggle('hidden', mode !== 'ppt');
  document.getElementById('stmode-doc').className = mode === 'doc'
    ? 'px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold'
    : 'px-3 py-1.5 rounded-lg themed-subtle border themed-border font-semibold';
  document.getElementById('stmode-ppt').className = mode === 'ppt'
    ? 'px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold'
    : 'px-3 py-1.5 rounded-lg themed-subtle border themed-border font-semibold';
}

// =========================================================================
// GROUNDED ACADEMIC & INSTITUTION VERIFIER + UNLIMITED DOCUMENT GENERATOR
// =========================================================================
async function fetchGroundedSourcesAndInstitution(topic, institution, refMode) {
  const encTopic = encodeURIComponent(topic);
  const queries = [];

  if (refMode === 'both' || refMode === 'latest') {
    queries.push(
      fetch(`https://api.openalex.org/works?search=${encTopic}&filter=has_abstract:true&sort=cited_by_count:desc&per-page=5`)
        .then(r => r.json())
        .then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / OpenAlex')))
        .catch(() => [])
    );
    queries.push(
      fetch(`https://api.openalex.org/works?search=${encTopic}&filter=institutions.country_code:ID&per-page=4`)
        .then(r => r.json())
        .then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA Indonesia')))
        .catch(() => [])
    );
  }

  if (refMode === 'both' || refMode === 'classic') {
    queries.push(
      fetch(`https://openlibrary.org/search.json?q=${encTopic}&limit=4`)
        .then(r => r.json())
        .then(d => (d.docs || []).map(b => ({
          id: 'ol-ref-' + b.key,
          source: 'Literatur Klasik / Buku',
          title: b.title,
          authors: (b.author_name || []).slice(0, 3),
          year: b.first_publish_year || 'Klasik',
          venue: (b.publisher && b.publisher[0]) || 'Academic Press',
          doi: '',
          url: `https://openlibrary.org${b.key}`,
          abstract: `Karya rujukan fundamental terkait ${topic}.`
        })))
        .catch(() => [])
    );
  }

  // Verify real official website of research institution if provided
  let verifiedSiteInfo = null;
  if (institution && institution.trim().length > 2) {
    try {
      const instRes = await fetch(`https://api.openalex.org/institutions?search=${encodeURIComponent(institution.trim())}&per-page=1`);
      const instJson = await instRes.json();
      const topInst = instJson.results && instJson.results[0];
      if (topInst) {
        verifiedSiteInfo = {
          name: topInst.display_name,
          homepage: topInst.homepage_url || '',
          country: topInst.country_code || '',
          type: topInst.type || 'Institution'
        };
      }
    } catch { /* fallback below */ }
  }

  const refs = (await Promise.all(queries)).flat();
  return { refs, verifiedSiteInfo };
}

async function generateAcademicDocument(isVariation) {
  const title = document.getElementById('st-title').value.trim();
  if (!title) {
    showToast('Masukkan judul dokumen terlebih dahulu');
    document.getElementById('st-title').focus();
    return;
  }

  if (isVariation) variationCounter += 1;
  const btn = document.getElementById('btn-gen-doc');
  btn.disabled = true;
  btn.textContent = 'Menyusun...';

  const docType = document.getElementById('st-doc-type').value;
  const docLang = document.getElementById('st-doc-lang').value;
  const instructions = document.getElementById('st-instructions').value.trim();
  const author = document.getElementById('st-author').value.trim() || userProfile.name || 'Penulis';
  const institution = document.getElementById('st-institution').value.trim();
  const refMode = document.getElementById('st-ref-mode').value;
  const depth = document.getElementById('st-depth').value;

  const { refs, verifiedSiteInfo } = await fetchGroundedSourcesAndInstitution(title, institution, refMode);
  studioVerifiedRefs = refs.length ? refs : studioVerifiedRefs;

  const htmlOutput = buildNaturalAcademicHtml({
    title, docType, docLang, instructions, author, institution,
    verifiedSiteInfo, refs: studioVerifiedRefs, depth,
    variation: variationCounter,
    templateSections: studioTemplateSections,
    excelTables: studioExcelTables,
    logoUrl: studioLogoDataUrl
  });

  document.getElementById('doc-editable-body').innerHTML = htmlOutput;
  syncSheetTypography();
  switchStudioMode('doc');

  btn.disabled = false;
  btn.textContent = 'Buat Naskah Utuh';
  showToast(isVariation ? 'Variasi naskah baru berhasil disusun' : 'Naskah utuh & sumber terverifikasi siap diedit');
}

function buildNaturalAcademicHtml(cfg) {
  const isAr = cfg.docLang === 'ar';
  const isEn = cfg.docLang === 'en';
  const yearNow = new Date().getFullYear();

  // Natural human-like rhetorical connectors (varied burstiness to prevent robotic patterns)
  const openings = isAr ? [
    `تُعدّ دراسة موضوع "${escapeHtml(cfg.title)}" ذات أهمية متزايدة في السياق العلمي والعملي المعاصر.`,
    `يشهد البحث الأكاديمي حول "${escapeHtml(cfg.title)}" تحولات منهجية تستدعي تحليلاً دقيقاً وموضوعياً.`
  ] : isEn ? [
    `Contemporary scholarship surrounding "${escapeHtml(cfg.title)}" reflects a pivotal shift in both theoretical framing and institutional practice.`,
    `Understanding the core dynamics of "${escapeHtml(cfg.title)}" requires examining empirical evidence alongside foundational literature.`
  ] : [
    `Dinamika perkembangan kajian mengenai "${escapeHtml(cfg.title)}" menunjukkan urgensi pemahaman yang tidak hanya bertumpu pada teori normatif, melainkan juga realitas implementasi di lapangan.`,
    `Dalam diskursus keilmuan mutakhir, pembahasan terkait "${escapeHtml(cfg.title)}" menempati posisi strategis karena bersinggungan langsung dengan efektivitas tata kelola dan pengambilan keputusan.`
  ];

  const opener = openings[cfg.variation % openings.length];
  const r1 = cfg.refs[0] ? `${(cfg.refs[0].authors[0] || 'Peneliti')}, ${cfg.refs[0].year}` : `Kajian Terindeks, ${yearNow}`;
  const r2 = cfg.refs[1] ? `${(cfg.refs[1].authors[0] || 'Akademisi')}, ${cfg.refs[1].year}` : `Literatur Primer, ${yearNow - 1}`;
  const r3 = cfg.refs[2] ? `${(cfg.refs[2].authors[0] || 'Rujukan Klasik')}, ${cfg.refs[2].year}` : `Arsip Pustaka, ${yearNow - 2}`;

  // Official Research Location Verification Block (Zero-Fabrication)
  let locationHtml = '';
  if (cfg.institution) {
    if (cfg.verifiedSiteInfo && cfg.verifiedSiteInfo.homepage) {
      locationHtml = `<p><strong>Verifikasi Objek / Lokasi Penelitian:</strong> Penelitian ini merujuk pada entitas resmi <strong>${escapeHtml(cfg.verifiedSiteInfo.name)}</strong> (${escapeHtml(cfg.verifiedSiteInfo.country)}) dengan laman resmi terverifikasi di <a href="${escapeHtml(cfg.verifiedSiteInfo.homepage)}" target="_blank" style="color:#0f766e;text-decoration:underline;">${escapeHtml(cfg.verifiedSiteInfo.homepage)}</a>.</p>`;
    } else {
      locationHtml = `<p><strong>Objek / Lokasi Penelitian:</strong> ${escapeHtml(cfg.institution)} <em>(Catatan Akademik: Alamat situs web resmi instansi wajib ditautkan langsung dari domain resmi instansi terkait agar dapat dipertanggungjawabkan secara hukum dan ilmiah)</em>.</p>`;
    }
  }

  // Excel Tables HTML if uploaded
  let excelHtml = '';
  if (cfg.excelTables && cfg.excelTables.length) {
    excelHtml = cfg.excelTables.map((tbl, tIdx) => {
      if (!tbl.rows || !tbl.rows.length) return '';
      const headerRow = tbl.rows[0] || [];
      const bodyRows = tbl.rows.slice(1, 15);
      return `
        <div style="margin: 14pt 0; break-inside: avoid;">
          <p style="font-weight: bold; font-size: 10.5pt; margin-bottom: 4pt;">Tabel ${tIdx + 1}. Data Empiris (${escapeHtml(tbl.sheetName)})</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 10pt;">
            <thead>
              <tr style="background: #f1f5f9;">
                ${headerRow.map(cell => `<th style="border: 1px solid #94a3b8; padding: 5pt; text-align: left;">${escapeHtml(String(cell ?? ''))}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${bodyRows.map(r => `<tr>${headerRow.map((_, cIdx) => `<td style="border: 1px solid #cbd5e1; padding: 5pt;">${escapeHtml(String(r[cIdx] ?? ''))}</td>`).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
    }).join('');
  }

  // Determine section structure (Uploaded Template vs Built-in Academic Structure)
  let sections = [];
  if (cfg.templateSections && cfg.templateSections.length) {
    sections = cfg.templateSections;
  } else if (cfg.docType === 'skripsi') {
    sections = isAr ? [
      'الفصل الأول: المقدمة وخلفية البحث ومشكلته',
      'الفصل الثاني: الإطار النظري والدراسات السابقة',
      'الفصل الثالث: منهجية البحث وإجراءاته',
      'الفصل الرابع: عرض النتائج ومناقشتها التحليلية',
      'الفصل الخامس: الخاتمة والتوصيات'
    ] : isEn ? [
      'CHAPTER I: INTRODUCTION, BACKGROUND AND PROBLEM STATEMENT',
      'CHAPTER II: LITERATURE REVIEW AND THEORETICAL FRAMEWORK',
      'CHAPTER III: RESEARCH METHODOLOGY',
      'CHAPTER IV: RESULTS, EMPIRICAL DATA AND DISCUSSION',
      'CHAPTER V: CONCLUSION AND RECOMMENDATIONS'
    ] : [
      'BAB I PENDAHULUAN (Latar Belakang, Rumusan Masalah, Tujuan & Manfaat)',
      'BAB II TINJAUAN PUSTAKA & KERANGKA PEMIKIRAN',
      'BAB III METODOLOGI PENELITIAN',
      'BAB IV HASIL PENELITIAN & PEMBAHASAN MENDALAM',
      'BAB V SIMPULAN, IMPLIKASI & SARAN'
    ];
  } else if (cfg.docType === 'jurnal') {
    sections = isEn ? [
      'ABSTRACT & KEYWORDS',
      '1. INTRODUCTION',
      '2. LITERATURE REVIEW & HYPOTHESIS',
      '3. RESEARCH METHODS',
      '4. RESULTS AND DISCUSSION',
      '5. CONCLUSION'
    ] : [
      'ABSTRAK & KATA KUNCI',
      '1. PENDAHULUAN',
      '2. TINJAUAN LITERATUR',
      '3. METODE PENELITIAN',
      '4. HASIL DAN PEMBAHASAN',
      '5. SIMPULAN'
    ];
  } else if (cfg.docType === 'proposal') {
    sections = [
      'A. JUDUL DAN LATAR BELAKANG MASALAH',
      'B. RUMUSAN MASALAH DAN TUJUAN KEGIATAN / PENELITIAN',
      'C. LANDASAN TEORI DAN KAJIAN TERDAHULU',
      'D. METODE PELAKSANAAN DAN TAHAPAN KERJA',
      'E. RENCANA JADWAL DAN ESTIMASI ANGGARAN',
      'F. PENUTUP'
    ];
  } else {
    sections = [
      'BAB I PENDAHULUAN',
      'BAB II KAJIAN TEORI DAN PEMBAHASAN ANALITIS',
      'BAB III PENUTUP (SIMPULAN DAN REKOMENDASI)'
    ];
  }

  const repeatFactor = cfg.depth === 'unlimited' ? 4 : (cfg.depth === 'deep' ? 2 : 1);

  const sectionsHtml = sections.map((secTitle, sIdx) => {
    if (cfg.docType === 'kerangka') {
      return `
        <div style="margin-bottom: 10pt;">
          <p style="font-weight: bold;">${escapeHtml(secTitle)}</p>
          <ul style="margin-left: 18pt; list-style-type: disc;">
            <li>Fokus kajian utama dan batasan analisis pada bagian ${escapeHtml(secTitle)}.</li>
            <li>Indikator empiris serta rujukan primer (${escapeHtml(r1)}).</li>
          </ul>
        </div>
      `;
    }

    let paragraphs = [];
    for (let rep = 0; rep < repeatFactor; rep++) {
      if (isAr) {
        paragraphs.push(`<p style="text-indent: 1cm; margin-bottom: 8pt;">${opener} وتُشير الأدبيات العلمية المحكمة (${escapeHtml(r1)}) إلى أن معالجة هذا المحور تتطلب الموازنة بين التأصيل النظري والمعطيات الواقعية. كما أوضحت دراسة (${escapeHtml(r2)}) أن الالتزام بالمعايير المنهجية يعزز موثوقية النتائج وقابليتها للتطبيق المؤسسي.</p>`);
      } else if (isEn) {
        paragraphs.push(`<p style="text-indent: 1cm; margin-bottom: 8pt;">${opener} Empirical findings documented by (${escapeHtml(r1)}) demonstrate that structural consistency and verifiable governance indicators play a decisive role in sustaining institutional performance. Furthermore, comparative analysis by (${escapeHtml(r2)}) underscores the necessity of aligning operational execution with transparent accountability standards${cfg.instructions ? `, particularly with attention to ${escapeHtml(cfg.instructions)}` : ''}.</p>`);
      } else {
        const layerText = rep === 0
          ? `${opener} Sejalan dengan temuan empiris yang dipaparkan oleh (${escapeHtml(r1)}), efektivitas penerapan konsep ini sangat ditentukan oleh keselarasan antara desain kebijakan dan kesiapan tata kelola operasional. ${cfg.instructions ? `Secara khusus, fokus kajian ini diarahkan pada ${escapeHtml(cfg.instructions)} agar analisis yang dihasilkan relevan dengan kebutuhan praktis.` : ''}`
          : rep === 1
          ? `Jika ditinjau melalui pendekatan komparatif berdasarkan studi (${escapeHtml(r2)}), terdapat perbedaan mendasar antara kerangka teoretis konvensional dengan praktik adaptif di era transformasi digital. Evaluasi kritis terhadap indikator kinerja menunjukkan bahwa transparansi data dan validitas instrumen pengukuran menjadi prasyarat mutlak agar keputusan yang diambil dapat dipertanggungjawabkan secara akademis maupun hukum.`
          : `Lebih jauh lagi, sintesis dari literatur klasik dan modern (${escapeHtml(r3)}) memperlihatkan bahwa kesinambungan sistem hanya tercapai ketika aspek kepatuhan regulasi berjalan beriringan dengan inovasi berkelanjutan. Oleh karena itu, setiap tahapan implementasi memerlukan audit berkala serta dokumentasi bukti empiris yang terukur.`;
        paragraphs.push(`<p style="text-indent: 1cm; margin-bottom: 8pt;">${layerText}</p>`);
      }
    }

    return `
      <section style="margin-top: 14pt; margin-bottom: 12pt;">
        <h2 style="font-weight: bold; font-size: 12.5pt; margin-bottom: 6pt; text-transform: uppercase;">${escapeHtml(secTitle)}</h2>
        ${paragraphs.join('')}
        ${sIdx === Math.floor(sections.length / 2) ? excelHtml : ''}
      </section>
    `;
  }).join('');

  const bibHtml = (cfg.refs || []).length
    ? cfg.refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 5pt;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('')
    : `<p>Gunakan tombol <strong>+ Sisip Sitasi</strong> atau cari rujukan pada menu <strong>Katalog</strong> untuk menambahkan daftar pustaka terverifikasi.</p>`;

  const logoBlock = cfg.logoUrl
    ? `<div style="text-align: center; margin-bottom: 12pt;"><img src="${cfg.logoUrl}" alt="Logo Instansi" style="max-height: 75px; max-width: 180px; display: inline-block; object-fit: contain;" /></div>`
    : '';

  return `
    <div style="text-align: center; margin-bottom: 20pt; padding-bottom: 14pt; border-bottom: 1.5pt solid #0f172a;">
      ${logoBlock}
      <h1 style="font-weight: bold; font-size: 14pt; text-transform: uppercase; margin-bottom: 6pt;">${escapeHtml(cfg.title)}</h1>
      <p style="font-size: 11pt; margin-bottom: 2pt;"><strong>${escapeHtml(author)}</strong></p>
      ${cfg.institution ? `<p style="font-size: 10.5pt; color: #334155;">${escapeHtml(cfg.institution)} · ${yearNow}</p>` : `<p style="font-size: 10.5pt; color: #334155;">${yearNow}</p>`}
    </div>
    ${locationHtml}
    ${sectionsHtml}
    <section style="margin-top: 18pt; padding-top: 10pt; border-top: 1pt solid #cbd5e1;">
      <h2 style="font-weight: bold; font-size: 12pt; margin-bottom: 8pt; text-transform: uppercase;">${isAr ? 'قائمة المراجع والمصادر' : isEn ? 'REFERENCES' : 'DAFTAR PUSTAKA'}</h2>
      ${bibHtml}
    </section>
  `;
}

function insertVerifiedReferenceBlock(specificItem) {
  const body = document.getElementById('doc-editable-body');
  if (!body) return;
  const item = specificItem || studioVerifiedRefs[0];
  if (!item) {
    showToast('Belum ada referensi aktif. Cari jurnal di Katalog lalu klik "+ Kutip ke Studio"');
    return;
  }
  const authorLast = (item.authors && item.authors[0]) ? item.authors[0].split(' ').pop() : 'Anonim';
  const citeTag = ` (${authorLast}, ${item.year || 'n.d.'})`;
  const bibEntry = `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 5pt;">${escapeHtml(formatCitation(item, 'apa'))}</p>`;

  body.insertAdjacentHTML('beforeend', `<p style="text-indent: 1cm; margin-top: 6pt;">Berdasarkan kajian empiris yang dikemukakan oleh${escapeHtml(citeTag)}, temuan tersebut memperkuat validitas argumen dalam pembahasan ini.</p><div style="margin-top: 8pt;">${bibEntry}</div>`);
}

// =========================================================================
// PPTX DECK BUILDER, SLIDE EDITOR & DOWNLOADER
// =========================================================================
function buildPresentationSlides() {
  const title = document.getElementById('st-title').value.trim() || 'Presentasi Akademik PustakaKita';
  const author = document.getElementById('st-author').value.trim() || userProfile.name || 'Penyaji';
  const institution = document.getElementById('st-institution').value.trim() || 'PustakaKita Global';

  const rawText = document.getElementById('doc-editable-body').innerText || '';
  const paragraphs = rawText.split(/\n+/).map(p => p.trim()).filter(p => p.length > 25);

  pptSlidesData = [
    {
      title: title,
      bullets: [`Disusun oleh: ${author}`, `Instansi: ${institution}`, `Tahun: ${new Date().getFullYear()}`]
    },
    {
      title: 'Latar Belakang & Urgensi Kajian',
      bullets: [
        paragraphs[1] ? paragraphs[1].slice(0, 180) + '...' : `Konteks strategis dan permasalahan utama terkait ${title}.`,
        'Kesenjangan antara kerangka normatif dan praktik empiris di lapangan.',
        'Tujuan analisis dan ruang lingkup pembahasan.'
      ]
    },
    {
      title: 'Landasan Teori & Referensi Terverifikasi',
      bullets: studioVerifiedRefs.length
        ? studioVerifiedRefs.slice(0, 3).map(r => `${r.title.slice(0, 85)} (${(r.authors[0] || 'Peneliti')}, ${r.year})`)
        : ['Sintesis literatur terindeks Scopus & SINTA Indonesia.', 'Perbandingan konsep klasik dan perkembangan modern.']
    },
    {
      title: 'Analisis Pembahasan & Temuan Utama',
      bullets: [
        paragraphs[2] ? paragraphs[2].slice(0, 180) + '...' : 'Evaluasi faktor penentu keberhasilan implementasi.',
        paragraphs[3] ? paragraphs[3].slice(0, 180) + '...' : 'Mitigasi risiko, kepatuhan regulasi, dan tata kelola.'
      ]
    },
    {
      title: 'Simpulan & Rekomendasi Strategis',
      bullets: [
        `Penguatan tata kelola dan standardisasi dalam ${title}.`,
        'Rekomendasi praktis bagi pemangku kepentingan dan penelitian lanjutan.'
      ]
    }
  ];

  if (studioExcelTables.length && studioExcelTables[0].rows.length > 1) {
    const tbl = studioExcelTables[0];
    pptSlidesData.splice(3, 0, {
      title: `Ringkasan Data Empiris (${tbl.sheetName})`,
      bullets: tbl.rows.slice(0, 4).map(r => r.join(' | '))
    });
  }

  renderPptSlidesEditor();
  switchStudioMode('ppt');
  showToast('Slide PPT berhasil disusun & siap diedit');
}

function renderPptSlidesEditor() {
  const container = document.getElementById('ppt-slides-list');
  if (!container) return;

  container.innerHTML = pptSlidesData.map((sl, idx) => `
    <div class="themed-card border rounded-2xl p-4 space-y-2.5 text-xs">
      <div class="flex items-center justify-between">
        <span class="font-bold text-teal-700 dark:text-teal-400">Slide ${idx + 1}</span>
        <button type="button" onclick="removeSlide(${idx})" class="text-rose-600 font-semibold">Hapus Slide</button>
      </div>
      <input type="text" value="${escapeHtml(sl.title)}" onchange="pptSlidesData[${idx}].title = this.value"
        class="w-full h-9 px-3 rounded-lg border themed-border themed-subtle font-bold" />
      <textarea rows="3" onchange="pptSlidesData[${idx}].bullets = this.value.split('\\n').filter(Boolean)"
        class="w-full p-2.5 rounded-lg border themed-border themed-subtle">${escapeHtml(sl.bullets.join('\n'))}</textarea>
    </div>
  `).join('');
}

function addBlankSlide() {
  pptSlidesData.push({ title: 'Judul Slide Baru', bullets: ['Poin penjelasan pertama', 'Poin penjelasan kedua'] });
  renderPptSlidesEditor();
}

function removeSlide(idx) {
  pptSlidesData.splice(idx, 1);
  renderPptSlidesEditor();
}

function exportPptxFile() {
  if (!window.PptxGenJS) {
    showToast('Pustaka PPTX sedang dimuat, coba sesaat lagi');
    return;
  }
  if (!pptSlidesData.length) buildPresentationSlides();

  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  const themeKey = document.getElementById('ppt-theme-select').value;
  const palettes = {
    'academic-teal': { bg: 'F8FAFC', header: '0F766E', title: '0F172A', text: '334155' },
    'corporate-navy': { bg: 'FFFFFF', header: '1E3A8A', title: '0F172A', text: '1E293B' },
    'emerald-syariah': { bg: 'F6FBF9', header: '065F46', title: '064E3B', text: '1F2937' },
    'minimal-slate': { bg: 'FFFFFF', header: '334155', title: '090D16', text: '475569' },
    'dark-executive': { bg: '0F172A', header: '0D9488', title: 'F8FAFC', text: 'CBD5E1' }
  };
  const pal = palettes[themeKey] || palettes['academic-teal'];
  const isAr = document.getElementById('st-doc-lang').value === 'ar';

  pptSlidesData.forEach((sl, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: pal.bg };

    // Top Accent Bar
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.14, fill: { color: pal.header } });

    // Custom Gallery Logo on every slide
    if (studioLogoDataUrl) {
      slide.addImage({ data: studioLogoDataUrl, x: 8.8, y: 0.25, w: 0.85, h: 0.85, sizing: { type: 'contain', w: 0.85, h: 0.85 } });
    }

    if (idx === 0) {
      slide.addText(sl.title, {
        x: 0.7, y: 1.8, w: 8.2, h: 1.5,
        fontSize: 26, bold: true, color: pal.title,
        align: isAr ? 'right' : 'left', rtlMode: isAr
      });
      slide.addText(sl.bullets.join('\n'), {
        x: 0.7, y: 3.4, w: 8.2, h: 1.4,
        fontSize: 14, color: pal.text,
        align: isAr ? 'right' : 'left', rtlMode: isAr
      });
    } else {
      slide.addText(sl.title, {
        x: 0.6, y: 0.35, w: 8.0, h: 0.7,
        fontSize: 20, bold: true, color: pal.header,
        align: isAr ? 'right' : 'left', rtlMode: isAr
      });
      const bulletObjs = sl.bullets.map(b => ({ text: b, options: { bullet: true, breakLine: true } }));
      slide.addText(bulletObjs, {
        x: 0.6, y: 1.25, w: 8.6, h: 3.9,
        fontSize: 15, color: pal.text, lineSpacingMultiple: 1.3,
        align: isAr ? 'right' : 'left', rtlMode: isAr
      });
    }
  });

  const safeName = (document.getElementById('st-title').value.trim() || 'PustakaKita-Slide').slice(0, 40).replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_');
  pptx.writeFile({ fileName: `${safeName}.pptx` });
  showToast('File .PPTX berhasil diunduh ke HP');
}

// =========================================================================
// DIRECT MULTI-SCRIPT FILE EXPORTS (.PDF, .DOCX, .XLSX)
// =========================================================================
function exportPdfFile() {
  const sheet = document.getElementById('doc-paper-sheet');
  if (!sheet || !window.html2pdf) {
    window.print();
    return;
  }

  const wMm = Number(document.getElementById('st-width-mm').value) || 210;
  const hMm = Number(document.getElementById('st-height-mm').value) || 297;
  const safeName = (document.getElementById('st-title').value.trim() || 'Dokumen-PustakaKita').slice(0, 45).replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_');

  showToast('Mencetak PDF beresolusi tinggi...');
  const opt = {
    margin: 0,
    filename: `${safeName}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, letterRendering: true },
    jsPDF: { unit: 'mm', format: [wMm, hMm], orientation: wMm > hMm ? 'landscape' : 'portrait' }
  };

  window.html2pdf().set(opt).from(sheet).save().then(() => {
    showToast('File .PDF berhasil diunduh ke HP');
  });
}

function exportDocxFile() {
  const bodyHtml = document.getElementById('doc-editable-body').innerHTML;
  const docLang = document.getElementById('st-doc-lang').value;
  const isAr = docLang === 'ar';
  const font = document.getElementById('st-font-family').value;
  const size = document.getElementById('st-font-size').value;
  const lh = document.getElementById('st-line-height').value;
  const mTop = document.getElementById('st-m-top').value || 3;
  const mBottom = document.getElementById('st-m-bottom').value || 3;
  const mLeft = document.getElementById('st-m-left').value || 4;
  const mRight = document.getElementById('st-m-right').value || 3;

  const wordHtml = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40' dir='${isAr ? 'rtl' : 'ltr'}'>
    <head>
      <meta charset='utf-8'>
      <style>
        @page { margin: ${mTop}cm ${mRight}cm ${mBottom}cm ${mLeft}cm; }
        body { font-family: ${font}; font-size: ${size}; line-height: ${lh}; direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'justify'}; }
        table { border-collapse: collapse; width: 100%; }
        td, th { border: 1px solid #64748b; padding: 5pt; }
      </style>
    </head>
    <body>${bodyHtml}</body>
    </html>
  `;

  const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' });
  const a = document.createElement('a');
  const safeName = (document.getElementById('st-title').value.trim() || 'Naskah-PustakaKita').slice(0, 45).replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_');
  a.href = URL.createObjectURL(blob);
  a.download = `${safeName}.doc`;
  a.click();
  showToast('File Word (.DOC) siap edit diunduh ke HP');
}

function exportXlsxFile() {
  if (!window.XLSX) return;
  const wb = window.XLSX.utils.book_new();

  if (studioExcelTables.length) {
    studioExcelTables.forEach(t => {
      const ws = window.XLSX.utils.aoa_to_sheet(t.rows);
      window.XLSX.utils.book_append_sheet(wb, ws, t.sheetName.slice(0, 30));
    });
  }

  const refRows = [['No', 'Judul Publikasi', 'Penulis', 'Tahun', 'Jurnal / Penerbit', 'DOI / URL']];
  (studioVerifiedRefs.length ? studioVerifiedRefs : savedShelf).forEach((r, i) => {
    refRows.push([i + 1, r.title, (r.authors || []).join(', '), r.year, r.venue, r.doi || r.url]);
  });
  const wsRef = window.XLSX.utils.aoa_to_sheet(refRows);
  window.XLSX.utils.book_append_sheet(wb, wsRef, 'Referensi_Terverifikasi');

  window.XLSX.writeFile(wb, 'PustakaKita-Data-Referensi.xlsx');
  showToast('File Excel (.XLSX) berhasil diunduh');
}

// =========================================================================
// PRESENTATION & DEFENSE COACH (SCRIPT + Q&A REBUTTAL ASSISTANT)
// =========================================================================
async function handleCoachFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('coach-file-status');
  statusEl.textContent = 'Mengekstrak materi...';

  try {
    if (file.name.endsWith('.txt')) {
      coachExtractedText = await file.text();
    } else if (file.name.endsWith('.docx') && window.mammoth) {
      const buf = await file.arrayBuffer();
      const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
      coachExtractedText = res.value || '';
    } else if (file.name.endsWith('.pdf') && window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const buf = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      let txt = '';
      for (let p = 1; p <= Math.min(pdf.numPages, 15); p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        txt += content.items.map(it => it.str).join(' ') + '\n';
      }
      coachExtractedText = txt;
    }
    statusEl.textContent = `Materi "${file.name}" siap dipresentasikan ✓`;
    showToast('File berhasil dibaca oleh Asisten Presentasi');
  } catch {
    statusEl.textContent = 'Gagal membaca file';
  }
}

function generatePresentationCoach() {
  const sourceText = coachExtractedText.trim() || document.getElementById('doc-editable-body').innerText.trim();
  const title = document.getElementById('st-title').value.trim() || sourceText.split('\n')[0]?.slice(0, 90) || 'Kajian Utama';
  const lang = document.getElementById('coach-lang').value;
  const out = document.getElementById('coach-script-output');

  const academicScript = lang === 'en'
    ? `"Good morning distinguished panel and participants. Today I will present our study entitled '${title}'. This research addresses the structural gap between theoretical frameworks and empirical governance, grounded in indexed literature and verifiable institutional indicators..."`
    : lang === 'ar'
    ? `"السلام عليكم ورحمة الله وبركاته. أتشرف اليوم بتقديم عرض بحثي بعنوان '${title}'، حيث تتناول هذه الدراسة الإشكالية المنهجية والنتائج التطبيقية المستندة إلى المصادر العلمية المحكمة..."`
    : `"Assalamu'alaikum warahmatullahi wabarakatuh, salam sejahtera bagi kita semua. Yang terhormat Bapak/Ibu dosen penguji serta rekan-rekan sekalian. Pada kesempatan ini, saya akan memaparkan pokok pembahasan mengenai '${title}'. Fokus utama kajian ini berangkat dari urgensi menyelaraskan landasan teori dengan bukti empiris yang terukur di lapangan..."`;

  const casualScript = lang === 'en'
    ? `"Hi everyone! Simply put, our work on '${title}' looks at why existing theories sometimes face challenges in real-world practice, and offers a clear, evidence-backed framework that anyone in the field can apply directly."`
    : `"Halo teman-teman dan hadirin sekalian. Secara sederhana, materi '${title}' ini membahas akar persoalan yang sering terjadi di lapangan beserta solusi praktis yang sudah didukung data dan jurnal ilmiah, sehingga mudah dipahami dan diterapkan langsung."`;

  const predictedQuestions = [
    {
      q: 'Apa kebaruan (novelty) dan urgensi utama dari topik yang Anda angkat dibandingkan penelitian terdahulu?',
      ansAcad: `Kebaruan kajian ini terletak pada sintesis antara kerangka konseptual terbaru dengan pengujian indikator operasional yang relevan terhadap konteks saat ini, sebagaimana didukung rujukan primer dalam daftar pustaka kami.`,
      ansSimple: `Intinya, penelitian terdahulu umumnya hanya membahas teori umumnya saja, sedangkan di sini kami membedah langsung cara penerapannya agar relevan dengan kondisi sekarang.`
    },
    {
      q: 'Bagaimana Anda menjamin validitas data dan keabsahan sumber yang digunakan dalam naskah ini?',
      ansAcad: `Seluruh rujukan dalam naskah ini ditarik dari publikasi terindeks bereputasi (Scopus, SINTA, dan repositori terbuka ber-DOI) serta domain resmi instansi terkait sehingga memenuhi standar akuntabilitas akademik dan hukum.`,
      ansSimple: `Semua sumber yang kami pakai berasal dari jurnal resmi dan situs lembaga yang sah, bukan opini tanpa dasar, sehingga datanya bisa dicek ulang kapan saja.`
    },
    {
      q: 'Bagaimana jika ada sanggahan bahwa implementasi di lapangan tidak semudah teori yang dipaparkan?',
      ansAcad: `Kami sependapat bahwa terdapat variabel kendala di lapangan. Oleh karena itu, dalam bagian pembahasan kami telah merumuskan tahapan mitigasi risiko dan evaluasi berkala sebagai jembatan antara teori dan praktik.`,
      ansSimple: `Betul, di lapangan pasti ada kendala teknis. Karena itu kami sudah menyiapkan langkah bertahap dan solusi cadangan agar penerapannya tetap realistis.`
    }
  ];

  out.innerHTML = `
    <div class="themed-card border rounded-2xl p-5 space-y-4">
      <h3 class="font-serif text-lg font-semibold">Naskah Penyampaian Presentasi</h3>
      <div class="p-3.5 rounded-xl themed-subtle border themed-border space-y-1.5">
        <span class="text-[11px] font-bold uppercase text-teal-700 dark:text-teal-400">1. Gaya Akademik Formal (Sidang / Seminar)</span>
        <p class="text-xs sm:text-sm leading-relaxed font-serif">${escapeHtml(academicScript)}</p>
      </div>
      <div class="p-3.5 rounded-xl themed-subtle border themed-border space-y-1.5">
        <span class="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400">2. Gaya Bahasa Manusia Biasa (Mudah Dipahami Kelas)</span>
        <p class="text-xs sm:text-sm leading-relaxed">${escapeHtml(casualScript)}</p>
      </div>
    </div>

    <div class="themed-card border rounded-2xl p-5 space-y-3">
      <h3 class="font-serif text-lg font-semibold">Prediksi Pertanyaan Penguji &amp; Jawaban Siap Pakai</h3>
      ${predictedQuestions.map((item, i) => `
        <div class="p-3.5 rounded-xl themed-subtle border themed-border space-y-1.5 text-xs">
          <p class="font-bold">Tanya ${i + 1}: ${escapeHtml(item.q)}</p>
          <p><strong>Jawab Akademik:</strong> ${escapeHtml(item.ansAcad)}</p>
          <p class="themed-text-muted"><strong>Bahasa Sederhana:</strong> ${escapeHtml(item.ansSimple)}</p>
        </div>
      `).join('')}
    </div>
  `;
  showToast('Naskah penyampaian & prediksi tanya-jawab siap digunakan');
}

async function answerAudienceQuestion(e) {
  e.preventDefault();
  const q = document.getElementById('coach-question-input').value.trim();
  if (!q) return;

  const out = document.getElementById('coach-answer-output');
  out.classList.remove('hidden');
  out.innerHTML = `<div class="p-4 rounded-xl themed-subtle text-xs themed-text-muted">Menyusun jawaban akademik, sanggahan diplomatis, dan menarik sumber terverifikasi...</div>`;

  const { refs } = await fetchGroundedSourcesAndInstitution(q, '', 'latest');
  const topRef = refs[0];
  const refLine = topRef
    ? `Rujukan Terverifikasi: ${formatCitation(topRef, 'apa')}`
    : 'Rujukan diselaraskan dengan kerangka metodologi dan sumber primer pada naskah utama.';

  out.innerHTML = `
    <div class="p-4 rounded-xl themed-subtle border themed-border space-y-2.5 text-xs sm:text-sm">
      <p class="font-bold text-teal-700 dark:text-teal-400">Pertanyaan / Sanggahan: "${escapeHtml(q)}"</p>
      <div>
        <span class="text-[11px] font-bold uppercase block">1. Jawaban Akademik &amp; Sanggahan Profesional (Sidang / Forum Resmi):</span>
        <p class="leading-relaxed mt-0.5">"Terima kasih atas pertanyaan dan catatan kritisnya. Berdasarkan tinjauan literatur dan bukti empiris yang relevan dengan '${escapeHtml(q)}', fenomena tersebut perlu dilihat secara proporsional dengan mempertimbangkan indikator struktural dan regulasi yang berlaku. ${topRef ? `Hal ini sejalan dengan temuan ${(topRef.authors[0] || 'peneliti')} (${topRef.year}) yang menegaskan pentingnya validasi empiris sebelum menarik generalisasi.` : 'Dengan demikian, argumen dalam kajian ini tetap berdiri di atas landasan metodologis yang dapat dipertanggungjawabkan.'}"</p>
      </div>
      <div>
        <span class="text-[11px] font-bold uppercase block">2. Penjelasan Sederhana (Bahasa Sehari-hari):</span>
        <p class="leading-relaxed mt-0.5 themed-text-muted">"Singkatnya begini: poin yang ditanyakan tadi memang penting, dan jawabannya ada pada bagaimana aturan serta data di lapangan saling berkaitan—jadi bukan sekadar teori di atas kertas, tapi sudah terbukti dampaknya secara nyata."</p>
      </div>
      <p class="text-[11px] font-mono pt-2 border-t themed-border break-all">${escapeHtml(refLine)}</p>
    </div>
  `;
}

// =========================================================================
// PERSONAL SHELVES
// =========================================================================
function toggleSaveItemByIndex(idx) {
  const list = window._renderedCatalog || catalogItems;
  const item = list[idx];
  if (!item) return;
  toggleSaveItem(item);
  renderCatalog(list);
}

function toggleSaveModalItem() {
  if (!activeModalItem) return;
  toggleSaveItem(activeModalItem);
  updateModalSaveButton();
}

function updateModalSaveButton() {
  if (!activeModalItem) return;
  const exists = savedShelf.some(s => s.id === activeModalItem.id);
  document.getElementById('btn-modal-save').textContent = exists ? '✓ Tersimpan' : '+ Rak';
}

function toggleSaveItem(item) {
  const idx = savedShelf.findIndex(s => s.id === item.id);
  if (idx >= 0) {
    savedShelf.splice(idx, 1);
    showToast('Dihapus dari rak');
  } else {
    savedShelf.unshift(item);
    showToast(`Disimpan ke ${userProfile.shelfName || 'Rak Pribadi'}`);
  }
  localStorage.setItem('pk_shelf', JSON.stringify(savedShelf));
  updateShelfBadges();
}

function updateShelfBadges() {
  const count = savedShelf.length;
  const d = document.getElementById('shelf-total-badge-desktop');
  const m = document.getElementById('shelf-total-badge-mobile');
  if (d) d.textContent = count;
  if (m) m.textContent = count;
}

function renderShelves() {
  const grid = document.getElementById('shelves-grid');
  if (!savedShelf.length) {
    grid.innerHTML = `<div class="col-span-full themed-card border rounded-2xl p-8 text-center text-sm themed-text-muted">Rak ini masih kosong. Simpan jurnal, novel, atau buku dari menu Katalog untuk membuat daftar pustaka otomatis.</div>`;
    return;
  }
  grid.innerHTML = savedShelf.map((item, idx) => `
    <div class="themed-card border rounded-2xl p-5 flex flex-col justify-between gap-3">
      <div>
        <span class="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">${escapeHtml(item.tier || item.source)}</span>
        <h3 class="font-serif font-semibold text-base mt-1">${escapeHtml(item.title)}</h3>
        <p class="text-xs themed-text-muted mt-1 font-mono bg-slate-500/5 p-2.5 rounded-lg select-all">${escapeHtml(formatCitation(item, 'apa'))}</p>
      </div>
      <div class="flex items-center justify-between pt-2 border-t themed-border">
        <button type="button" onclick='openReaderModal(savedShelf[${idx}])' class="text-xs font-semibold text-teal-700 dark:text-teal-400">Baca &amp; Kutip</button>
        <button type="button" onclick="removeShelfIndex(${idx})" class="text-xs font-semibold text-rose-600">Hapus</button>
      </div>
    </div>
  `).join('');
}

function removeShelfIndex(idx) {
  savedShelf.splice(idx, 1);
  localStorage.setItem('pk_shelf', JSON.stringify(savedShelf));
  updateShelfBadges();
  renderShelves();
}

function exportAllCitations(fmt) {
  if (!savedShelf.length) {
    showToast('Rak masih kosong');
    return;
  }
  const output = savedShelf.map(item => formatCitation(item, fmt)).join('\n\n');
  if (fmt === 'bibtex') {
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pustakakita-references.bib';
    a.click();
    showToast('File .BIB berhasil diunduh');
  } else {
    navigator.clipboard.writeText(output).then(() => showToast('Seluruh daftar pustaka APA 7th disalin'));
  }
}

// =========================================================================
// COMMUNITY WORKS & GLOBAL DISCUSSION HUB (WITH INSTANT GROUNDED Q&A)
// =========================================================================
function openUploadModal() {
  document.getElementById('upload-modal').classList.remove('hidden');
}

function closeUploadModal() {
  document.getElementById('upload-modal').classList.add('hidden');
}

async function submitWorkUpload(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-submit-work');
  btn.disabled = true;

  const payload = {
    work_type: document.getElementById('work-type').value,
    privacy: document.getElementById('work-privacy').value,
    title: document.getElementById('work-title').value.trim(),
    creator: document.getElementById('work-creator').value.trim(),
    category_tag: document.getElementById('work-category').value.trim() || 'Publikasi',
    description: document.getElementById('work-description').value.trim(),
    owner_hash: ownerHash
  };

  if (payload.privacy === 'shared') {
    privateWorks.unshift({ ...payload, id: 'local-' + Date.now(), created_at: new Date().toISOString() });
    localStorage.setItem('pk_private_works', JSON.stringify(privateWorks));
    closeUploadModal();
    showToast('Karya privat disimpan di perangkat Anda');
    btn.disabled = false;
    return;
  }

  const { error } = await db.from('pustaka_works').insert([payload]);
  btn.disabled = false;
  if (error) {
    showToast('Gagal menerbitkan: ' + error.message);
    return;
  }
  e.target.reset();
  closeUploadModal();
  showToast('Karya terbit & otomatis masuk katalog!');
  await loadGalleryWorks();
  await loadLiveDiscovery('latest');
}

async function loadGalleryWorks() {
  const { data } = await db
    .from('pustaka_works')
    .select('*')
    .eq('privacy', 'public')
    .order('created_at', { ascending: false })
    .limit(50);
  publicWorks = data || [];
}

async function loadDiscussions() {
  const { data, error } = await db
    .from('pustaka_discussions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(40);

  const listEl = document.getElementById('discussion-list');
  if (error) {
    listEl.innerHTML = `<div class="themed-card border rounded-2xl p-6 text-center text-xs themed-text-muted">Gagal memuat obrolan: ${escapeHtml(error.message)}</div>`;
    return;
  }
  if (!data || !data.length) {
    listEl.innerHTML = `<div class="themed-card border rounded-2xl p-8 text-center text-sm themed-text-muted">Belum ada pesan obrolan. Mulai pertanyaan atau diskusi pertama di atas.</div>`;
    return;
  }

  listEl.innerHTML = data.map(row => `
    <div class="themed-card border rounded-2xl p-4 sm:p-5 space-y-2">
      <div class="flex items-center justify-between gap-2 text-xs">
        <div class="flex items-center gap-2">
          <span class="font-bold text-teal-700 dark:text-teal-400">${escapeHtml(row.nickname)}</span>
          <span class="px-2 py-0.5 rounded themed-subtle text-[10px] uppercase font-semibold">${escapeHtml(row.topic)}</span>
        </div>
        <span class="text-[11px] themed-text-muted">${new Date(row.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <p class="text-xs sm:text-sm leading-relaxed whitespace-pre-line">${escapeHtml(row.message)}</p>
      ${row.ref_url ? `<a href="${escapeHtml(row.ref_url)}" target="_blank" rel="noopener noreferrer" class="inline-block text-xs text-teal-700 dark:text-teal-400 underline break-all">Referensi: ${escapeHtml(row.ref_url)}</a>` : ''}
    </div>
  `).join('');
}

async function submitDiscussion(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-send-chat');
  btn.disabled = true;

  const nickname = document.getElementById('chat-nickname').value.trim();
  const topic = document.getElementById('chat-topic').value;
  const userMsg = document.getElementById('chat-message').value.trim();
  const refUrl = document.getElementById('chat-ref-url').value.trim() || null;

  await db.from('pustaka_discussions').insert([{ nickname, topic, message: userMsg, ref_url: refUrl }]);

  // Auto-generate grounded multilingual assistant reply if user asks a question
  if (topic === 'ask-ai' || userMsg.includes('?')) {
    const { refs } = await fetchGroundedSourcesAndInstitution(userMsg, '', 'latest');
    const topRef = refs[0];
    const replyText = topRef
      ? `Jawaban Berbasis Sumber Terverifikasi untuk "${userMsg}":\n${(topRef.abstract || '').slice(0, 380)}...\n\nSumber Sah: ${formatCitation(topRef, 'apa')}`
      : `Ringkasan Referensi untuk "${userMsg}": Silakan gunakan tab "Studio Naskah & PPT" untuk menyusun pembahasan lengkap beserta sitasi Scopus & SINTA secara otomatis.`;

    await db.from('pustaka_discussions').insert([{
      nickname: 'PustakaKita Academic Assistant',
      topic: 'verified-answer',
      message: replyText,
      ref_url: topRef ? (topRef.url || null) : null
    }]);
  }

  btn.disabled = false;
  document.getElementById('chat-message').value = '';
  document.getElementById('chat-ref-url').value = '';
  showToast('Terkirim ke Obrolan Global');
  loadDiscussions();
}
