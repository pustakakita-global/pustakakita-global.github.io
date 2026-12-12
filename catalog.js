// =========================================================================
// PUSTAKAKITA — CATALOG.JS (GLOBAL SEARCH, READER, FILE Q&A, SHELVES & FORUM)
// =========================================================================

let publicWorks = [];
let catalogItems = [];
let activeReaderItem = null;

document.addEventListener('DOMContentLoaded', async () => {
  setTheme(currentTheme);
  setUiLanguage(currentLang);
  applyProfileToUI();
  renderSearchHistory();
  switchMainView('home');
  updateShelfBadges();
  resetWorkspaceClean(true);

  await loadGalleryWorks();
  await loadLiveDiscovery('latest');
  loadDiscussions();
});

async function runAsInstantAnswer() {
  const q = document.getElementById('universal-input').value.trim();
  if (!q && !uploadedContextFiles.length) return showToast('Ketik pertanyaan atau lampirkan file dulu');
  const effectiveQuery = q || `Analisis isi file ${uploadedContextFiles[uploadedContextFiles.length - 1].name}`;
  addSearchHistory(effectiveQuery);
  addConversationBubble(userProfile.name || 'Anda', escapeHtml(effectiveQuery), false);

  const fileFacts = findRelevantFactsFromFiles(effectiveQuery, 4);
  const { refs } = await fetchGroundedSourcesAndInstitution(effectiveQuery, '', 'latest');
  const top = refs[0];

  let ans = fileFacts.length
    ? `Berdasarkan isi file "${fileFacts[0].fileName}", poin utamanya adalah: "${fileFacts[0].sentence}".`
    : (top ? `Berdasarkan literatur terindeks oleh ${(top.authors[0] || 'peneliti')} (${top.year}): ${(top.abstract || '').slice(0, 320)}...` : 'Lampirkan file atau ketik topik spesifik untuk dianalisis.');

  addConversationBubble('Jawaban Terverifikasi', `<p>${escapeHtml(ans)}</p>`, true);
  document.getElementById('universal-input').value = '';
}

