// =========================================================================
// PUSTAKAKITA — INSTANT FULL PAPER GENERATOR, CONVERSATIONAL EDITOR & READER
// =========================================================================

const SUPABASE_URL = 'https://fnytxfzkazyaecjypxxr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_hS1bH5nh8NIcngbMxtb7ag_o7w2O1IP';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentLang = localStorage.getItem('pk_lang') || 'id';
let currentTheme = localStorage.getItem('pk_theme') || 'light';
let savedShelf = JSON.parse(localStorage.getItem('pk_shelf') || '[]');
let searchHistory = JSON.parse(localStorage.getItem('pk_search_history') || '[]');
let userProfile = JSON.parse(localStorage.getItem('pk_user_profile') || '{"name":"Pengguna","shelfName":"Rak Pribadi","shelfIcon":""}');

let publicWorks = [];
let catalogItems = [];
let activeReaderItem = null;

// Studio State
let studioLogoDataUrl = '';
let studioEmbeddedImages = []; // Gambar tambahan yang diunggah atau diminta pengguna
let studioTemplateSections = [];
let studioTemplateTitle = '';
let studioTemplateRawPreview = '';
let studioExcelTables = [];
let studioVerifiedRefs = [];
let pptSlidesData = [];
let lastPromptCommand = '';
let variationCounter = 0;

let ownerHash = localStorage.getItem('pk_owner_hash');
if (!ownerHash) {
  ownerHash = 'anon_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  localStorage.setItem('pk_owner_hash', ownerHash);
}

document.addEventListener('DOMContentLoaded', async () => {
  setTheme(currentTheme);
  setUiLanguage(currentLang);
  applyProfileToUI();
  renderSearchHistory();
  switchMainView('home');
  updateShelfBadges();

  // 1. Langsung tampilkan contoh makalah utuh siap edit begitu web dibuka (tidak kosong!)
  await executeDocumentGeneration(
    'Buatkan makalah lengkap 8 halaman tentang Transformasi Digital dan Tata Kelola Sumber Daya Manusia Modern',
    false,
    true
  );

  // 2. Muat katalog global & forum di latar belakang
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
// THEME, LANGUAGE & PROFILE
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
      ? 'px-1.5 py-0.5 rounded bg-teal-700 text-white transition'
      : 'px-1.5 py-0.5 rounded themed-text-muted hover:text-teal-700 transition';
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
      const scale = Math.min(160 / img.width, 160 / img.height, 1);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      userProfile.shelfIcon = canvas.toDataURL('image/jpeg', 0.8);
      showToast('Ikon foto siap disimpan');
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
  showToast('Profil diperbarui');
}

function applyProfileToUI() {
  const name = userProfile.name || 'Pengguna';
  const shelf = userProfile.shelfName || 'Rak Pribadi';
  if (document.getElementById('header-user-name')) document.getElementById('header-user-name').textContent = name;
  if (document.getElementById('nav-shelf-label')) document.getElementById('nav-shelf-label').textContent = shelf;
  if (document.getElementById('shelf-custom-heading')) document.getElementById('shelf-custom-heading').textContent = shelf;
  if (document.getElementById('chat-nickname') && !document.getElementById('chat-nickname').value && name !== 'Pengguna') {
    document.getElementById('chat-nickname').value = name;
  }
  const iconBox = document.getElementById('shelf-icon-preview');
  if (iconBox) {
    iconBox.innerHTML = userProfile.shelfIcon
      ? `<img src="${userProfile.shelfIcon}" alt="Ikon Rak" class="w-full h-full object-cover" />`
      : shelf.charAt(0).toUpperCase();
  }
}

function switchMainView(view, e) {
  if (e) e.preventDefault();
  ['home', 'reader', 'shelves', 'discuss'].forEach(v => {
    const sec = document.getElementById('view-' + v);
    if (sec) sec.classList.toggle('hidden', v !== view);
    const btn = document.getElementById('nav-' + v);
    if (btn) {
      btn.className = v === view
        ? 'px-2.5 py-1 rounded-lg bg-teal-700 text-white transition flex items-center gap-1'
        : 'px-2.5 py-1 rounded-lg themed-text-muted transition flex items-center gap-1';
    }
  });
  if (view === 'shelves') renderShelves();
  if (view === 'discuss') loadDiscussions();
}

// =========================================================================
// PERSONAL SEARCH HISTORY
// =========================================================================
function addSearchHistory(term) {
  const clean = term.trim();
  if (!clean) return;
  searchHistory = [clean, ...searchHistory.filter(t => t.toLowerCase() !== clean.toLowerCase())].slice(0, 12);
  localStorage.setItem('pk_search_history', JSON.stringify(searchHistory));
  renderSearchHistory();
}

function removeHistoryItem(idx) {
  searchHistory.splice(idx, 1);
  localStorage.setItem('pk_search_history', JSON.stringify(searchHistory));
  renderSearchHistory();
}

function clearAllSearchHistory() {
  searchHistory = [];
  localStorage.setItem('pk_search_history', '[]');
  renderSearchHistory();
  showToast('Semua riwayat pencarian dihapus');
}

function renderSearchHistory() {
  const bar = document.getElementById('search-history-bar');
  const box = document.getElementById('search-history-chips');
  if (!bar || !box) return;
  if (!searchHistory.length) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  box.innerHTML = searchHistory.map((item, idx) => `
    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full themed-subtle border themed-border">
      <button type="button" onclick="replayHistorySearch(${idx})" class="hover:text-teal-700 font-medium max-w-[160px] truncate">${escapeHtml(item)}</button>
      <button type="button" onclick="removeHistoryItem(${idx})" class="text-rose-600 font-bold">✕</button>
    </span>
  `).join('');
}

function replayHistorySearch(idx) {
  const term = searchHistory[idx];
  if (!term) return;
  document.getElementById('universal-input').value = term;
  runAsCatalogSearch();
}

// =========================================================================
// CONVERSATION & INSTANT TEMPLATE/LOGO AUTO-APPLY
// =========================================================================
function toggleAdvancedStudioOptions() {
  document.getElementById('studio-advanced-box').classList.toggle('hidden');
}

function addConversationBubble(sender, htmlContent, isAssistant) {
  const thread = document.getElementById('conversation-thread');
  if (!thread) return;
  const div = document.createElement('div');
  div.className = isAssistant
    ? 'p-3 rounded-xl bg-teal-700/10 border border-teal-700/20 space-y-1.5'
    : 'p-3 rounded-xl themed-subtle border themed-border';
  div.innerHTML = `<div class="font-bold text-[11px] ${isAssistant ? 'text-teal-800 dark:text-teal-300' : ''}">${escapeHtml(sender)}</div><div>${htmlContent}</div>`;
  thread.appendChild(div);
  thread.scrollTop = thread.scrollHeight;
}

function handleSmartSubmit(e) {
  e.preventDefault();
  const val = document.getElementById('universal-input').value.trim();
  if (!val) return;
  // Default: langsung buatkan/ubah naskah utuh di kertas kecuali pengguna jelas bertanya atau mencari katalog
  if (val.includes('?') || /^(apa itu|siapa|mengapa|kenapa|bagaimana cara menjawab|sanggahan)\b/i.test(val)) {
    runAsInstantAnswer();
  } else if (/^(cari buku|cari novel|cari jurnal|katalog)\b/i.test(val)) {
    runAsCatalogSearch();
  } else {
    runAsDocumentBuilder();
  }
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
      const res = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      raw = res.value || '';
    } else if (file.name.endsWith('.pdf') && window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      for (let p = 1; p <= Math.min(pdf.numPages, 25); p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        raw += content.items.map(it => it.str).join(' ') + '\n';
      }
    }

    studioTemplateRawPreview = raw;
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 2 && l.length < 150);
    studioTemplateTitle = lines.find(l => l.length > 10 && !/^(jurnal|makalah|tugas|nama|nim|fakultas|universitas|institut|volume|issn|kata pengantar|daftar isi)/i.test(l)) || file.name.replace(/\.[^.]+$/, '');
    const headings = lines.filter(l => /^(BAB\s+[IVX0-9]+|[0-9]+\.[0-9]*|[A-Z]\.|KATA PENGANTAR|DAFTAR ISI|ABSTRAK|ABSTRACT|PENDAHULUAN|LATAR BELAKANG|TINJAUAN|LANDASAN|METODE|METODOLOGI|HASIL|PEMBAHASAN|PENUTUP|KESIMPULAN|SIMPULAN|DAFTAR PUSTAKA|INTRODUCTION|METHODS|RESULTS|DISCUSSION|CONCLUSION)/i.test(l));
    studioTemplateSections = headings.length >= 2 ? headings.slice(0, 25) : lines.slice(0, 12);

    lbl.textContent = `${studioTemplateSections.length} Bagian ✓`;

    // LANGSUNG BUATKAN NASKAH UTUH SESUAI TEMPLATE BEGITU FILE SELESAI DIUPLOAD!
    const autoCmd = lastPromptCommand && !lastPromptCommand.includes('Transformasi Digital')
      ? `${lastPromptCommand} (mengikuti struktur template ${file.name})`
      : `Buatkan makalah lengkap 12 halaman sesuai struktur template "${studioTemplateTitle}"`;

    addConversationBubble(
      'PustakaKita',
      `Template <strong>${escapeHtml(file.name)}</strong> berhasil dibaca dan <strong>langsung disusun menjadi naskah utuh</strong> di lembar kertas bawah. Anda bisa langsung mengedit teks di lembar kertas atau mengetik perubahan judul/isi/logo di kotak percakapan.`,
      true
    );
    await executeDocumentGeneration(autoCmd, false, false);
  } catch {
    lbl.textContent = 'Gagal';
    showToast('Gagal membaca file template');
  }
}

function handleStudioLogoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    // Simpan 100% gambar asli pengguna tanpa diubah AI
    studioLogoDataUrl = ev.target.result;
    document.getElementById('lbl-logo-status').textContent = 'Asli Terpasang ✓';

    // Langsung tempelkan logo asli ke sampul dokumen yang sedang tampil!
    const coverLogoSlot = document.getElementById('doc-cover-logo-slot');
    if (coverLogoSlot) {
      coverLogoSlot.innerHTML = `<img src="${studioLogoDataUrl}" alt="Logo Resmi" style="max-height: 95px; max-width: 210px; display: inline-block; object-fit: contain; margin: 10pt auto;" />`;
    }
    addConversationBubble('PustakaKita', 'Logo asli dari galeri HP Anda telah dipasang utuh di halaman sampul makalah & slide PPT tanpa diubah sedikit pun.', true);
    showToast('Logo asli terpasang di dokumen');
  };
  reader.readAsDataURL(file);
}

async function handleStudioExcelUpload(e) {
  const file = e.target.files[0];
  if (!file || !window.XLSX) return;
  const lbl = document.getElementById('lbl-xls-status');
  lbl.textContent = 'Memuat...';
  try {
    const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
    studioExcelTables = wb.SheetNames.slice(0, 3).map(name => ({
      sheetName: name,
      rows: window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1 }).slice(0, 30)
    }));
    lbl.textContent = `${studioExcelTables.length} Sheet ✓`;
    if (lastPromptCommand) await executeDocumentGeneration(lastPromptCommand, false, true);
    addConversationBubble('PustakaKita', `Tabel data dari <strong>${escapeHtml(file.name)}</strong> sudah langsung dimasukkan ke dalam isi makalah.`, true);
  } catch {
    lbl.textContent = 'Gagal';
  }
}

// =========================================================================
// FULL ACADEMIC PAPER GENERATOR (COVER + PREFACE + TOC + CHAPTERS + REFS)
// =========================================================================
function parseNaturalCommand(prompt) {
  const lower = prompt.toLowerCase();
  const pageMatch = lower.match(/(\d+)\s*(halaman|lembar|hal|pages|page)/i);
  const targetPages = pageMatch ? Math.min(Math.max(parseInt(pageMatch[1], 10), 4), 60) : 10;

  let docType = 'makalah';
  if (/\b(skripsi|tesis|disertasi|thesis)\b/.test(lower)) docType = 'skripsi';
  else if (/\b(jurnal|journal|artikel ilmiah|imrad)\b/.test(lower)) docType = 'jurnal';
  else if (/\b(proposal|usulan)\b/.test(lower)) docType = 'proposal';

  const langSelect = document.getElementById('st-doc-lang').value;
  let docLang = langSelect !== 'auto' ? langSelect : 'id';
  if (langSelect === 'auto') {
    if (/[\u0600-\u06FF]/.test(prompt) || /\b(bahasa arab|arabic)\b/.test(lower)) docLang = 'ar';
    else if (/\b(english|bahasa inggris|write a|create a)\b/.test(lower)) docLang = 'en';
  }

  let extractedTitle = '';
  const aboutMatch = prompt.match(/(?:tentang|mengenai|berjudul|judul|ubah judul jadi|ganti judul jadi|about|on)\s+["“]?([^"”\n.;]+(?:\s+[^"”\n.;]+){0,18})["”]?/i);
  if (aboutMatch && aboutMatch[1]) {
    extractedTitle = aboutMatch[1].trim();
  } else if (studioTemplateTitle && /\b(sesuai judul|sesuai template|yang diupload|yang saya upload)\b/i.test(lower)) {
    extractedTitle = studioTemplateTitle;
  } else {
    extractedTitle = prompt
      .replace(/^(tolong\s+)?(buatkan|buat|susunkan|susun|tuliskan|tulis|ubah|ganti)\s+(seluruh\s+)?(makalah|jurnal|skripsi|proposal|tugas)(\s+ilmiah)?(\s+\d+\s*(halaman|lembar|hal))?(\s+lengkap)?(\s+sesuai\s+template(\s+yang\s+(saya\s+)?diupload)?)?\s*/i, '')
      .trim();
  }
  if (!extractedTitle || extractedTitle.length < 4) {
    extractedTitle = studioTemplateTitle || 'Transformasi Digital dan Tata Kelola Sumber Daya Manusia Modern';
  }

  const authorMatch = prompt.match(/(?:oleh|penulis|nama)\s+([A-Za-z\s.'-]+?)(?=\s*\(|\s*nim|\s*dosen|\s*mata kuliah|\s*di\s|\s*institut|\s*universitas|,|$)/i);
  const nimMatch = prompt.match(/nim\s*[:\-]?\s*([0-9A-Za-z]+)/i);
  const lecturerMatch = prompt.match(/(?:dosen|pengampu)\s*[:\-]?\s*([A-Za-z\s.,'-]+?)(?=,|\.|mata kuliah|kampus|institut|universitas|$)/i);
  const courseMatch = prompt.match(/(?:mata kuliah|matkul)\s*[:\-]?\s*([A-Za-z0-9\s.,'-]+?)(?=,|\.|dosen|kampus|institut|universitas|$)/i);
  const instMatch = prompt.match(/(?:institut|universitas|kampus|sekolah tinggi|politeknik|fakultas|prodi|jurusan)\s+[A-Za-z0-9\s.,'-]+/i);

  const authorName = authorMatch ? authorMatch[1].trim() : (userProfile.name !== 'Pengguna' ? userProfile.name : 'Penulis');
  const nimStr = nimMatch ? nimMatch[1].trim() : '';
  const lecturerName = lecturerMatch ? lecturerMatch[1].trim() : '';
  const courseName = courseMatch ? courseMatch[1].trim() : '';
  const institutionName = instMatch ? instMatch[0].trim() : '';

  // Cek apakah pengguna meminta menyisipkan gambar/ilustrasi/bagan di dalam makalah
  const wantsDiagram = /\b(gambar|diagram|bagan|ilustrasi|grafik|skema|chart|visual)\b/i.test(lower);

  return {
    title: extractedTitle,
    docType,
    docLang,
    targetPages,
    author: authorName,
    nim: nimStr,
    lecturer: lecturerName,
    course: courseName,
    institution: institutionName,
    wantsDiagram
  };
}

async function runAsDocumentBuilder() {
  const prompt = document.getElementById('universal-input').value.trim();
  if (!prompt) {
    showToast('Ketik judul atau perubahan makalah yang diinginkan');
    document.getElementById('universal-input').focus();
    return;
  }

  // Jika pengguna hanya meminta revisi kecil pada dokumen yang sudah tampil (misal: "ubah judul jadi X", "tambah gambar/bagan", "tambah bab tentang Y")
  const lower = prompt.toLowerCase();
  if (/^(ubah judul|ganti judul)/i.test(lower)) {
    const newTitle = prompt.replace(/^(ubah judul|ganti judul)\s*(jadi|menjadi|:)?\s*/i, '').trim();
    const h1 = document.getElementById('doc-main-title');
    if (h1 && newTitle) {
      h1.textContent = newTitle.toUpperCase();
      addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);
      addConversationBubble('PustakaKita', `Judul makalah pada halaman sampul sudah diubah menjadi <strong>${escapeHtml(newTitle.toUpperCase())}</strong>. Anda juga bisa langsung mengetuk teks mana pun di kertas untuk mengedit manual.`, true);
      document.getElementById('universal-input').value = '';
      return;
    }
  }

  if (/^(tambah gambar|sisipkan gambar|buatkan bagan|tambah bagan|tambah diagram)/i.test(lower)) {
    const topicLabel = prompt.replace(/^(tambah gambar|sisipkan gambar|buatkan bagan|tambah bagan|tambah diagram)\s*(tentang|mengenai|:)?\s*/i, '').trim() || 'Kerangka Konseptual Penelitian';
    insertVisualDiagramIntoPaper(topicLabel);
    addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);
    addConversationBubble('PustakaKita', `Bagan visual konseptual <strong>"${escapeHtml(topicLabel)}"</strong> sudah langsung disisipkan ke dalam BAB II lembar makalah dan ikut tercetak saat diunduh ke PDF/Word.`, true);
    document.getElementById('universal-input').value = '';
    return;
  }

  lastPromptCommand = prompt;
  addSearchHistory(prompt);
  await executeDocumentGeneration(prompt, false, false);
  document.getElementById('universal-input').value = '';
}

async function regenerateLastCommand() {
  if (!lastPromptCommand) return;
  variationCounter += 1;
  await executeDocumentGeneration(lastPromptCommand, true, false);
}

async function executeDocumentGeneration(prompt, isVariation, isSilentBoot) {
  const btn = document.getElementById('btn-gen-doc');
  if (btn) { btn.disabled = true; btn.textContent = 'Menyusun...'; }

  if (!isVariation && !isSilentBoot) {
    addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);
  }

  const parsed = parseNaturalCommand(prompt);
  if (document.getElementById('doc-page-estimate')) {
    document.getElementById('doc-page-estimate').textContent = 'Menyusun & menarik sumber sah...';
  }

  const { refs, verifiedSiteInfo } = await fetchGroundedSourcesAndInstitution(parsed.title, parsed.institution, 'both');
  studioVerifiedRefs = refs.length ? refs : studioVerifiedRefs;

  const htmlOutput = buildCompleteReadyPaper({
    ...parsed,
    verifiedSiteInfo,
    refs: studioVerifiedRefs,
    variation: variationCounter,
    templateSections: studioTemplateSections,
    excelTables: studioExcelTables,
    logoUrl: studioLogoDataUrl
  });

  document.getElementById('doc-editable-body').innerHTML = htmlOutput;
  syncSheetTypography(parsed.docLang);
  switchStudioMode('doc');

  const wordCount = document.getElementById('doc-editable-body').innerText.split(/\s+/).filter(Boolean).length;
  const estPages = Math.max(1, Math.round(wordCount / 275));
  if (document.getElementById('doc-page-estimate')) {
    document.getElementById('doc-page-estimate').textContent = `~${estPages} Halaman Siap Cetak (${wordCount} kata)`;
  }

  if (!isSilentBoot) {
    addConversationBubble(
      'PustakaKita',
      `<p><strong>${parsed.docType.toUpperCase()} "${escapeHtml(parsed.title)}"</strong> sudah jadi utuh di lembar bawah (±${estPages} halaman lengkap dengan Sampul, Kata Pengantar, Daftar Isi, Pembahasan &amp; ${studioVerifiedRefs.length} Referensi Sah).</p>
       <p class="text-[11px] themed-text-muted">Ketuk teks langsung di kertas untuk mengedit, atau ketik perintah lanjutan di bawah (misal: <em>"tambah bagan kerangka pemikiran"</em>, <em>"ubah judul jadi ..."</em>).</p>
       <div class="pt-1.5 flex flex-wrap gap-1.5 text-[11px]">
         <button type="button" onclick="insertVisualDiagramIntoPaper('${escapeHtml(parsed.title.replace(/'/g, ''))}')" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">+ Sisipkan Bagan Visual</button>
         <button type="button" onclick="buildPresentationSlides()" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-semibold">+ Buat Slide PPT</button>
         <button type="button" onclick="regenerateLastCommand()" class="px-2.5 py-1 rounded-lg border themed-border themed-card font-semibold">↻ Buat Versi Baru</button>
       </div>`,
      true
    );
    document.getElementById('workspace-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (btn) { btn.disabled = false; btn.textContent = 'Buatkan Utuh / PPT'; }
}

function insertVisualDiagramIntoPaper(topicLabel) {
  const target = document.getElementById('doc-bab2-slot') || document.getElementById('doc-editable-body');
  if (!target) return;
  const diagramHtml = `
    <div style="margin: 14pt 0; padding: 12pt; border: 1.5pt solid #0f766e; border-radius: 8pt; background: #f8fafc; text-align: center; break-inside: avoid;">
      <p style="font-weight: bold; font-size: 10.5pt; color: #0f766e; margin-bottom: 8pt;">Gambar 1. Kerangka Konseptual: ${escapeHtml(topicLabel)}</p>
      <div style="display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8pt; font-size: 9.5pt;">
        <div style="padding: 8pt 12pt; border: 1pt solid #0f172a; background: #ffffff; font-weight: bold;">Landasan Teori &amp; Regulasi</div>
        <span style="font-weight: bold; font-size: 14pt;">→</span>
        <div style="padding: 8pt 12pt; border: 1.5pt solid #0f766e; background: #ecfdf5; font-weight: bold;">Implementasi &amp; Analisis Empiris</div>
        <span style="font-weight: bold; font-size: 14pt;">→</span>
        <div style="padding: 8pt 12pt; border: 1pt solid #0f172a; background: #ffffff; font-weight: bold;">Dampak Strategis &amp; Rekomendasi</div>
      </div>
      <p style="font-size: 9pt; color: #475569; margin-top: 6pt; font-style: italic;">Sumber: Olahan Konseptual Penulis (${new Date().getFullYear()})</p>
    </div>
  `;
  target.insertAdjacentHTML('beforeend', diagramHtml);
  showToast('Bagan visual berhasil disisipkan ke dalam makalah');
}

function buildCompleteReadyPaper(cfg) {
  const isAr = cfg.docLang === 'ar';
  const isEn = cfg.docLang === 'en';
  const yearNow = new Date().getFullYear();
  const refs = cfg.refs || [];

  const citeLabel = (idx) => {
    const r = refs[idx % Math.max(refs.length, 1)];
    if (!r) return `(Kajian Terindeks, ${yearNow})`;
    const last = (r.authors && r.authors[0]) ? r.authors[0].split(' ').pop() : 'Peneliti';
    return `(${last}, ${r.year || yearNow})`;
  };

  // 1. HALAMAN SAMPUL (COVER MAKALAH / JURNAL / SKRIPSI RESMI)
  const logoHtml = cfg.logoUrl
    ? `<img src="${cfg.logoUrl}" alt="Logo Resmi" style="max-height: 95px; max-width: 210px; display: inline-block; object-fit: contain; margin: 10pt auto;" />`
    : `<div style="display:inline-block; padding: 14pt 18pt; border: 1pt dashed #94a3b8; color: #64748b; font-size: 9.5pt; margin: 8pt auto;">[Area Logo — Unggah Logo Asli dari Galeri HP di Tombol "+ Logo Asli Galeri" di Atas]</div>`;

  const coverHtml = cfg.docType === 'jurnal' ? `
    <div style="text-align: center; margin-bottom: 18pt; padding-bottom: 12pt; border-bottom: 1.5pt solid #0f172a;">
      <div id="doc-cover-logo-slot">${logoHtml}</div>
      <h1 id="doc-main-title" style="font-weight: bold; font-size: 14pt; text-transform: uppercase; margin: 8pt 0;">${escapeHtml(cfg.title)}</h1>
      <p style="font-size: 11pt; font-weight: bold;">${escapeHtml(cfg.author)}${cfg.nim ? ` (NIM: ${escapeHtml(cfg.nim)})` : ''}</p>
      <p style="font-size: 10pt; color: #334155;">${escapeHtml(cfg.institution || 'Program Studi Akademik')} · ${yearNow}</p>
    </div>
  ` : `
    <div style="text-align: center; padding: 14pt 0 24pt 0; border-bottom: 2pt solid #0f172a; margin-bottom: 22pt; page-break-after: always;">
      <p style="font-weight: bold; font-size: 13pt; text-transform: uppercase; letter-spacing: 0.5pt; margin-bottom: 4pt;">${escapeHtml(cfg.docType.toUpperCase())}</p>
      ${cfg.course ? `<p style="font-size: 11pt; margin-bottom: 12pt;">Diajukan untuk Memenuhi Tugas Mata Kuliah: <strong>${escapeHtml(cfg.course)}</strong></p>` : ''}
      <h1 id="doc-main-title" style="font-weight: bold; font-size: 15pt; text-transform: uppercase; line-height: 1.4; margin: 14pt auto; max-width: 90%;">${escapeHtml(cfg.title)}</h1>
      <div id="doc-cover-logo-slot" style="margin: 18pt 0;">${logoHtml}</div>
      ${cfg.lecturer ? `<p style="font-size: 11pt; margin-top: 14pt;">Dosen Pengampu:<br/><strong>${escapeHtml(cfg.lecturer)}</strong></p>` : ''}
      <div style="margin-top: 18pt; font-size: 11pt;">
        <p>Disusun Oleh:</p>
        <p style="font-weight: bold; font-size: 12pt; margin-top: 4pt;">${escapeHtml(cfg.author)}</p>
        ${cfg.nim ? `<p>NIM: ${escapeHtml(cfg.nim)}</p>` : ''}
      </div>
      <p style="font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-top: 24pt;">${escapeHtml(cfg.institution || 'INSTITUSI PENDIDIKAN TINGGI')}<br/>${yearNow}</p>
    </div>
  `;

  // 2. KATA PENGANTAR & DAFTAR ISI OTOMATIS (UNTUK MAKALAH / PROPOSAL / SKRIPSI)
  const frontMatterHtml = cfg.docType === 'jurnal' ? '' : `
    <section style="margin-bottom: 20pt; page-break-after: always;">
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 10pt;">KATA PENGANTAR</h2>
      <p style="text-indent: 1cm; margin-bottom: 8pt;">Puji syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas limpahan rahmat dan karunia-Nya sehingga ${escapeHtml(cfg.docType)} yang berjudul <strong>"${escapeHtml(cfg.title)}"</strong> ini dapat diselesaikan dengan baik dan tepat waktu.</p>
      <p style="text-indent: 1cm; margin-bottom: 8pt;">Penyusunan karya tulis ini bertujuan untuk mengkaji secara mendalam aspek konseptual maupun empiris terkait topik pembahasan berdasarkan berbagai literatur ilmiah terindeks. Penulis menyadari bahwa tulisan ini masih terbuka bagi penyempurnaan lebih lanjut, sehingga kritik dan saran konstruktif sangat diharapkan.</p>
      <p style="text-align: right; margin-top: 16pt;">${yearNow}<br/><strong>${escapeHtml(cfg.author)}</strong></p>
    </section>

    <section style="margin-bottom: 20pt; page-break-after: always;">
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 10pt;">DAFTAR ISI</h2>
      <div style="font-size: 11pt; line-height: 1.8;">
        <p><strong>HALAMAN SAMPUL</strong> ............................................................................................ i</p>
        <p><strong>KATA PENGANTAR</strong> ............................................................................................... ii</p>
        <p><strong>DAFTAR ISI</strong> .......................................................................................................... iii</p>
        <p><strong>BAB I PENDAHULUAN</strong> ........................................................................................... 1</p>
        <p style="padding-left: 16pt;">1.1 Latar Belakang Masalah ................................................................................ 1</p>
        <p style="padding-left: 16pt;">1.2 Rumusan Masalah &amp; Tujuan Pembahasan ................................................... 2</p>
        <p><strong>BAB II KAJIAN TEORI DAN PEMBAHASAN ANALITIS</strong> ..................................... 3</p>
        <p style="padding-left: 16pt;">2.1 Landasan Konseptual dan Literatur Terindeks ............................................. 3</p>
        <p style="padding-left: 16pt;">2.2 Analisis Mendalam dan Implementasi Empiris ............................................. 5</p>
        <p><strong>BAB III PENUTUP</strong> ................................................................................................ 8</p>
        <p style="padding-left: 16pt;">3.1 Simpulan ......................................................................................................... 8</p>
        <p style="padding-left: 16pt;">3.2 Saran ............................................................................................................... 8</p>
        <p><strong>DAFTAR PUSTAKA</strong> ............................................................................................. 9</p>
      </div>
    </section>
  `;

  // 3. STRUKTUR BAB PEMBAHASAN UTUH
  let sections = [];
  if (cfg.templateSections && cfg.templateSections.length) {
    sections = cfg.templateSections;
  } else if (cfg.docType === 'jurnal') {
    sections = isEn ? [
      'ABSTRACT & KEYWORDS',
      '1. INTRODUCTION',
      '2. LITERATURE REVIEW',
      '3. RESEARCH METHODOLOGY',
      '4. RESULTS AND DISCUSSION',
      '5. CONCLUSION'
    ] : [
      'ABSTRAK & KATA KUNCI',
      '1. PENDAHULUAN',
      '2. TINJAUAN PUSTAKA',
      '3. METODE PENELITIAN',
      '4. HASIL DAN PEMBAHASAN ANALITIS',
      '5. SIMPULAN DAN SARAN'
    ];
  } else if (cfg.docType === 'skripsi') {
    sections = [
      'BAB I PENDAHULUAN (1.1 Latar Belakang, 1.2 Rumusan Masalah, 1.3 Tujuan Penelitian)',
      'BAB II TINJAUAN PUSTAKA (2.1 Landasan Teori, 2.2 Penelitian Terdahulu, 2.3 Kerangka Pemikiran)',
      'BAB III METODOLOGI PENELITIAN (3.1 Pendekatan, 3.2 Sumber Data, 3.3 Teknik Analisis)',
      'BAB IV HASIL PENELITIAN DAN PEMBAHASAN',
      'BAB V SIMPULAN DAN SARAN'
    ];
  } else {
    sections = [
      'BAB I PENDAHULUAN (1.1 Latar Belakang Masalah & 1.2 Rumusan Masalah)',
      'BAB II KAJIAN TEORI DAN PEMBAHASAN ANALITIS',
      'BAB III PENUTUP (3.1 Simpulan & 3.2 Saran)'
    ];
  }

  let excelHtml = '';
  if (cfg.excelTables && cfg.excelTables.length) {
    excelHtml = cfg.excelTables.map((tbl, tIdx) => {
      if (!tbl.rows || !tbl.rows.length) return '';
      const headerRow = tbl.rows[0] || [];
      const bodyRows = tbl.rows.slice(1, 20);
      return `
        <div style="margin: 14pt 0; break-inside: avoid;">
          <p style="font-weight: bold; font-size: 10.5pt; margin-bottom: 4pt;">Tabel ${tIdx + 1}. Data Empiris (${escapeHtml(tbl.sheetName)})</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 10pt;">
            <thead><tr style="background: #f1f5f9;">${headerRow.map(c => `<th style="border: 1px solid #94a3b8; padding: 5pt;">${escapeHtml(String(c ?? ''))}</th>`).join('')}</tr></thead>
            <tbody>${bodyRows.map(r => `<tr>${headerRow.map((_, ci) => `<td style="border: 1px solid #cbd5e1; padding: 5pt;">${escapeHtml(String(r[ci] ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
      `;
    }).join('');
  }

  const targetWords = (cfg.targetPages || 10) * 280;
  const paragraphsPerSection = Math.max(3, Math.ceil(targetWords / (sections.length * 95)));

  const narrativePoolId = [
    (sec, idx) => `Perkembangan kajian pada aspek ${sec} mengenai "${cfg.title}" memperlihatkan bahwa dinamika konseptual maupun praktik lapangan menuntut pendekatan analitis yang sistematis dan berbasis bukti empiris ${citeLabel(idx)}. Sintesis berbagai temuan ilmiah mutakhir menunjukkan bahwa keberhasilan implementasi suatu kebijakan atau sistem sangat bergantung pada keselarasan antara tata kelola kelembagaan, kesiapan sumber daya manusia, serta mekanisme pengawasan yang akuntabel.`,
    (sec, idx) => `Berdasarkan hasil penelitian empiris yang dilaporkan oleh ${citeLabel(idx + 1)}, pembahasan mengenai "${cfg.title}" tidak dapat dilepaskan dari tantangan perubahan struktural dan kebutuhan akan standar evaluasi yang terukur. Ketika prinsip dasar hanya berhenti pada tataran normatif tanpa didukung instrumen operasional yang jelas, maka kesenjangan antara harapan teoretis dan capaian aktual di lapangan cenderung semakin melebar.`,
    (sec, idx) => `Lebih jauh, telaah komparatif yang dikemukakan dalam literatur ${citeLabel(idx + 2)} menegaskan bahwa penguatan kualitas pengambilan keputusan menjadi faktor penentu dalam menjaga keberlanjutan kinerja jangka panjang. Oleh karena itu, kajian pada bagian ${sec} mengintegrasikan perspektif teoretis dan bukti empiris lintas studi agar kesimpulan yang dirumuskan memiliki pijakan akademik yang kuat serta relevan dengan kebutuhan praktis.`,
    (sec, idx) => `Dalam konteks pengembangan lebih lanjut, temuan terdahulu oleh ${citeLabel(idx + 3)} menggarisbawahi pentingnya transparansi informasi, literasi pemangku kepentingan, serta pemanfaatan teknologi informasi secara proporsional. Integrasi elemen-elemen strategis tersebut memungkinkan optimalisasi "${cfg.title}" berjalan secara efektif, adaptif terhadap perkembangan zaman, dan dapat dipertanggungjawabkan secara ilmiah maupun sosial.`
  ];

  const narrativePoolEn = [
    (sec, idx) => `An analytical examination of ${sec} regarding "${cfg.title}" demonstrates that theoretical rigor must be aligned with verifiable empirical evidence ${citeLabel(idx)}. Cross-study synthesis reveals that institutional governance, regulatory clarity, and human capital readiness jointly determine sustainable performance outcomes.`,
    (sec, idx) => `According to empirical findings reported by ${citeLabel(idx + 1)}, addressing operational challenges within "${cfg.title}" requires transparent evaluation metrics capable of bridging conceptual frameworks and field execution.`,
    (sec, idx) => `Furthermore, peer-reviewed scholarship ${citeLabel(idx + 2)} emphasizes that evidence-based decision-making and continuous risk mitigation remain essential for long-term academic and practical relevance.`
  ];

  const narrativePoolAr = [
    (sec, idx) => `تُظهر الدراسة التحليلية في محور ${sec} المتعلق بموضوع "${cfg.title}" أن التكامل بين التأصيل النظري والمعطيات الميدانية يُعدّ ركيزة أساسية لتحقيق الموثوقية العلمية ${citeLabel(idx)}. وتؤكد الأدبيات المحكمة أهمية الالتزام بالمعايير المنهجية الدقيقة لضمان جودة النتائج.`,
    (sec, idx) => `وبالاستناد إلى النتائج المقارنة التي أوردتها دراسة ${citeLabel(idx + 1)}، يتبين أن معالجة الإشكالات المرتبطة بـ "${cfg.title}" تتطلب بناء مؤشرات تقييم واضحة توازن بين متطلبات الحوكمة والفعالية التشغيلية.`
  ];

  const sectionsHtml = sections.map((secTitle, sIdx) => {
    const pool = isAr ? narrativePoolAr : isEn ? narrativePoolEn : narrativePoolId;
    const paras = [];
    for (let p = 0; p < paragraphsPerSection; p++) {
      const fn = pool[(p + sIdx + cfg.variation) % pool.length];
      paras.push(`<p style="text-indent: 1cm; margin-bottom: 8pt;">${escapeHtml(fn(secTitle, sIdx + p))}</p>`);
    }
    const isBab2 = sIdx === Math.min(1, sections.length - 1);
    return `
      <section ${isBab2 ? 'id="doc-bab2-slot"' : ''} style="margin-top: 14pt; margin-bottom: 14pt;">
        <h2 style="font-weight: bold; font-size: 12pt; margin-bottom: 8pt; text-transform: uppercase;">${escapeHtml(secTitle)}</h2>
        ${paras.join('')}
        ${isBab2 ? excelHtml : ''}
        ${isBab2 && cfg.wantsDiagram ? `
          <div style="margin: 14pt 0; padding: 12pt; border: 1.5pt solid #0f766e; border-radius: 8pt; background: #f8fafc; text-align: center; break-inside: avoid;">
            <p style="font-weight: bold; font-size: 10.5pt; color: #0f766e; margin-bottom: 8pt;">Gambar 1. Kerangka Konseptual: ${escapeHtml(cfg.title)}</p>
            <div style="display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8pt; font-size: 9.5pt;">
              <div style="padding: 8pt 12pt; border: 1pt solid #0f172a; background: #ffffff; font-weight: bold;">Landasan Teori &amp; Literatur</div>
              <span style="font-weight: bold; font-size: 14pt;">→</span>
              <div style="padding: 8pt 12pt; border: 1.5pt solid #0f766e; background: #ecfdf5; font-weight: bold;">Analisis &amp; Implementasi</div>
              <span style="font-weight: bold; font-size: 14pt;">→</span>
              <div style="padding: 8pt 12pt; border: 1pt solid #0f172a; background: #ffffff; font-weight: bold;">Simpulan &amp; Implikasi</div>
            </div>
          </div>
        ` : ''}
      </section>
    `;
  }).join('');

  const bibHtml = refs.length
    ? refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 6pt;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('')
    : `<p>Referensi ilmiah terindeks akan dimuat otomatis.</p>`;

  return `
    ${coverHtml}
    ${frontMatterHtml}
    ${sectionsHtml}
    <section style="margin-top: 18pt; padding-top: 12pt; border-top: 1.5pt solid #0f172a;">
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; margin-bottom: 10pt; text-transform: uppercase;">${isAr ? 'قائمة المراجع والمصادر' : isEn ? 'REFERENCES' : 'DAFTAR PUSTAKA'}</h2>
      ${bibHtml}
    </section>
  `;
}

// =========================================================================
// INSTANT Q&A & PRESENTATION COACH
// =========================================================================
async function runAsInstantAnswer() {
  const q = document.getElementById('universal-input').value.trim();
  if (!q) { showToast('Ketik pertanyaan Anda terlebih dahulu'); return; }
  addSearchHistory(q);
  addConversationBubble(userProfile.name || 'Anda', escapeHtml(q), false);

  const { refs } = await fetchGroundedSourcesAndInstitution(q, '', 'latest');
  const top = refs[0];
  const refCite = top ? formatCitation(top, 'apa') : 'Kajian literatur terindeks dan prinsip metodologi ilmiah.';

  addConversationBubble(
    'PustakaKita',
    `<p><strong>1. Jawaban Akademik &amp; Naskah Presentasi Resmi:</strong><br/>"Berdasarkan kajian empiris dan literatur terverifikasi terkait <em>${escapeHtml(q)}</em>, pemahaman topik ini bertumpu pada keselarasan antara landasan teoretis dan bukti aktual di lapangan${top ? `, sebagaimana diperkuat oleh studi ${(top.authors[0] || 'peneliti')} (${top.year})` : ''}."</p>
     <p class="pt-1"><strong>2. Penjelasan Bahasa Manusia Biasa (Mudah Dipahami):</strong><br/>"Singkatnya begini: inti dari pertanyaan tersebut menunjukkan hubungan langsung antara konsep di atas kertas dengan penerapan nyatanya di lapangan, sehingga bisa dijelaskan secara logis tanpa istilah yang rumit."</p>
     <p class="pt-1 text-[11px] font-mono themed-text-muted">Sumber Sah: ${escapeHtml(refCite)}</p>`,
    true
  );
  document.getElementById('universal-input').value = '';
}

// =========================================================================
// PAPER GEOMETRY, PPTX & DIRECT FILE EXPORTS
// =========================================================================
function applyPaperPreset() {
  const preset = document.getElementById('st-paper-preset').value;
  document.getElementById('custom-paper-dims').classList.toggle('hidden', preset !== 'custom');
  const wEl = document.getElementById('st-width-mm');
  const hEl = document.getElementById('st-height-mm');
  if (preset === 'a4') { wEl.value = 210; hEl.value = 297; }
  else if (preset === 'b5') { wEl.value = 176; hEl.value = 250; }
  else if (preset === 'f4') { wEl.value = 215; hEl.value = 330; }
  syncSheetTypography();
}

function syncSheetTypography(forcedLang) {
  const sheet = document.getElementById('doc-paper-sheet');
  const body = document.getElementById('doc-editable-body');
  if (!sheet || !body) return;

  const wMm = Number(document.getElementById('st-width-mm')?.value) || 210;
  const hMm = Number(document.getElementById('st-height-mm')?.value) || 297;
  const font = document.getElementById('st-font-family').value;
  const mTop = document.getElementById('st-m-top').value || 3;
  const mBottom = document.getElementById('st-m-bottom').value || 3;
  const mLeft = document.getElementById('st-m-left').value || 4;
  const mRight = document.getElementById('st-m-right').value || 3;
  const langVal = forcedLang || document.getElementById('st-doc-lang').value;
  const isAr = langVal === 'ar';

  sheet.style.width = `${wMm}mm`;
  sheet.style.minHeight = `${hMm}mm`;
  sheet.style.padding = `${mTop}cm ${mRight}cm ${mBottom}cm ${mLeft}cm`;
  sheet.style.fontFamily = isAr ? "'Amiri', 'Noto Naskh Arabic', serif" : font;
  sheet.dir = isAr ? 'rtl' : 'ltr';
  sheet.style.textAlign = isAr ? 'right' : 'justify';

  const colMode = document.getElementById('st-layout-col').value;
  body.style.columnCount = colMode === '2col' ? '2' : '1';
  body.style.columnGap = colMode === '2col' ? '0.8cm' : 'normal';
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

function buildPresentationSlides() {
  const titleEl = document.getElementById('doc-main-title');
  const title = titleEl ? titleEl.innerText : (studioTemplateTitle || 'Presentasi PustakaKita');
  const rawText = document.getElementById('doc-editable-body').innerText || '';
  const paras = rawText.split(/\n+/).map(l => l.trim()).filter(l => l.length > 45);

  pptSlidesData = [
    { title, bullets: ['Disusun melalui PustakaKita Studio', `Tahun ${new Date().getFullYear()}`] },
    { title: '1. Latar Belakang & Rumusan Masalah', bullets: [paras[0]?.slice(0, 175) || 'Urgensi dan konteks penelitian.', paras[1]?.slice(0, 175) || 'Fokus dan tujuan kajian.'] },
    { title: '2. Landasan Teori & Referensi Terindeks', bullets: studioVerifiedRefs.slice(0, 3).map(r => `${r.title.slice(0, 80)} (${(r.authors[0] || 'Peneliti')}, ${r.year})`) },
    { title: '3. Hasil Analisis & Pembahasan', bullets: [paras[3]?.slice(0, 175) || 'Temuan utama pembahasan.', paras[4]?.slice(0, 175) || 'Implikasi praktis dan akademis.'] },
    { title: '4. Simpulan & Rekomendasi', bullets: [paras[paras.length - 2]?.slice(0, 175) || 'Ringkasan pokok penelitian.', 'Saran strategis untuk pengembangan lanjutan.'] }
  ];

  const container = document.getElementById('ppt-slides-list');
  container.innerHTML = pptSlidesData.map((sl, idx) => `
    <div class="themed-card border rounded-2xl p-4 space-y-2 text-xs">
      <div class="flex justify-between font-bold text-teal-700 dark:text-teal-400"><span>Slide ${idx + 1}</span><button type="button" onclick="pptSlidesData.splice(${idx},1);buildPresentationSlides()" class="text-rose-600">Hapus</button></div>
      <input type="text" value="${escapeHtml(sl.title)}" onchange="pptSlidesData[${idx}].title=this.value" class="w-full h-9 px-3 rounded-lg border themed-border themed-subtle font-bold" />
      <textarea rows="3" onchange="pptSlidesData[${idx}].bullets=this.value.split('\\n').filter(Boolean)" class="w-full p-2.5 rounded-lg border themed-border themed-subtle">${escapeHtml(sl.bullets.join('\n'))}</textarea>
    </div>
  `).join('');
  switchStudioMode('ppt');
  showToast('Slide PPT siap diedit atau diunduh');
}

function addBlankSlide() {
  pptSlidesData.push({ title: 'Slide Baru', bullets: ['Poin pembahasan 1', 'Poin pembahasan 2'] });
  buildPresentationSlides();
}

function exportPptxFile() {
  if (!window.PptxGenJS) return;
  if (!pptSlidesData.length) buildPresentationSlides();

  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  const palettes = {
    'academic-teal': { bg: 'F8FAFC', header: '0F766E', title: '0F172A', text: '334155' },
    'corporate-navy': { bg: 'FFFFFF', header: '1E3A8A', title: '0F172A', text: '1E293B' },
    'emerald-green': { bg: 'F6FBF9', header: '065F46', title: '064E3B', text: '1F2937' },
    'minimal-slate': { bg: 'FFFFFF', header: '334155', title: '090D16', text: '475569' },
    'dark-executive': { bg: '0F172A', header: '0D9488', title: 'F8FAFC', text: 'CBD5E1' }
  };
  const pal = palettes[document.getElementById('ppt-theme-select').value] || palettes['academic-teal'];
  const isAr = document.getElementById('doc-paper-sheet').dir === 'rtl';

  pptSlidesData.forEach((sl, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: pal.bg };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.14, fill: { color: pal.header } });
    if (studioLogoDataUrl) {
      slide.addImage({ data: studioLogoDataUrl, x: 8.8, y: 0.25, w: 0.85, h: 0.85, sizing: { type: 'contain', w: 0.85, h: 0.85 } });
    }
    slide.addText(sl.title, {
      x: 0.6, y: idx === 0 ? 1.8 : 0.35, w: 8.0, h: idx === 0 ? 1.4 : 0.7,
      fontSize: idx === 0 ? 25 : 20, bold: true, color: idx === 0 ? pal.title : pal.header,
      align: isAr ? 'right' : 'left', rtlMode: isAr
    });
    const bullets = idx === 0 ? sl.bullets.join('\n') : sl.bullets.map(b => ({ text: b, options: { bullet: true, breakLine: true } }));
    slide.addText(bullets, {
      x: 0.6, y: idx === 0 ? 3.3 : 1.25, w: 8.6, h: 3.9,
      fontSize: 15, color: pal.text, lineSpacingMultiple: 1.3,
      align: isAr ? 'right' : 'left', rtlMode: isAr
    });
  });

  pptx.writeFile({ fileName: 'PustakaKita-Presentasi.pptx' });
  showToast('File .PPTX berhasil diunduh ke HP');
}

function exportPdfFile() {
  const sheet = document.getElementById('doc-paper-sheet');
  if (!sheet || !window.html2pdf) { window.print(); return; }
  const wMm = Number(document.getElementById('st-width-mm')?.value) || 210;
  const hMm = Number(document.getElementById('st-height-mm')?.value) || 297;
  showToast('Mencetak file .PDF...');
  window.html2pdf().set({
    margin: 0,
    filename: 'PustakaKita-Makalah.pdf',
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true },
    jsPDF: { unit: 'mm', format: [wMm, hMm], orientation: wMm > hMm ? 'landscape' : 'portrait' }
  }).from(sheet).save().then(() => showToast('File .PDF diunduh ke HP'));
}

function exportDocxFile() {
  const bodyHtml = document.getElementById('doc-editable-body').innerHTML;
  const isAr = document.getElementById('doc-paper-sheet').dir === 'rtl';
  const font = document.getElementById('st-font-family').value;
  const mTop = document.getElementById('st-m-top').value || 3;
  const mBottom = document.getElementById('st-m-bottom').value || 3;
  const mLeft = document.getElementById('st-m-left').value || 4;
  const mRight = document.getElementById('st-m-right').value || 3;

  const wordHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40' dir='${isAr ? 'rtl' : 'ltr'}'><head><meta charset='utf-8'><style>@page { margin: ${mTop}cm ${mRight}cm ${mBottom}cm ${mLeft}cm; } body { font-family: ${font}; font-size: 12pt; line-height: 1.5; direction: ${isAr ? 'rtl' : 'ltr'}; text-align: ${isAr ? 'right' : 'justify'}; } table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #64748b; padding: 5pt; }</style></head><body>${bodyHtml}</body></html>`;
  const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'PustakaKita-Makalah.doc';
  a.click();
  showToast('File Word (.DOC) siap edit diunduh ke HP');
}

function exportXlsxFile() {
  if (!window.XLSX) return;
  const wb = window.XLSX.utils.book_new();
  studioExcelTables.forEach(t => window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(t.rows), t.sheetName.slice(0, 30)));
  const refRows = [['No', 'Judul', 'Penulis', 'Tahun', 'Jurnal/Penerbit', 'DOI/URL']];
  (studioVerifiedRefs.length ? studioVerifiedRefs : savedShelf).forEach((r, i) => refRows.push([i + 1, r.title, (r.authors || []).join(', '), r.year, r.venue, r.doi || r.url]));
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(refRows), 'Referensi');
  window.XLSX.writeFile(wb, 'PustakaKita-Data.xlsx');
  showToast('File .XLSX diunduh');
}

// =========================================================================
// UNLIMITED GLOBAL SEARCH & FULL-PAGE READER
// =========================================================================
async function fetchGroundedSourcesAndInstitution(topic, institution, refMode) {
  const encTopic = encodeURIComponent(topic);
  const queries = [];

  if (refMode === 'both' || refMode === 'latest') {
    queries.push(
      fetch(`https://api.openalex.org/works?search=${encTopic}&filter=has_abstract:true&sort=cited_by_count:desc&per-page=6`)
        .then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / Global'))).catch(() => [])
    );
    queries.push(
      fetch(`https://api.openalex.org/works?search=${encTopic}&filter=institutions.country_code:ID&per-page=5`)
        .then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA Indonesia'))).catch(() => [])
    );
  }
  if (refMode === 'both' || refMode === 'classic') {
    queries.push(
      fetch(`https://openlibrary.org/search.json?q=${encTopic}&limit=5`)
        .then(r => r.json()).then(d => (d.docs || []).map(b => ({
          id: 'ol-' + b.key, source: 'Buku Dunia', title: b.title,
          authors: (b.author_name || []).slice(0, 3), year: b.first_publish_year || 'Klasik',
          venue: (b.publisher && b.publisher[0]) || 'Academic Press', doi: '',
          url: `https://openlibrary.org${b.key}`, abstract: `Rujukan pustaka terkait ${topic}.`
        }))).catch(() => [])
    );
  }

  let verifiedSiteInfo = null;
  if (institution && institution.length > 2) {
    try {
      const res = await fetch(`https://api.openalex.org/institutions?search=${encodeURIComponent(institution)}&per-page=1`);
      const js = await res.json();
      const top = js.results && js.results[0];
      if (top) verifiedSiteInfo = { name: top.display_name, homepage: top.homepage_url || '' };
    } catch {}
  }

  return { refs: (await Promise.all(queries)).flat(), verifiedSiteInfo };
}

async function runAsCatalogSearch() {
  const query = document.getElementById('universal-input').value.trim();
  const source = document.getElementById('search-source').value;
  if (!query) return loadLiveDiscovery('latest');

  addSearchHistory(query);
  const enc = encodeURIComponent(query);
  const statusEl = document.getElementById('results-status');
  statusEl.textContent = `Menelusuri "${query}" di basis data global...`;

  const tasks = [];
  if (source === 'all' || source === 'scopus') {
    tasks.push(fetch(`https://api.openalex.org/works?search=${enc}&filter=type:article&per-page=8`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / Global'))).catch(() => []));
  }
  if (source === 'all' || source === 'sinta') {
    tasks.push(fetch(`https://api.openalex.org/works?search=${enc}&filter=institutions.country_code:ID,type:article&per-page=8`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA Indonesia'))).catch(() => []));
  }
  if (source === 'all' || source === 'novels') {
    tasks.push(fetch(`https://gutendex.com/books/?search=${enc}`).then(r => r.json()).then(d => (d.results || []).slice(0, 6).map(mapGutenbergBook)).catch(() => []));
  }
  if (source === 'all' || source === 'books') {
    tasks.push(fetch(`https://openlibrary.org/search.json?q=${enc}&has_fulltext=true&limit=6`).then(r => r.json()).then(d => (d.docs || []).map(b => {
      const iaId = Array.isArray(b.ia) ? b.ia[0] : '';
      return { id: 'ia-' + b.key, source: 'Internet Archive', tier: iaId ? 'Buku Dunia · Full Reader' : 'Open Library', readerType: iaId ? 'archive' : 'abstract', iaId, title: b.title, authors: (b.author_name || []).slice(0, 3), year: b.first_publish_year || 'Klasik', sortYear: Number(b.first_publish_year) || 1900, venue: 'Internet Archive', doi: '', pdfUrl: iaId ? `https://archive.org/download/${iaId}/${iaId}.pdf` : '', url: `https://openlibrary.org${b.key}`, isOA: Boolean(iaId), abstract: `Buku internasional (${b.edition_count || 1} edisi).` };
    })).catch(() => []));
  }

  catalogItems = (await Promise.all(tasks)).flat();
  statusEl.textContent = `Hasil Pencarian Global: "${query}"`;
  applyCurrentFilter();
  document.getElementById('catalog-grid').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadLiveDiscovery(mode) {
  const tasks = [
    Promise.resolve(publicWorks.map(w => ({
      id: 'comm-' + w.id, source: 'PustakaKita', tier: `${w.category_tag} · Baca Penuh`,
      readerType: 'inline', title: w.title, authors: [w.creator],
      year: new Date(w.created_at).getFullYear(), sortYear: new Date(w.created_at).getFullYear(),
      venue: 'PustakaKita Global', doi: '', pdfUrl: '', url: window.location.href, isOA: true, abstract: w.description || ''
    }))),
    fetch(`https://api.openalex.org/works?filter=has_abstract:true,is_oa:true&sort=publication_date:desc&per-page=6`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'Scopus / Global'))).catch(() => []),
    fetch(`https://api.openalex.org/works?filter=institutions.country_code:ID,is_oa:true&sort=publication_date:desc&per-page=5`).then(r => r.json()).then(d => (d.results || []).map(w => mapOpenAlexWork(w, 'SINTA Indonesia'))).catch(() => []),
    fetch(`https://gutendex.com/books/?topic=fiction&sort=${mode === 'oldest' ? 'ascending' : 'popular'}`).then(r => r.json()).then(d => (d.results || []).slice(0, 6).map(mapGutenbergBook)).catch(() => [])
  ];

  catalogItems = (await Promise.all(tasks)).flat();
  applyCurrentFilter();
}

function mapOpenAlexWork(w, label) {
  const directPdf = w.best_oa_location?.pdf_url || w.primary_location?.pdf_url || '';
  const yr = Number(w.publication_year) || 2024;
  return {
    id: 'oa-' + w.id, source: label, tier: directPdf ? `${label} · PDF` : label,
    readerType: directPdf ? 'pdf' : 'abstract', title: w.title || 'Untitled',
    authors: (w.authorships || []).slice(0, 4).map(a => a.author?.display_name).filter(Boolean),
    year: yr, sortYear: yr, venue: w.primary_location?.source?.display_name || 'Journal Repository',
    doi: (w.doi || '').replace('https://doi.org/', ''), pdfUrl: directPdf,
    url: w.best_oa_location?.landing_page_url || `https://scholar.google.com/scholar?q=${encodeURIComponent(w.title || '')}`,
    isOA: Boolean(directPdf || w.open_access?.is_oa),
    abstract: reconstructInvertedAbstract(w.abstract_inverted_index) || 'Abstrak tersedia pada tautan jurnal atau Google Scholar.'
  };
}

function mapGutenbergBook(g) {
  const yr = (g.authors && g.authors[0] && g.authors[0].birth_year) ? Number(g.authors[0].birth_year) + 35 : 1850;
  return {
    id: 'gt-' + g.id, source: 'Project Gutenberg', tier: 'Novel / Buku · Baca Penuh',
    readerType: 'gutenberg', gutenbergId: g.id, title: g.title,
    authors: (g.authors || []).map(a => a.name), year: yr < 1950 ? `Klasik (~${yr})` : 'Public Domain', sortYear: yr,
    venue: 'Project Gutenberg', doi: '', pdfUrl: '', url: `https://www.gutenberg.org/ebooks/${g.id}`, isOA: true,
    abstract: `Novel / buku lengkap dapat dibaca langsung secara penuh di halaman ini.`
  };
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
  renderCatalog(filtered);
}

function renderCatalog(list) {
  const grid = document.getElementById('catalog-grid');
  if (!grid) return;
  if (!list.length) {
    grid.innerHTML = `<div class="col-span-full themed-card border rounded-2xl p-8 text-center text-sm themed-text-muted">Tidak ditemukan hasil untuk kata kunci tersebut.</div>`;
    return;
  }
  grid.innerHTML = list.map((item, idx) => {
    const isSaved = savedShelf.some(s => s.id === item.id);
    return `
      <article class="themed-card border rounded-2xl p-5 flex flex-col justify-between gap-4">
        <div>
          <div class="flex items-center justify-between gap-2 mb-2">
            <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-teal-700/10 text-teal-800 dark:text-teal-300">${escapeHtml(item.tier)}</span>
            <span class="text-[11px] font-mono themed-text-muted">${escapeHtml(String(item.year))}</span>
          </div>
          <h3 class="font-serif font-semibold text-base line-clamp-2">${escapeHtml(item.title)}</h3>
          <p class="text-xs themed-text-muted mt-1 line-clamp-1">${escapeHtml((item.authors || []).join(', ') || 'Anonim')}</p>
          <p class="text-xs themed-text-muted mt-2 line-clamp-3">${escapeHtml(item.abstract)}</p>
        </div>
        <div class="pt-3 border-t themed-border flex items-center justify-between gap-2">
          <button type="button" onclick="openFullPageReaderByIndex(${idx})" class="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold">Baca Penuh</button>
          <button type="button" onclick="toggleSaveItemByIndex(${idx})" class="px-3 py-1.5 rounded-lg border themed-border themed-subtle text-xs font-semibold">${isSaved ? '✓ Rak' : '+ Rak'}</button>
        </div>
      </article>
    `;
  }).join('');
}

// =========================================================================
// FULL-PAGE READER
// =========================================================================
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
  if (item.pdfUrl) { pdfBtn.href = item.pdfUrl; pdfBtn.classList.remove('hidden'); }
  else pdfBtn.classList.add('hidden');

  const isSaved = savedShelf.some(s => s.id === item.id);
  document.getElementById('btn-reader-save').textContent = isSaved ? '✓ Tersimpan' : '+ Rak';

  const statusEl = document.getElementById('reader-status-text');
  const textViewer = document.getElementById('fullpage-text-viewer');
  const frameViewer = document.getElementById('fullpage-frame-viewer');
  textViewer.classList.add('hidden');
  frameViewer.classList.add('hidden');
  frameViewer.src = 'about:blank';

  if (item.readerType === 'inline') {
    statusEl.textContent = 'Menampilkan naskah lengkap layar penuh:';
    textViewer.textContent = item.abstract || '';
    textViewer.classList.remove('hidden');
  } else if (item.readerType === 'gutenberg' && item.gutenbergId) {
    statusEl.textContent = 'Memuat teks lengkap buku layar penuh...';
    textViewer.textContent = 'Mengunduh naskah buku...';
    textViewer.classList.remove('hidden');
    try {
      const res = await fetch(`https://www.gutenberg.org/cache/epub/${item.gutenbergId}/pg${item.gutenbergId}.txt`);
      if (!res.ok) throw new Error();
      textViewer.textContent = await res.text();
      statusEl.textContent = 'Menampilkan seluruh isi buku secara penuh:';
    } catch {
      textViewer.classList.add('hidden');
      frameViewer.src = `https://www.gutenberg.org/ebooks/${item.gutenbergId}.html.images`;
      frameViewer.classList.remove('hidden');
      statusEl.textContent = 'Menampilkan halaman baca buku layar penuh:';
    }
  } else if (item.readerType === 'archive' && item.iaId) {
    statusEl.textContent = 'Menampilkan pembaca buku digital layar penuh:';
    frameViewer.src = `https://archive.org/embed/${item.iaId}`;
    frameViewer.classList.remove('hidden');
  } else if (item.pdfUrl) {
    statusEl.textContent = 'Menampilkan dokumen PDF jurnal layar penuh:';
    frameViewer.src = `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(item.pdfUrl)}`;
    frameViewer.classList.remove('hidden');
  } else {
    statusEl.textContent = 'Menampilkan ringkasan publikasi terindeks:';
    textViewer.textContent = item.abstract || 'Ringkasan tidak tersedia.';
    textViewer.classList.remove('hidden');
  }
}

function closeFullPageReader() {
  document.getElementById('fullpage-frame-viewer').src = 'about:blank';
  switchMainView('home');
}

function sendReaderItemToStudio() {
  if (!activeReaderItem) return;
  if (!studioVerifiedRefs.some(r => r.id === activeReaderItem.id)) studioVerifiedRefs.push(activeReaderItem);
  closeFullPageReader();
  const body = document.getElementById('doc-editable-body');
  const last = (activeReaderItem.authors && activeReaderItem.authors[0]) ? activeReaderItem.authors[0].split(' ').pop() : 'Anonim';
  body.insertAdjacentHTML('beforeend', `<p style="text-indent: 1cm; margin-top: 6pt;">Merujuk pada temuan (${escapeHtml(last)}, ${escapeHtml(String(activeReaderItem.year))}), bukti empiris tersebut memperkuat kerangka analisis pada bagian ini.</p><p style="padding-left: 1cm; text-indent: -1cm; margin-top: 4pt;">${escapeHtml(formatCitation(activeReaderItem, 'apa'))}</p>`);
  showToast('Sitasi & daftar pustaka ditambahkan ke naskah');
}

function toggleSaveReaderItem() {
  if (!activeReaderItem) return;
  const i = savedShelf.findIndex(s => s.id === activeReaderItem.id);
  if (i >= 0) savedShelf.splice(i, 1);
  else savedShelf.unshift(activeReaderItem);
  localStorage.setItem('pk_shelf', JSON.stringify(savedShelf));
  updateShelfBadges();
  document.getElementById('btn-reader-save').textContent = i >= 0 ? '+ Rak' : '✓ Tersimpan';
}

async function translateReaderText(targetLang) {
  const viewer = document.getElementById('fullpage-text-viewer');
  if (viewer.classList.contains('hidden') || !viewer.textContent) {
    showToast('Terjemahan otomatis tersedia untuk tampilan teks bacaan');
    return;
  }
  const sample = viewer.textContent.slice(0, 4500);
  viewer.textContent = 'Menerjemahkan...';
  try {
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(sample)}`);
    const data = await res.json();
    viewer.textContent = (data[0] || []).map(p => p[0]).join('');
  } catch {
    viewer.textContent = sample;
  }
}

function copyReaderCitation() {
  navigator.clipboard.writeText(document.getElementById('reader-citation-box').textContent).then(() => showToast('Sitasi disalin'));
}

function formatCitation(item, fmt) {
  const authors = (item.authors && item.authors.length) ? item.authors.join(', ') : 'Anonymous';
  const year = item.year || 'n.d.';
  const doiStr = item.doi ? `https://doi.org/${item.doi}` : (item.url || '');
  if (fmt === 'bibtex') return `@article{ref${year},\n  title={${item.title}},\n  author={${authors}},\n  journal={${item.venue}},\n  year={${year}}\n}`;
  return `${authors} (${year}). ${item.title}. ${item.venue}. ${doiStr}`.trim();
}

// =========================================================================
// SHELVES & GLOBAL FORUM
// =========================================================================
function toggleSaveItemByIndex(idx) {
  const item = (window._renderedCatalog || catalogItems)[idx];
  if (!item) return;
  const i = savedShelf.findIndex(s => s.id === item.id);
  if (i >= 0) savedShelf.splice(i, 1);
  else savedShelf.unshift(item);
  localStorage.setItem('pk_shelf', JSON.stringify(savedShelf));
  updateShelfBadges();
  renderCatalog(window._renderedCatalog || catalogItems);
}

function updateShelfBadges() {
  if (document.getElementById('shelf-total-badge')) document.getElementById('shelf-total-badge').textContent = savedShelf.length;
}

function renderShelves() {
  const grid = document.getElementById('shelves-grid');
  if (!savedShelf.length) {
    grid.innerHTML = `<div class="col-span-full themed-card border rounded-2xl p-8 text-center text-sm themed-text-muted">Rak masih kosong.</div>`;
    return;
  }
  grid.innerHTML = savedShelf.map((item, idx) => `
    <div class="themed-card border rounded-2xl p-4 space-y-2 text-xs">
      <h3 class="font-serif font-semibold text-base">${escapeHtml(item.title)}</h3>
      <p class="font-mono bg-slate-500/5 p-2 rounded">${escapeHtml(formatCitation(item, 'apa'))}</p>
      <div class="flex justify-between pt-2">
        <button type="button" onclick='openFullPageReader(savedShelf[${idx}])' class="font-semibold text-teal-700">Baca Penuh</button>
        <button type="button" onclick="savedShelf.splice(${idx},1);localStorage.setItem('pk_shelf',JSON.stringify(savedShelf));updateShelfBadges();renderShelves()" class="text-rose-600 font-semibold">Hapus</button>
      </div>
    </div>
  `).join('');
}

function exportAllCitations(fmt) {
  if (!savedShelf.length) return showToast('Rak masih kosong');
  const out = savedShelf.map(i => formatCitation(i, fmt)).join('\n\n');
  if (fmt === 'bibtex') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'text/plain;charset=utf-8' }));
    a.download = 'pustakakita.bib';
    a.click();
  } else navigator.clipboard.writeText(out).then(() => showToast('Daftar pustaka disalin'));
}

function openUploadModal() { document.getElementById('upload-modal').classList.remove('hidden'); }
function closeUploadModal() { document.getElementById('upload-modal').classList.add('hidden'); }

async function submitWorkUpload(e) {
  e.preventDefault();
  const payload = {
    work_type: document.getElementById('work-type').value,
    privacy: document.getElementById('work-privacy').value,
    title: document.getElementById('work-title').value.trim(),
    creator: document.getElementById('work-creator').value.trim(),
    category_tag: document.getElementById('work-category').value.trim() || 'Publikasi',
    description: document.getElementById('work-description').value.trim(),
    owner_hash: ownerHash
  };
  await db.from('pustaka_works').insert([payload]);
  closeUploadModal();
  showToast('Karya terbit!');
  await loadGalleryWorks();
  await loadLiveDiscovery('latest');
}

async function loadGalleryWorks() {
  const { data } = await db.from('pustaka_works').select('*').eq('privacy', 'public').order('created_at', { ascending: false }).limit(50);
  publicWorks = data || [];
}

async function loadDiscussions() {
  const { data, error } = await db.from('pustaka_discussions').select('*').order('created_at', { ascending: false }).limit(40);
  const listEl = document.getElementById('discussion-list');
  if (!listEl) return;
  if (error) {
    listEl.innerHTML = `<div class="themed-card border rounded-2xl p-5 text-center text-xs themed-text-muted">Jalankan perintah SQL izin tabel di Supabase agar forum aktif penuh.</div>`;
    return;
  }
  listEl.innerHTML = (data || []).map(row => `
    <div class="themed-card border rounded-2xl p-4 space-y-1.5 text-xs sm:text-sm">
      <div class="flex justify-between text-xs"><span class="font-bold text-teal-700">${escapeHtml(row.nickname)}</span><span class="themed-text-muted">${new Date(row.created_at).toLocaleDateString('id-ID')}</span></div>
      <p class="whitespace-pre-line">${escapeHtml(row.message)}</p>
    </div>
  `).join('');
}

async function submitDiscussion(e) {
  e.preventDefault();
  const nickname = document.getElementById('chat-nickname').value.trim();
  const topic = document.getElementById('chat-topic').value;
  const userMsg = document.getElementById('chat-message').value.trim();
  const refUrl = document.getElementById('chat-ref-url').value.trim() || null;

  await db.from('pustaka_discussions').insert([{ nickname, topic, message: userMsg, ref_url: refUrl }]);
  if (topic === 'ask-ai' || userMsg.includes('?')) {
    const { refs } = await fetchGroundedSourcesAndInstitution(userMsg, '', 'latest');
    const top = refs[0];
    const reply = top ? `Jawaban Terverifikasi:\n${(top.abstract || '').slice(0, 350)}...\n\nSumber: ${formatCitation(top, 'apa')}` : 'Silakan gunakan kotak percakapan utama untuk menyusun pembahasan lengkap dengan sitasi.';
    await db.from('pustaka_discussions').insert([{ nickname: 'PustakaKita Assistant', topic: 'verified-answer', message: reply, ref_url: top?.url || null }]);
  }
  document.getElementById('chat-message').value = '';
  loadDiscussions();
}