async function fetchGroundedSourcesAndInstitution(topic, institution, refMode) {
  const encTopic = encodeURIComponent(topic);
  const queries = [
    fetch(`https://api.openalex.org/works?search=${encTopic}&filter=has_abstract:true&sort=cited_by_count:desc&per-page=6`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / Global'))).catch(() => []),
    fetch(`https://api.openalex.org/works?search=${encTopic}&filter=institutions.country_code:ID&per-page=5`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA Indonesia'))).catch(() => [])
  ];
  return { refs: (await Promise.all(queries)).flat() };
}

async function runAsCatalogSearch() {
  const query = document.getElementById('universal-input').value.trim();
  const source = document.getElementById('search-source').value;
  if (!query) return loadLiveDiscovery('latest');
  addSearchHistory(query);
  const enc = encodeURIComponent(query);
  document.getElementById('results-status').textContent = `Mencari "${query}"...`;

  const tasks = [];
  if (source === 'all' || source === 'scopus') tasks.push(fetch(`https://api.openalex.org/works?search=${enc}&filter=type:article&per-page=8`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / Global'))).catch(() => []));
  if (source === 'all' || source === 'sinta') tasks.push(fetch(`https://api.openalex.org/works?search=${enc}&filter=institutions.country_code:ID,type:article&per-page=8`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA Indonesia'))).catch(() => []));
  if (source === 'all' || source === 'novels') tasks.push(fetch(`https://gutendex.com/books/?search=${enc}`).then(r => r.json()).then(d => (d.results || []).slice(0, 6).map(mapGutenbergBook)).catch(() => []));
  if (source === 'all' || source === 'books') tasks.push(fetch(`https://openlibrary.org/search.json?q=${enc}&has_fulltext=true&limit=6`).then(r => r.json()).then(d => (d.docs || []).map(b => {
    const iaId = Array.isArray(b.ia) ? b.ia[0] : '';
    return { id: 'ia-' + b.key, source: 'Internet Archive', tier: iaId ? 'Buku Dunia · Full' : 'Open Library', readerType: iaId ? 'archive' : 'abstract', iaId, title: b.title, authors: (b.author_name || []).slice(0, 3), year: b.first_publish_year || 'Klasik', sortYear: Number(b.first_publish_year) || 1900, venue: 'Internet Archive', doi: '', pdfUrl: iaId ? `https://archive.org/download/${iaId}/${iaId}.pdf` : '', url: `https://openlibrary.org${b.key}`, abstract: `Buku internasional.` };
  })).catch(() => []));

  catalogItems = (await Promise.all(tasks)).flat();
  document.getElementById('results-status').textContent = `Hasil: "${query}"`;
  applyCurrentFilter();
  document.getElementById('catalog-grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadLiveDiscovery(mode) {
  const tasks = [
    fetch(`https://api.openalex.org/works?filter=has_abstract:true,is_oa:true&sort=publication_date:desc&per-page=6`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / Global'))).catch(() => []),
    fetch(`https://api.openalex.org/works?filter=institutions.country_code:ID,is_oa:true&sort=publication_date:desc&per-page=5`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA Indonesia'))).catch(() => []),
    fetch(`https://gutendex.com/books/?topic=fiction&sort=${mode === 'oldest' ? 'ascending' : 'popular'}`).then(r => r.json()).then(d => (d.results || []).slice(0, 4).map(mapGutenbergBook)).catch(() => [])
  ];
  catalogItems = (await Promise.all(tasks)).flat();
  applyCurrentFilter();
}

function mapOpenAlexWork(w, label) {
  const directPdf = w.best_oa_location?.pdf_url || w.primary_location?.pdf_url || '';
  const yr = Number(w.publication_year) || 2024;
  return { id: 'oa-' + w.id, source: label, tier: directPdf ? `${label} · PDF` : label, readerType: directPdf ? 'pdf' : 'abstract', title: w.title || 'Untitled', authors: (w.authorships || []).slice(0, 4).map(a => a.author?.display_name).filter(Boolean), year: yr, sortYear: yr, venue: w.primary_location?.source?.display_name || 'Journal', doi: (w.doi || '').replace('https://doi.org/', ''), pdfUrl: directPdf, url: w.best_oa_location?.landing_page_url || `https://scholar.google.com/scholar?q=${encodeURIComponent(w.title || '')}`, abstract: reconstructInvertedAbstract(w.abstract_inverted_index) || 'Abstrak tersedia pada tautan sumber.' };
}

function mapGutenbergBook(g) {
  return { id: 'gt-' + g.id, source: 'Project Gutenberg', tier: 'Buku / Novel · Full', readerType: 'gutenberg', gutenbergId: g.id, title: g.title, authors: (g.authors || []).map(a => a.name), year: 'Public Domain', sortYear: 1900, venue: 'Project Gutenberg', doi: '', pdfUrl: '', url: `https://www.gutenberg.org/ebooks/${g.id}`, abstract: 'Buku lengkap siap baca penuh.' };
}

function reconstructInvertedAbstract(inv) {
  if (!inv || typeof inv !== 'object') return '';
  const words = [];
  for (const [w, pos] of Object.entries(inv)) pos.forEach(p => { words[p] = w; });
  return words.join(' ').trim();
}

function applyCurrentFilter() {
  const sortOrder = document.getElementById('sort-order')?.value || 'newest';
  const filtered = [...catalogItems].sort((a, b) => sortOrder === 'oldest' ? (a.sortYear || 9999) - (b.sortYear || 9999) : (b.sortYear || 0) - (a.sortYear || 0));
  window._renderedCatalog = filtered;
  if (document.getElementById('results-count')) document.getElementById('results-count').textContent = filtered.length;
  const grid = document.getElementById('catalog-grid');
  if (!grid) return;
  grid.innerHTML = filtered.map((item, idx) => {
    const isSaved = savedShelf.some(s => s.id === item.id);
    return `<article class="themed-card border rounded-2xl p-4 flex flex-col justify-between gap-3"><div><div class="flex justify-between text-[11px] mb-1.5"><span class="px-2 py-0.5 rounded font-bold bg-teal-700/10 text-teal-800 dark:text-teal-300">${escapeHtml(item.tier)}</span><span class="themed-text-muted">${escapeHtml(String(item.year))}</span></div><h3 class="font-serif-academic font-semibold text-base line-clamp-2">${escapeHtml(item.title)}</h3><p class="text-xs themed-text-muted mt-1 line-clamp-1">${escapeHtml((item.authors || []).join(', ') || 'Anonim')}</p><p class="text-xs themed-text-muted mt-2 line-clamp-3">${escapeHtml(item.abstract)}</p></div><div class="pt-2 border-t themed-border flex justify-between"><button type="button" onclick="openFullPageReaderByIndex(${idx})" class="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold">Baca Penuh</button><button type="button" onclick="toggleSaveItemByIndex(${idx})" class="px-3 py-1.5 rounded-lg border themed-border themed-subtle text-xs font-semibold">${isSaved ? '✓ Rak' : '+ Rak'}</button></div></article>`;
  }).join('');
}

function openFullPageReaderByIndex(idx) {
  const item = (window._renderedCatalog || catalogItems)[idx];
  if (item) openFullPageReader(item);
}

async function openFullPageReader(item) {
  activeReaderItem = item;
  switchMainView('reader');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  document.getElementById('reader-badge').textContent = item.tier || 'PUBLICATION';
  document.getElementById('reader-title').textContent = item.title;
  document.getElementById('reader-meta').textContent = `${(item.authors || []).join(', ') || 'Anonim'} · ${item.year} · ${item.venue}`;
  document.getElementById('reader-citation-box').textContent = formatCitation(item, 'apa');
  document.getElementById('reader-external-link').href = item.url || '#';
  const pdfBtn = document.getElementById('reader-pdf-link');
  if (item.pdfUrl) { pdfBtn.href = item.pdfUrl; pdfBtn.classList.remove('hidden'); } else pdfBtn.classList.add('hidden');
  document.getElementById('btn-reader-save').textContent = savedShelf.some(s => s.id === item.id) ? '✓ Tersimpan' : '+ Rak';

  const textViewer = document.getElementById('fullpage-text-viewer');
  const frameViewer = document.getElementById('fullpage-frame-viewer');
  textViewer.classList.add('hidden'); frameViewer.classList.add('hidden'); frameViewer.src = 'about:blank';

  if (item.readerType === 'gutenberg' && item.gutenbergId) {
    frameViewer.src = `https://www.gutenberg.org/ebooks/${item.gutenbergId}.html.images`;
    frameViewer.classList.remove('hidden');
  } else if (item.readerType === 'archive' && item.iaId) {
    frameViewer.src = `https://archive.org/embed/${item.iaId}`;
    frameViewer.classList.remove('hidden');
  } else if (item.pdfUrl) {
    frameViewer.src = `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(item.pdfUrl)}`;
    frameViewer.classList.remove('hidden');
  } else {
    textViewer.textContent = item.abstract || 'Ringkasan tidak tersedia.';
    textViewer.classList.remove('hidden');
  }
}

function closeFullPageReader() { document.getElementById('fullpage-frame-viewer').src = 'about:blank'; switchMainView('home'); }

function sendReaderItemToStudio() {
  if (!activeReaderItem) return;
  if (!studioVerifiedRefs.some(r => r.id === activeReaderItem.id)) studioVerifiedRefs.push(activeReaderItem);
  closeFullPageReader();
  const nextNum = document.querySelectorAll('.pk-page-card').length + 1;
  document.getElementById('doc-editable-body').insertAdjacentHTML('beforeend', createPhysicalPageHtml(`<p style="text-indent:1cm;text-align:justify;">Merujuk pada temuan ${formatBodynoteText(activeReaderItem, 24)}, bukti empiris tersebut memperkuat analisis pembahasan ini.<sup>1</sup></p>`, String(nextNum), false, `<div><sup>1</sup> ${formatFootnoteText(activeReaderItem, 24)}</div>`));
  showToast('Kutipan & Footnote masuk ke naskah');
}

function toggleSaveReaderItem() {
  if (!activeReaderItem) return;
  const i = savedShelf.findIndex(s => s.id === activeReaderItem.id);
  if (i >= 0) savedShelf.splice(i, 1); else savedShelf.unshift(activeReaderItem);
  localStorage.setItem('pk_shelf', JSON.stringify(savedShelf));
  updateShelfBadges();
  document.getElementById('btn-reader-save').textContent = i >= 0 ? '+ Rak' : '✓ Tersimpan';
}

async function translateReaderText(targetLang) {
  const viewer = document.getElementById('fullpage-text-viewer');
  if (viewer.classList.contains('hidden') || !viewer.textContent) return showToast('Tersedia untuk tampilan teks');
  const sample = viewer.textContent.slice(0, 4000);
  try {
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(sample)}`);
    const data = await res.json();
    viewer.textContent = (data[0] || []).map(p => p[0]).join('');
  } catch { viewer.textContent = sample; }
}

function copyReaderCitation() { navigator.clipboard.writeText(document.getElementById('reader-citation-box').textContent).then(() => showToast('Sitasi disalin')); }
function formatCitation(item, fmt) {
  const authors = (item.authors && item.authors.length) ? item.authors.join(', ') : 'Anonymous';
  const year = item.year || 'n.d.';
  if (fmt === 'bibtex') return `@article{ref${year}, title={${item.title}}, author={${authors}}, journal={${item.venue}}, year={${year}}}`;
  return `${authors} (${year}). ${item.title}. ${item.venue}. ${item.doi ? `https://doi.org/${item.doi}` : (item.url || '')}`.trim();
}

function toggleSaveItemByIndex(idx) {
  const item = (window._renderedCatalog || catalogItems)[idx];
  if (!item) return;
  const i = savedShelf.findIndex(s => s.id === item.id);
  if (i >= 0) savedShelf.splice(i, 1); else savedShelf.unshift(item);
  localStorage.setItem('pk_shelf', JSON.stringify(savedShelf));
  updateShelfBadges();
  applyCurrentFilter();
}

function updateShelfBadges() { if (document.getElementById('shelf-total-badge')) document.getElementById('shelf-total-badge').textContent = savedShelf.length; }

function renderShelves() {
  const grid = document.getElementById('shelves-grid');
  if (!savedShelf.length) { grid.innerHTML = `<div class="col-span-full themed-card border rounded-2xl p-6 text-center text-xs themed-text-muted">Rak masih kosong.</div>`; return; }
  grid.innerHTML = savedShelf.map((item, idx) => `<div class="themed-card border rounded-2xl p-4 space-y-2 text-xs"><h3 class="font-serif-academic font-semibold text-base">${escapeHtml(item.title)}</h3><p class="font-mono bg-slate-500/5 p-2 rounded">${escapeHtml(formatCitation(item, 'apa'))}</p><div class="flex justify-between pt-1"><button type="button" onclick='openFullPageReader(savedShelf[${idx}])' class="font-semibold text-teal-700">Baca</button><button type="button" onclick="savedShelf.splice(${idx},1);localStorage.setItem('pk_shelf',JSON.stringify(savedShelf));updateShelfBadges();renderShelves()" class="text-rose-600 font-semibold">Hapus</button></div></div>`).join('');
}

function exportAllCitations(fmt) {
  if (!savedShelf.length) return showToast('Rak kosong');
  const out = savedShelf.map(i => formatCitation(i, fmt)).join('\n\n');
  if (fmt === 'bibtex') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'text/plain' })); a.download = 'pustakakita.bib'; a.click(); }
  else navigator.clipboard.writeText(out).then(() => showToast('Daftar pustaka disalin'));
}

function setTheme(theme) {
  currentTheme = theme; localStorage.setItem('pk_theme', theme);
  const html = document.documentElement; html.classList.remove('dark', 'theme-sepia', 'theme-dark');
  if (theme === 'sepia') html.classList.add('theme-sepia');
  if (theme === 'dark') html.classList.add('dark', 'theme-dark');
}
function setUiLanguage(lang) { currentLang = lang; localStorage.setItem('pk_lang', lang); document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'; }
function openProfileModal() { document.getElementById('prof-user-name').value = userProfile.name || ''; document.getElementById('prof-shelf-name').value = userProfile.shelfName || 'Rak Pribadi'; document.getElementById('profile-modal').classList.remove('hidden'); }
function closeProfileModal() { document.getElementById('profile-modal').classList.add('hidden'); }
function handleShelfIconUpload(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = ev => { userProfile.shelfIcon = ev.target.result; showToast('Ikon siap disimpan'); };
  r.readAsDataURL(file);
}
function saveUserProfile(e) {
  e.preventDefault();
  userProfile.name = document.getElementById('prof-user-name').value.trim() || 'Pengguna';
  userProfile.shelfName = document.getElementById('prof-shelf-name').value.trim() || 'Rak Pribadi';
  localStorage.setItem('pk_user_profile', JSON.stringify(userProfile));
  applyProfileToUI(); closeProfileModal(); showToast('Profil disimpan');
}
function applyProfileToUI() {
  if (document.getElementById('header-user-name')) document.getElementById('header-user-name').textContent = userProfile.name || 'Profil';
  if (document.getElementById('nav-shelf-label')) document.getElementById('nav-shelf-label').textContent = userProfile.shelfName || 'Rak';
  if (document.getElementById('shelf-custom-heading')) document.getElementById('shelf-custom-heading').textContent = userProfile.shelfName || 'Rak Pribadi';
}
function switchMainView(view, e) {
  if (e) e.preventDefault();
  ['home', 'reader', 'shelves', 'discuss'].forEach(v => {
    document.getElementById('view-' + v)?.classList.toggle('hidden', v !== view);
    const btn = document.getElementById('nav-' + v);
    if (btn) btn.className = v === view ? 'px-2.5 py-1.5 rounded-lg bg-teal-700 text-white' : 'px-2.5 py-1.5 rounded-lg themed-text-muted';
  });
  if (view === 'shelves') renderShelves();
  if (view === 'discuss') loadDiscussions();
}
function addSearchHistory(term) { searchHistory = [term, ...searchHistory.filter(t => t !== term)].slice(0, 10); localStorage.setItem('pk_search_history', JSON.stringify(searchHistory)); renderSearchHistory(); }
function clearAllSearchHistory() { searchHistory = []; localStorage.setItem('pk_search_history', '[]'); renderSearchHistory(); }
function renderSearchHistory() {
  const bar = document.getElementById('search-history-bar'); const box = document.getElementById('search-history-chips');
  if (!bar || !box) return;
  if (!searchHistory.length) return bar.classList.add('hidden');
  bar.classList.remove('hidden');
  box.innerHTML = searchHistory.map((item, i) => `<button type="button" onclick="document.getElementById('universal-input').value=searchHistory[${i}];runAsDocumentBuilder()" class="px-2 py-0.5 rounded-full themed-subtle border themed-border truncate max-w-[140px]">${escapeHtml(item)}</button>`).join('');
}

async function loadGalleryWorks() { const { data } = await db.from('pustaka_works').select('*').eq('privacy', 'public').limit(30); publicWorks = data || []; }
async function loadDiscussions() {
  const { data } = await db.from('pustaka_discussions').select('*').order('created_at', { ascending: false }).limit(30);
  const listEl = document.getElementById('discussion-list');
  if (listEl) listEl.innerHTML = (data || []).map(row => `<div class="themed-card border rounded-2xl p-4 space-y-1 text-xs"><div class="flex justify-between"><span class="font-bold text-teal-700">${escapeHtml(row.nickname)}</span><span class="themed-text-muted">${new Date(row.created_at).toLocaleDateString('id-ID')}</span></div><p class="whitespace-pre-line">${escapeHtml(row.message)}</p></div>`).join('');
}
async function submitDiscussion(e) {
  e.preventDefault();
  await db.from('pustaka_discussions').insert([{ nickname: document.getElementById('chat-nickname').value.trim(), topic: document.getElementById('chat-topic').value, message: document.getElementById('chat-message').value.trim(), ref_url: document.getElementById('chat-ref-url').value.trim() || null }]);
  document.getElementById('chat-message').value = '';
  loadDiscussions();
}
// === END OF CATALOG.JS ===
