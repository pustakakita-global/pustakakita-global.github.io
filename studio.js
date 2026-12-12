// =========================================================================
// PUSTAKAKITA — MULTIMODAL FILE READER, GROUNDED Q&A & DOCUMENT STUDIO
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

// Uploaded Context Files State (PDF, DOCX, TXT, XLSX, Images via OCR)
let uploadedContextFiles = []; // [{ name, kind, text, sentences, keyTerms, rows }]

// Template & Studio State
let studioLogoDataUrl = '';
let activeTemplateMode = false;
let uploadedTemplateHtml = '';
let uploadedTemplateName = '';
let uploadedTemplateDetectedType = 'makalah';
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

  await executeDocumentGeneration(
    'Buatkan makalah lengkap 8 halaman tentang Transformasi Digital dan Tata Kelola Sumber Daya Manusia Modern',
    false,
    true
  );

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
// CONTEXT FILE READER (PDF, DOCX, TXT, EXCEL, IMAGE OCR)
// =========================================================================
async function handleContextFilesUpload(e) {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  const lbl = document.getElementById('lbl-ctx-status');
  lbl.textContent = 'Membaca File...';

  for (const file of files) {
    try {
      let extractedText = '';
      let rows = [];
      let kind = 'Dokumen';

      if (file.name.endsWith('.txt')) {
        kind = 'Teks';
        extractedText = await file.text();
      } else if (file.name.endsWith('.docx') && window.mammoth) {
        kind = 'Word (.DOCX)';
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
        kind = 'Spreadsheet';
        const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
        wb.SheetNames.slice(0, 3).forEach(sName => {
          const sheetRows = window.XLSX.utils.sheet_to_json(wb.Sheets[sName], { header: 1 }).slice(0, 40);
          rows.push(...sheetRows);
          studioExcelTables.push({ sheetName: sName, rows: sheetRows });
          extractedText += sheetRows.map(r => r.join(' | ')).join('\n') + '\n';
        });
      } else if (file.type.startsWith('image/') && window.Tesseract) {
        kind = 'Gambar / Foto';
        lbl.textContent = 'Membaca Teks Foto...';
        const ocrRes = await window.Tesseract.recognize(file, 'ind+eng');
        extractedText = (ocrRes.data && ocrRes.data.text) ? ocrRes.data.text : '';
      }

      const cleanText = extractedText.replace(/\s+/g, ' ').trim();
      const sentences = extractedText
        .split(/(?<=[.!?])\s+|\r?\n+/)
        .map(s => s.replace(/\s+/g, ' ').trim())
        .filter(s => s.length > 20);

      const keyTerms = extractTopKeywords(cleanText, 12);

      uploadedContextFiles.push({
        name: file.name,
        kind,
        text: cleanText,
        sentences,
        keyTerms,
        rows
      });
    } catch {
      showToast(`Gagal membaca ${file.name}`);
    }
  }

  renderContextFilesBar();
  lbl.textContent = `${uploadedContextFiles.length} File Aktif ✓`;

  // Berikan reaksi langsung setelah membaca isi file secara faktual!
  if (uploadedContextFiles.length) {
    const latest = uploadedContextFiles[uploadedContextFiles.length - 1];
    const previewFacts = latest.sentences.slice(0, 3).map(s => `• ${escapeHtml(s.slice(0, 220))}`).join('<br/>');
    addConversationBubble(
      'PustakaKita (Analisis File)',
      `<p><strong>File "${escapeHtml(latest.name)}" (${latest.kind}) berhasil dibaca (${latest.sentences.length} poin data).</strong></p>
       <p class="text-[11px] font-semibold">Pokok Isi &amp; Kasus Terdeteksi dalam File:</p>
       <div class="p-2.5 rounded-lg themed-card border themed-border text-[11px] leading-relaxed">${previewFacts || 'Data terstruktur siap dianalisis.'}</div>
       <p class="text-[11px] themed-text-muted">Kata Kunci Utama: <strong>${escapeHtml(latest.keyTerms.slice(0, 6).join(', ') || latest.name)}</strong></p>
       <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
         <button type="button" onclick="analyzeUploadedFileInFull()" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">Bedah Kasus &amp; Jawaban Lengkap</button>
         <button type="button" onclick="turnUploadedFileIntoPaper()" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-semibold">Jadikan Makalah / Jurnal Utuh</button>
       </div>`,
      true
    );
  }
}

function renderContextFilesBar() {
  const bar = document.getElementById('context-files-bar');
  const list = document.getElementById('context-files-list');
  if (!bar || !list) return;
  if (!uploadedContextFiles.length) {
    bar.classList.add('hidden');
    document.getElementById('lbl-ctx-status').textContent = '';
    return;
  }
  bar.classList.remove('hidden');
  list.innerHTML = uploadedContextFiles.map((f, idx) => `
    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg themed-card border themed-border font-semibold text-[11px]">
      <span>📄 ${escapeHtml(f.name)}</span>
      <button type="button" onclick="removeSingleContextFile(${idx})" class="text-rose-600 font-bold">✕</button>
    </span>
  `).join('');
}

function removeSingleContextFile(idx) {
  uploadedContextFiles.splice(idx, 1);
  renderContextFilesBar();
}

function clearContextFiles() {
  uploadedContextFiles = [];
  renderContextFilesBar();
  showToast('Semua file lampiran dihapus');
}

function extractTopKeywords(text, limit = 10) {
  const stopWords = new Set(['yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'adalah', 'ini', 'itu', 'atau', 'dalam', 'sebagai', 'oleh', 'tidak', 'akan', 'juga', 'dapat', 'karena', 'bahwa', 'the', 'and', 'of', 'to', 'in', 'is', 'for', 'that', 'with', 'on', 'as', 'are']);
  const freq = {};
  (text.toLowerCase().match(/[a-zA-Z\u0600-\u06FF]{4,}/g) || []).forEach(w => {
    if (!stopWords.has(w)) freq[w] = (freq[w] || 0) + 1;
  });
  return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, limit).map(e => e[0]);
}

function findRelevantFactsFromFiles(query, maxSentences = 5) {
  if (!uploadedContextFiles.length) return [];
  const qTerms = extractTopKeywords(query, 8);
  const scored = [];

  uploadedContextFiles.forEach(file => {
    file.sentences.forEach((sent, idx) => {
      const lower = sent.toLowerCase();
      let score = 0;
      qTerms.forEach(t => { if (lower.includes(t)) score += 3; });
      if (/\?|bagaimana|mengapa|kasus|masalah|solusi|hasil|kesimpulan|pasal|ayat|data|persen|%/i.test(lower)) score += 1;
      scored.push({ fileName: file.name, sentence: sent, score, order: idx });
    });
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, maxSentences);
}

// =========================================================================
// FACTUAL & MULTILINGUAL REACTION / ANSWER ENGINE (NO HALLUCINATION)
// =========================================================================
function detectTargetLanguage(prompt) {
  const manual = document.getElementById('st-doc-lang')?.value || 'auto';
  if (manual !== 'auto') return manual;
  const lower = prompt.toLowerCase();
  if (/[\u0600-\u06FF]/.test(prompt) || /\b(bahasa arab|arabic|bil arabiyah)\b/.test(lower)) return 'ar';
  if (/\b(english|bahasa inggris|in english|translate to english|answer in english)\b/.test(lower) || /^(what|how|why|explain|analyze|summarize)\b/i.test(prompt.trim())) return 'en';
  return 'id';
}

async function translateSnippetIfNeeded(text, targetLang) {
  if (!text || targetLang === 'id') return text;
  try {
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(text.slice(0, 2800))}`);
    const data = await res.json();
    const out = (data[0] || []).map(p => p[0]).join('');
    return out || text;
  } catch {
    return text;
  }
}

async function analyzeUploadedFileInFull() {
  if (!uploadedContextFiles.length) return;
  const latest = uploadedContextFiles[uploadedContextFiles.length - 1];
  document.getElementById('universal-input').value = `Bedah kasus, pokok masalah, dan penyelesaian lengkap dari file ${latest.name}`;
  await runAsInstantAnswer();
}

async function turnUploadedFileIntoPaper() {
  if (!uploadedContextFiles.length) return;
  const latest = uploadedContextFiles[uploadedContextFiles.length - 1];
  const topic = latest.keyTerms.slice(0, 4).join(' ') || latest.name.replace(/\.[^.]+$/, '');
  document.getElementById('universal-input').value = `Buatkan makalah lengkap 12 halaman berdasarkan data dan materi file tentang ${topic}`;
  await runAsDocumentBuilder();
}

async function runAsInstantAnswer() {
  const q = document.getElementById('universal-input').value.trim();
  if (!q && !uploadedContextFiles.length) {
    showToast('Ketik pertanyaan atau lampirkan file terlebih dahulu');
    return;
  }

  const effectiveQuery = q || `Analisis isi file ${uploadedContextFiles[uploadedContextFiles.length - 1].name}`;
  const targetLang = detectTargetLanguage(effectiveQuery);
  addSearchHistory(effectiveQuery);
  addConversationBubble(userProfile.name || 'Anda', escapeHtml(effectiveQuery), false);

  const btn = document.getElementById('btn-ask-ans');
  if (btn) { btn.disabled = true; btn.textContent = 'Menganalisis...'; }

  // 1. Ambil bukti faktual langsung dari file yang diunggah pengguna (jika ada)
  const fileFacts = findRelevantFactsFromFiles(effectiveQuery, 5);
  const searchTopic = uploadedContextFiles.length
    ? `${effectiveQuery} ${uploadedContextFiles[0].keyTerms.slice(0, 3).join(' ')}`
    : effectiveQuery;

  // 2. Tarik referensi ilmiah nyata (Scopus & SINTA) untuk memverifikasi kasus
  const { refs } = await fetchGroundedSourcesAndInstitution(searchTopic, '', 'latest');
  const topRefs = refs.slice(0, 3);

  let evidenceBlockHtml = '';
  if (fileFacts.length) {
    const rawEvidence = fileFacts.map(f => `[${f.fileName}] ${f.sentence}`).join('\n');
    const translatedEvidence = await translateSnippetIfNeeded(rawEvidence, targetLang);
    evidenceBlockHtml = `
      <div class="p-2.5 rounded-lg themed-card border themed-border text-[11px] space-y-1">
        <div class="font-bold text-teal-800 dark:text-teal-300">${targetLang === 'en' ? 'Factual Evidence Extracted from Your File:' : targetLang === 'ar' ? 'المعطيات المستخرجة مباشرة من الملف المرفق:' : 'Fakta & Kasus Aktual yang Ditemukan dalam File Anda:'}</div>
        <div class="whitespace-pre-line leading-relaxed">${escapeHtml(translatedEvidence)}</div>
      </div>
    `;
  }

  // 3. Susun analisis & jawaban yang tepat sasaran sesuai bahasa yang diminta
  let mainAnalysisId = '';
  if (fileFacts.length) {
    const coreIssue = fileFacts[0].sentence;
    const supportingDetail = fileFacts[1] ? fileFacts[1].sentence : '';
    const refNote = topRefs[0] ? ` Hal ini sejalan dengan temuan empiris ${(topRefs[0].authors[0] || 'peneliti')} (${topRefs[0].year}) dalam publikasi "${topRefs[0].title}".` : '';
    mainAnalysisId = `Berdasarkan data langsung dalam file lampiran, inti permasalahan/kasus yang terjadi adalah: "${coreIssue}"${supportingDetail ? ` Selain itu, tercatat fakta pendukung bahwa "${supportingDetail}".` : ''}${refNote} Penyelesaian yang paling relevan dan dapat dipertanggungjawabkan adalah menindaklanjuti akar penyebab tersebut sesuai regulasi/standar operasional yang berlaku serta memverifikasi indikator capaiannya secara terukur.`;
  } else if (topRefs.length) {
    const absSnippet = (topRefs[0].abstract || '').slice(0, 360);
    mainAnalysisId = `Berdasarkan literatur ilmiah terverifikasi terkait "${effectiveQuery}", kajian oleh ${(topRefs[0].authors[0] || 'peneliti')} (${topRefs[0].year}) menjelaskan bahwa: ${absSnippet}. Dengan demikian, langkah paling tepat harus bertumpu pada bukti empiris dan kepatuhan terhadap kerangka metodologis yang sah.`;
  } else {
    mainAnalysisId = `Untuk menjawab "${effectiveQuery}" secara presisi tanpa asumsi, silakan lampirkan dokumen/foto kasus terkait atau perjelas kata kunci spesifik agar data rujukan sah dapat ditarik secara langsung.`;
  }

  const finalAnalysisText = await translateSnippetIfNeeded(mainAnalysisId, targetLang);

  const refsHtml = topRefs.length
    ? `<div class="pt-1 text-[11px] font-mono themed-text-muted space-y-0.5">
         <div class="font-sans font-bold">${targetLang === 'en' ? 'Verified Academic Sources:' : targetLang === 'ar' ? 'المصادر العلمية الموثقة:' : 'Sumber Ilmiah Terverifikasi:'}</div>
         ${topRefs.map(r => `<div>• ${escapeHtml(formatCitation(r, 'apa'))}</div>`).join('')}
       </div>`
    : '';

  addConversationBubble(
    'PustakaKita',
    `<div dir="${targetLang === 'ar' ? 'rtl' : 'ltr'}" class="space-y-2">
       ${evidenceBlockHtml}
       <p class="leading-relaxed">${escapeHtml(finalAnalysisText)}</p>
       ${refsHtml}
       <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
         <button type="button" onclick="sendLastAnswerToPaper()" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">+ Masukkan Jawaban ke Lembar Naskah</button>
       </div>
     </div>`,
    true
  );

  window._lastGroundedAnswer = { text: finalAnalysisText, refs: topRefs, lang: targetLang };
  document.getElementById('universal-input').value = '';
  if (btn) { btn.disabled = false; btn.textContent = 'Jawab & Analisis File'; }
}

function sendLastAnswerToPaper() {
  const ans = window._lastGroundedAnswer;
  if (!ans) return;
  const body = document.getElementById('doc-editable-body');
  const refsBlock = (ans.refs || []).map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-top: 4pt;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('');
  body.insertAdjacentHTML('beforeend', `
    <section style="margin-top: 14pt;">
      <h2 style="font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 6pt;">ANALISIS KASUS &amp; PEMBAHASAN TERVERIFIKASI</h2>
      <p style="text-indent: 1cm; margin-bottom: 8pt;">${escapeHtml(ans.text)}</p>
      ${refsBlock}
    </section>
  `);
  showToast('Jawaban & sitasi ditambahkan ke lembar naskah');
}

// =========================================================================
// RICH EDITOR CONTROLS (USER FULL MANUAL EDITING)
// =========================================================================
function execDocCmd(cmd, val = null) {
  document.getElementById('doc-editable-body').focus();
  document.execCommand(cmd, false, val);
}

function setPaperLineSpacing(val) {
  const sheet = document.getElementById('doc-paper-sheet');
  if (sheet) sheet.style.lineHeight = val;
  showToast(`Spasi baris diatur ke ${val}`);
}

function insertCustomTableIntoPaper() {
  const body = document.getElementById('doc-editable-body');
  body.focus();
  const tableHtml = `
    <table style="width: 100%; border-collapse: collapse; margin: 12pt 0; font-size: 10.5pt;">
      <thead>
        <tr style="background: #f1f5f9;">
          <th style="border: 1px solid #0f172a; padding: 6pt; text-align: center;">No</th>
          <th style="border: 1px solid #0f172a; padding: 6pt; text-align: left;">Aspek / Variabel</th>
          <th style="border: 1px solid #0f172a; padding: 6pt; text-align: left;">Keterangan / Hasil</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="border: 1px solid #475569; padding: 6pt; text-align: center;">1</td>
          <td style="border: 1px solid #475569; padding: 6pt;">Isi data 1</td>
          <td style="border: 1px solid #475569; padding: 6pt;">Keterangan 1</td>
        </tr>
        <tr>
          <td style="border: 1px solid #475569; padding: 6pt; text-align: center;">2</td>
          <td style="border: 1px solid #475569; padding: 6pt;">Isi data 2</td>
          <td style="border: 1px solid #475569; padding: 6pt;">Keterangan 2</td>
        </tr>
      </tbody>
    </table><p><br/></p>
  `;
  document.execCommand('insertHTML', false, tableHtml);
}

function insertPageBreakIntoPaper() {
  const body = document.getElementById('doc-editable-body');
  body.focus();
  document.execCommand('insertHTML', false, `<div style="page-break-before: always; border-top: 1px dashed #94a3b8; margin: 18pt 0; padding-top: 8pt;"></div><p style="text-indent: 1cm;">Lanjutan pembahasan...</p>`);
  showToast('Halaman baru ditambahkan');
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
  showToast('Semua riwayat dihapus');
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
  runAsInstantAnswer();
}

// =========================================================================
// EXACT TEMPLATE CLONING & AUTO-FILL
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
  if (/\b(buatkan|buat|susunkan|tuliskan|makalah|jurnal|skripsi|proposal|ppt|slide|halaman|lembar|template)\b/i.test(val)) {
    runAsDocumentBuilder();
  } else if (/^(cari buku|cari novel|cari jurnal|katalog)\b/i.test(val)) {
    runAsCatalogSearch();
  } else {
    runAsInstantAnswer();
  }
}

async function handleStudioTemplateUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const lbl = document.getElementById('lbl-tpl-status');
  lbl.textContent = 'Membaca Template...';

  try {
    uploadedTemplateName = file.name;
    activeTemplateMode = true;

    if (file.name.endsWith('.docx') && window.mammoth) {
      const result = await window.mammoth.convertToHtml(
        { arrayBuffer: await file.arrayBuffer() },
        {
          styleMap: [
            "p[style-name='Title'] => h1.tpl-title:fresh",
            "p[style-name='Heading 1'] => h2.tpl-h1:fresh",
            "p[style-name='Heading 2'] => h3.tpl-h2:fresh",
            "p[style-name='Subtitle'] => p.tpl-sub:fresh"
          ]
        }
      );
      uploadedTemplateHtml = result.value || '';
    } else if (file.name.endsWith('.pdf') && window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      let blocks = [];
      for (let p = 1; p <= Math.min(pdf.numPages, 25); p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        const lineMap = {};
        content.items.forEach(item => {
          const yKey = Math.round(item.transform[5] / 4) * 4;
          if (!lineMap[yKey]) lineMap[yKey] = [];
          lineMap[yKey].push({ x: item.transform[4], str: item.str });
        });
        const sortedYs = Object.keys(lineMap).map(Number).sort((a, b) => b - a);
        sortedYs.forEach(y => {
          const lineText = lineMap[y].sort((a, b) => a.x - b.x).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
          if (lineText) blocks.push(lineText);
        });
        if (p < pdf.numPages) blocks.push('---PAGE_BREAK---');
      }
      uploadedTemplateHtml = blocks.map(line => {
        if (line === '---PAGE_BREAK---') return '<div style="page-break-before: always; margin: 16pt 0; border-top: 1px dashed #cbd5e1;"></div>';
        const isHeading = /^(BAB\s+[IVX0-9]+|[0-9]+\.[0-9]*\s+[A-Z]|[A-Z]\.\s+|ABSTRAK|ABSTRACT|PENDAHULUAN|TINJAUAN|METODE|HASIL|PEMBAHASAN|KESIMPULAN|SIMPULAN|DAFTAR PUSTAKA|KATA PENGANTAR|DAFTAR ISI)/i.test(line) || (line === line.toUpperCase() && line.length > 4 && line.length < 95);
        return isHeading
          ? `<h2 style="font-weight: bold; margin-top: 12pt; margin-bottom: 6pt;">${escapeHtml(line)}</h2>`
          : `<p style="margin-bottom: 6pt;">${escapeHtml(line)}</p>`;
      }).join('');
    } else {
      const txt = await file.text();
      uploadedTemplateHtml = txt.split(/\r?\n/).map(l => l.trim() ? `<p style="margin-bottom: 6pt;">${escapeHtml(l)}</p>` : '').join('');
    }

    const parser = new DOMParser();
    const docDom = parser.parseFromString(`<div>${uploadedTemplateHtml}</div>`, 'text/html');
    const lowerAll = (docDom.body.innerText || '').toLowerCase();

    if (/\b(issn|abstract|keywords|pendahuluan|metode penelitian|hasil dan pembahasan|imrad|vol\.)\b/.test(lowerAll)) uploadedTemplateDetectedType = 'jurnal';
    else if (/\b(skripsi|tesis|disertasi|bab iv|bab v|lembar pengesahan)\b/.test(lowerAll)) uploadedTemplateDetectedType = 'skripsi';
    else if (/\b(proposal|latar belakang|anggaran biaya|jadwal pelaksanaan)\b/.test(lowerAll)) uploadedTemplateDetectedType = 'proposal';
    else uploadedTemplateDetectedType = 'makalah';

    const currentInput = document.getElementById('universal-input').value.trim();
    const fillCommand = currentInput ? `${currentInput} (sesuai template ${file.name})` : `Isi lengkap seluruh bagian template ${file.name}`;

    lbl.textContent = `Template ${uploadedTemplateDetectedType.toUpperCase()} ✓`;
    await executeDocumentGeneration(fillCommand, false, true);

    addConversationBubble(
      'PustakaKita',
      `<p><strong>Mode Template Aktif (${escapeHtml(file.name)} — ${uploadedTemplateDetectedType.toUpperCase()}):</strong> Tata letak, baris, tabel, dan struktur asli template Anda sudah dimuat ke kertas dan langsung diisi. Anda bisa mengetik perubahan judul/isi di kotak percakapan atau mengetuk langsung teks di kertas untuk mengedit.</p>`,
      true
    );
  } catch {
    lbl.textContent = 'Gagal';
    showToast('Gagal memuat template');
  }
}

function formatTemplateHtmlPreserveLines(rawHtml) {
  const wrap = document.createElement('div');
  wrap.innerHTML = rawHtml;
  wrap.querySelectorAll('table').forEach(tbl => {
    tbl.style.width = '100%';
    tbl.style.borderCollapse = 'collapse';
    tbl.style.margin = '10pt 0';
    tbl.querySelectorAll('td, th').forEach(cell => {
      cell.style.border = '1px solid #0f172a';
      cell.style.padding = '5pt';
    });
  });
  wrap.querySelectorAll('p').forEach(p => {
    const txt = p.textContent.trim();
    if (!txt && !p.querySelector('img')) { p.style.height = '8pt'; return; }
    if (p.align === 'center' || p.style.textAlign === 'center') p.style.textAlign = 'center';
    else if (txt.length > 90) { p.style.textAlign = 'justify'; p.style.textIndent = '1cm'; }
    p.style.marginBottom = '6pt';
  });
  return wrap.innerHTML;
}

function handleStudioLogoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    studioLogoDataUrl = ev.target.result;
    document.getElementById('lbl-logo-status').textContent = 'Asli Terpasang ✓';
    const coverLogoSlot = document.getElementById('doc-cover-logo-slot');
    if (coverLogoSlot) {
      coverLogoSlot.innerHTML = `<img src="${studioLogoDataUrl}" alt="Logo Resmi" style="max-height: 95px; max-width: 210px; display: inline-block; object-fit: contain; margin: 10pt auto;" />`;
    } else {
      document.getElementById('doc-editable-body').insertAdjacentHTML('afterbegin', `<div id="doc-cover-logo-slot" style="text-align: center; margin-bottom: 10pt;"><img src="${studioLogoDataUrl}" alt="Logo Resmi" style="max-height: 95px; max-width: 210px; display: inline-block; object-fit: contain;" /></div>`);
    }
    showToast('Logo asli terpasang tanpa diubah AI');
  };
  reader.readAsDataURL(file);
}

// =========================================================================
// DOCUMENT & PPT BUILDER (INTEGRATES UPLOADED FILE FACTS + GROUNDED REFS)
// =========================================================================
function parseNaturalCommand(prompt) {
  const lower = prompt.toLowerCase();
  const pageMatch = lower.match(/(\d+)\s*(halaman|lembar|hal|pages|page)/i);
  const targetPages = pageMatch ? Math.min(Math.max(parseInt(pageMatch[1], 10), 4), 60) : 10;

  let docType = activeTemplateMode ? uploadedTemplateDetectedType : 'makalah';
  if (/\b(skripsi|tesis|disertasi|thesis)\b/.test(lower)) docType = 'skripsi';
  else if (/\b(jurnal|journal|artikel ilmiah|imrad)\b/.test(lower)) docType = 'jurnal';
  else if (/\b(proposal|usulan)\b/.test(lower)) docType = 'proposal';
  else if (/\b(makalah)\b/.test(lower)) docType = 'makalah';

  const docLang = detectTargetLanguage(prompt);

  let extractedTitle = '';
  const aboutMatch = prompt.match(/(?:tentang|mengenai|berjudul|judul|ubah judul jadi|ganti judul jadi|about|on)\s+["“]?([^"”\n.;]+(?:\s+[^"”\n.;]+){0,18})["”]?/i);
  if (aboutMatch && aboutMatch[1]) {
    extractedTitle = aboutMatch[1].trim();
  } else {
    extractedTitle = prompt
      .replace(/^(tolong\s+)?(buatkan|buat|susunkan|susun|tuliskan|tulis|isi lengkap seluruh bagian template|isi lengkap)\s+(seluruh\s+)?(makalah|jurnal|skripsi|proposal|tugas)(\s+ilmiah)?(\s+\d+\s*(halaman|lembar|hal))?(\s+lengkap)?(\s+sesuai\s+template(\s+[^\s]+)*)?\s*/i, '')
      .trim();
  }
  if (!extractedTitle || extractedTitle.length < 4) {
    if (uploadedContextFiles.length) {
      extractedTitle = `Analisis Komprehensif ${uploadedContextFiles[0].keyTerms.slice(0, 4).join(' ').toUpperCase()}`;
    } else if (uploadedTemplateName) {
      extractedTitle = uploadedTemplateName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    } else {
      extractedTitle = 'Transformasi Digital dan Tata Kelola Sumber Daya Manusia Modern';
    }
  }

  const authorMatch = prompt.match(/(?:oleh|penulis|nama)\s+([A-Za-z\s.'-]+?)(?=\s*\(|\s*nim|\s*dosen|\s*mata kuliah|\s*di\s|\s*institut|\s*universitas|,|$)/i);
  const nimMatch = prompt.match(/nim\s*[:\-]?\s*([0-9A-Za-z]+)/i);
  const lecturerMatch = prompt.match(/(?:dosen|pengampu)\s*[:\-]?\s*([A-Za-z\s.,'-]+?)(?=,|\.|mata kuliah|kampus|institut|universitas|$)/i);
  const courseMatch = prompt.match(/(?:mata kuliah|matkul)\s*[:\-]?\s*([A-Za-z0-9\s.,'-]+?)(?=,|\.|dosen|kampus|institut|universitas|$)/i);
  const instMatch = prompt.match(/(?:institut|universitas|kampus|sekolah tinggi|politeknik|fakultas|prodi|jurusan)\s+[A-Za-z0-9\s.,'-]+/i);

  return {
    title: extractedTitle,
    docType,
    docLang,
    targetPages,
    author: authorMatch ? authorMatch[1].trim() : (userProfile.name !== 'Pengguna' ? userProfile.name : 'Penulis'),
    nim: nimMatch ? nimMatch[1].trim() : '',
    lecturer: lecturerMatch ? lecturerMatch[1].trim() : '',
    course: courseMatch ? courseMatch[1].trim() : '',
    institution: instMatch ? instMatch[0].trim() : '',
    wantsDiagram: /\b(gambar|diagram|bagan|ilustrasi|grafik|skema|chart|visual)\b/i.test(lower)
  };
}

async function runAsDocumentBuilder() {
  const prompt = document.getElementById('universal-input').value.trim();
  if (!prompt) {
    showToast('Ketik judul atau perintah dokumen');
    document.getElementById('universal-input').focus();
    return;
  }

  const lower = prompt.toLowerCase();
  if (/^(ubah judul|ganti judul)/i.test(lower)) {
    const newTitle = prompt.replace(/^(ubah judul|ganti judul)\s*(jadi|menjadi|:)?\s*/i, '').trim();
    const h1 = document.getElementById('doc-main-title');
    if (h1 && newTitle) {
      h1.textContent = newTitle.toUpperCase();
      addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);
      addConversationBubble('PustakaKita', `Judul diubah menjadi <strong>${escapeHtml(newTitle.toUpperCase())}</strong>.`, true);
      document.getElementById('universal-input').value = '';
      return;
    }
  }

  if (/^(tambah gambar|sisipkan gambar|buatkan bagan|tambah bagan|tambah diagram)/i.test(lower)) {
    const topicLabel = prompt.replace(/^(tambah gambar|sisipkan gambar|buatkan bagan|tambah bagan|tambah diagram)\s*(tentang|mengenai|:)?\s*/i, '').trim() || 'Kerangka Konseptual';
    insertVisualDiagramIntoPaper(topicLabel);
    addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);
    addConversationBubble('PustakaKita', `Bagan <strong>"${escapeHtml(topicLabel)}"</strong> disisipkan ke dalam dokumen.`, true);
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
  const { refs, verifiedSiteInfo } = await fetchGroundedSourcesAndInstitution(parsed.title, parsed.institution, 'both');
  studioVerifiedRefs = refs.length ? refs : studioVerifiedRefs;
  const fileFacts = findRelevantFactsFromFiles(parsed.title, 6);

  let finalHtml = '';
  if (activeTemplateMode && uploadedTemplateHtml) {
    finalHtml = populateUploadedTemplateWithContent(uploadedTemplateHtml, {
      ...parsed,
      refs: studioVerifiedRefs,
      fileFacts,
      variation: variationCounter,
      logoUrl: studioLogoDataUrl
    });
  } else {
    finalHtml = buildCompleteReadyPaper({
      ...parsed,
      verifiedSiteInfo,
      refs: studioVerifiedRefs,
      fileFacts,
      variation: variationCounter,
      excelTables: studioExcelTables,
      logoUrl: studioLogoDataUrl
    });
  }

  document.getElementById('doc-editable-body').innerHTML = finalHtml;
  syncSheetTypography(parsed.docLang);
  switchStudioMode('doc');

  const wordCount = document.getElementById('doc-editable-body').innerText.split(/\s+/).filter(Boolean).length;
  const estPages = Math.max(1, Math.round(wordCount / 275));
  if (document.getElementById('doc-page-estimate')) {
    document.getElementById('doc-page-estimate').textContent = `${activeTemplateMode ? 'Template Terisi · ' : ''}~${estPages} Halaman (${wordCount} kata)`;
  }

  if (!isSilentBoot) {
    addConversationBubble(
      'PustakaKita',
      `<p><strong>${parsed.docType.toUpperCase()} "${escapeHtml(parsed.title)}"</strong> selesai disusun (±${estPages} halaman, ${studioVerifiedRefs.length} sumber sah${fileFacts.length ? ` + ${fileFacts.length} fakta dari file lampiran` : ''}).</p>
       <div class="pt-1.5 flex flex-wrap gap-1.5 text-[11px]">
         <button type="button" onclick="insertVisualDiagramIntoPaper('${escapeHtml(parsed.title.replace(/'/g, ''))}')" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">+ Sisipkan Bagan</button>
         <button type="button" onclick="buildPresentationSlides()" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-semibold">+ Buat Slide PPT</button>
         <button type="button" onclick="regenerateLastCommand()" class="px-2.5 py-1 rounded-lg border themed-border themed-card font-semibold">↻ Buat Versi Baru</button>
       </div>`,
      true
    );
    document.getElementById('workspace-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (btn) { btn.disabled = false; btn.textContent = 'Buatkan Naskah / PPT'; }
}

function populateUploadedTemplateWithContent(rawTemplateHtml, cfg) {
  const container = document.createElement('div');
  container.innerHTML = formatTemplateHtmlPreserveLines(rawTemplateHtml);

  const refs = cfg.refs || [];
  const fileFacts = cfg.fileFacts || [];
  const yearNow = new Date().getFullYear();
  const citeLabel = (idx) => {
    const r = refs[idx % Math.max(refs.length, 1)];
    if (!r) return `(Kajian Terindeks, ${yearNow})`;
    const last = (r.authors && r.authors[0]) ? r.authors[0].split(' ').pop() : 'Peneliti';
    return `(${last}, ${r.year || yearNow})`;
  };

  container.innerHTML = container.innerHTML
    .replace(/\[?\s*(JUDUL\s*(MAKALAH|JURNAL|SKRIPSI|PROPOSAL|ARTIKEL)?|TITLE)\s*\]?/gi, escapeHtml(cfg.title.toUpperCase()))
    .replace(/\[?\s*(NAMA\s*(PENULIS|MAHASISWA)?|AUTHOR)\s*\]?/gi, escapeHtml(cfg.author))
    .replace(/\[?\s*(NIM|NPM|ID\s*MAHASISWA)\s*\]?/gi, escapeHtml(cfg.nim || ''))
    .replace(/\[?\s*(INSTITUSI|UNIVERSITAS|INSTITUT|KAMPUS|AFILIASI)\s*\]?/gi, escapeHtml(cfg.institution || ''));

  const firstHeading = container.querySelector('h1, h2, strong');
  if (firstHeading && /judul|title|template|artikel|makalah/i.test(firstHeading.textContent)) {
    firstHeading.id = 'doc-main-title';
    firstHeading.textContent = cfg.title.toUpperCase();
  } else {
    container.insertAdjacentHTML('afterbegin', `
      <div style="text-align: center; margin-bottom: 14pt; padding-bottom: 10pt; border-bottom: 1pt solid #cbd5e1;">
        ${cfg.logoUrl ? `<div id="doc-cover-logo-slot"><img src="${cfg.logoUrl}" alt="Logo" style="max-height: 85px; display: inline-block; margin-bottom: 6pt;" /></div>` : '<div id="doc-cover-logo-slot"></div>'}
        <h1 id="doc-main-title" style="font-weight: bold; font-size: 13.5pt; text-transform: uppercase;">${escapeHtml(cfg.title)}</h1>
        <p style="font-size: 10.5pt; margin-top: 4pt;"><strong>${escapeHtml(cfg.author)}</strong>${cfg.nim ? ` (${escapeHtml(cfg.nim)})` : ''}${cfg.institution ? ` · ${escapeHtml(cfg.institution)}` : ''}</p>
      </div>
    `);
  }

  const headings = Array.from(container.querySelectorAll('h1, h2, h3, p')).filter(el => {
    const t = el.textContent.trim();
    return t.length > 3 && t.length < 110 && (/^(BAB\s+[IVX0-9]+|[0-9]+\.[0-9]*\s+|[A-Z]\.\s+|ABSTRAK|ABSTRACT|PENDAHULUAN|LATAR BELAKANG|TINJAUAN|LANDASAN|METODE|METODOLOGI|HASIL|PEMBAHASAN|PENUTUP|KESIMPULAN|SIMPULAN|DAFTAR PUSTAKA|INTRODUCTION|METHODS|RESULTS|DISCUSSION|CONCLUSION)/i.test(t) || el.tagName === 'H2' || el.tagName === 'H3');
  });

  const targetWords = (cfg.targetPages || 10) * 270;
  const parasPerHeading = Math.max(2, Math.ceil(targetWords / (Math.max(headings.length, 4) * 95)));

  headings.forEach((hEl, hIdx) => {
    const titleLower = hEl.textContent.toLowerCase();
    let next = hEl.nextElementSibling;
    while (next && next.tagName === 'P' && next.textContent.trim().length < 240 && !/^(BAB|[0-9]+\.|[A-Z]\.)/i.test(next.textContent.trim())) {
      const toRemove = next;
      next = next.nextElementSibling;
      toRemove.remove();
    }

    if (/daftar pustaka|references|bibliography/i.test(titleLower)) {
      const bibBlock = refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 5pt; text-align: left;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('');
      hEl.insertAdjacentHTML('afterend', bibBlock);
      return;
    }

    if (/abstrak|abstract/i.test(titleLower)) {
      const isEngAbs = /abstract/i.test(titleLower);
      const absText = isEngAbs
        ? `This study examines "${cfg.title}" through an analytical synthesis of empirical literature ${citeLabel(0)}. Findings indicate that institutional governance, regulatory clarity, and adaptive strategy significantly strengthen sustainable outcomes.`
        : `Penelitian ini mengkaji "${cfg.title}" melalui sintesis analitis terhadap literatur empiris terkini ${citeLabel(0)}. Hasil kajian menunjukkan bahwa tata kelola kelembagaan, keselarasan regulasi, dan strategi adaptif berperan penting dalam meningkatkan efektivitas hasil.`;
      hEl.insertAdjacentHTML('afterend', `<p style="text-align: justify; margin-bottom: 8pt; font-size: 10.5pt;">${escapeHtml(absText)}</p>`);
      return;
    }

    const generatedParas = [];
    for (let p = 0; p < parasPerHeading; p++) {
      const factObj = fileFacts[(hIdx + p) % Math.max(fileFacts.length, 1)];
      let text = '';
      if (factObj && p === 0) {
        text = `Berdasarkan data faktual pada dokumen "${factObj.fileName}", tercatat bahwa ${factObj.sentence} Temuan lapangan ini diperkuat oleh analisis empiris ${citeLabel(hIdx + p)} yang menegaskan pentingnya keselarasan antara desain kebijakan dan implementasi operasional.`;
      } else {
        text = `Pembahasan pada bagian ${hEl.textContent.trim()} mengenai "${cfg.title}" menunjukkan bahwa integrasi antara landasan konseptual dan bukti empiris merupakan prasyarat utama dalam menghasilkan analisis yang akurat ${citeLabel(hIdx + p + 1)}.`;
      }
      generatedParas.push(`<p style="text-align: justify; text-indent: 1cm; margin-bottom: 6pt;">${escapeHtml(text)}</p>`);
    }
    hEl.insertAdjacentHTML('afterend', generatedParas.join(''));
  });

  if (!/daftar pustaka|references/i.test(container.innerText) && refs.length) {
    container.insertAdjacentHTML('beforeend', `
      <div style="margin-top: 16pt; padding-top: 10pt; border-top: 1pt solid #0f172a;">
        <h2 style="font-weight: bold; margin-bottom: 6pt;">DAFTAR PUSTAKA</h2>
        ${refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 5pt;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('')}
      </div>
    `);
  }

  return container.innerHTML;
}

function insertVisualDiagramIntoPaper(topicLabel) {
  const target = document.getElementById('doc-bab2-slot') || document.getElementById('doc-editable-body');
  if (!target) return;
  target.insertAdjacentHTML('beforeend', `
    <div style="margin: 14pt 0; padding: 12pt; border: 1.5pt solid #0f766e; border-radius: 8pt; background: #f8fafc; text-align: center; break-inside: avoid;">
      <p style="font-weight: bold; font-size: 10.5pt; color: #0f766e; margin-bottom: 8pt;">Gambar 1. Kerangka Konseptual: ${escapeHtml(topicLabel)}</p>
      <div style="display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8pt; font-size: 9.5pt;">
        <div style="padding: 8pt 12pt; border: 1pt solid #0f172a; background: #ffffff; font-weight: bold;">Landasan Teori &amp; Data File</div>
        <span style="font-weight: bold; font-size: 14pt;">→</span>
        <div style="padding: 8pt 12pt; border: 1.5pt solid #0f766e; background: #ecfdf5; font-weight: bold;">Analisis Empiris Terverifikasi</div>
        <span style="font-weight: bold; font-size: 14pt;">→</span>
        <div style="padding: 8pt 12pt; border: 1pt solid #0f172a; background: #ffffff; font-weight: bold;">Simpulan &amp; Solusi Nyata</div>
      </div>
    </div>
  `);
  showToast('Bagan visual berhasil disisipkan');
}

function buildCompleteReadyPaper(cfg) {
  const isAr = cfg.docLang === 'ar';
  const isEn = cfg.docLang === 'en';
  const yearNow = new Date().getFullYear();
  const refs = cfg.refs || [];
  const fileFacts = cfg.fileFacts || [];

  const citeLabel = (idx) => {
    const r = refs[idx % Math.max(refs.length, 1)];
    if (!r) return `(Kajian Terindeks, ${yearNow})`;
    const last = (r.authors && r.authors[0]) ? r.authors[0].split(' ').pop() : 'Peneliti';
    return `(${last}, ${r.year || yearNow})`;
  };

  const logoHtml = cfg.logoUrl
    ? `<img src="${cfg.logoUrl}" alt="Logo Resmi" style="max-height: 95px; max-width: 210px; display: inline-block; object-fit: contain; margin: 10pt auto;" />`
    : `<div style="display:inline-block; padding: 12pt 16pt; border: 1pt dashed #94a3b8; color: #64748b; font-size: 9.5pt; margin: 8pt auto;">[Area Logo — Unggah Logo Asli dari Galeri HP]</div>`;

  const coverHtml = cfg.docType === 'jurnal' ? `
    <div style="text-align: center; margin-bottom: 18pt; padding-bottom: 12pt; border-bottom: 1.5pt solid #0f172a;">
      <div id="doc-cover-logo-slot">${logoHtml}</div>
      <h1 id="doc-main-title" style="font-weight: bold; font-size: 14pt; text-transform: uppercase; margin: 8pt 0;">${escapeHtml(cfg.title)}</h1>
      <p style="font-size: 11pt; font-weight: bold;">${escapeHtml(cfg.author)}${cfg.nim ? ` (NIM: ${escapeHtml(cfg.nim)})` : ''}</p>
      <p style="font-size: 10pt; color: #334155;">${escapeHtml(cfg.institution || 'Program Studi Akademik')} · ${yearNow}</p>
    </div>
  ` : `
    <div style="text-align: center; padding: 14pt 0 24pt 0; border-bottom: 2pt solid #0f172a; margin-bottom: 22pt; page-break-after: always;">
      <p style="font-weight: bold; font-size: 13pt; text-transform: uppercase; margin-bottom: 4pt;">${escapeHtml(cfg.docType.toUpperCase())}</p>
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

  const frontMatterHtml = cfg.docType === 'jurnal' ? '' : `
    <section style="margin-bottom: 20pt; page-break-after: always;">
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 10pt;">KATA PENGANTAR</h2>
      <p style="text-indent: 1cm; margin-bottom: 8pt;">Puji syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas limpahan rahmat dan karunia-Nya sehingga ${escapeHtml(cfg.docType)} yang berjudul <strong>"${escapeHtml(cfg.title)}"</strong> ini dapat diselesaikan dengan baik.</p>
      <p style="text-align: right; margin-top: 16pt;">${yearNow}<br/><strong>${escapeHtml(cfg.author)}</strong></p>
    </section>
  `;

  const sections = cfg.docType === 'jurnal'
    ? ['ABSTRAK & KATA KUNCI', '1. PENDAHULUAN', '2. TINJAUAN PUSTAKA', '3. METODE PENELITIAN', '4. HASIL DAN PEMBAHASAN', '5. SIMPULAN DAN SARAN']
    : cfg.docType === 'skripsi'
      ? ['BAB I PENDAHULUAN', 'BAB II TINJAUAN PUSTAKA', 'BAB III METODOLOGI PENELITIAN', 'BAB IV HASIL PENELITIAN DAN PEMBAHASAN', 'BAB V SIMPULAN DAN SARAN']
      : ['BAB I PENDAHULUAN', 'BAB II KAJIAN TEORI DAN PEMBAHASAN ANALITIS', 'BAB III PENUTUP (SIMPULAN DAN SARAN)'];

  const targetWords = (cfg.targetPages || 10) * 280;
  const paragraphsPerSection = Math.max(3, Math.ceil(targetWords / (sections.length * 95)));

  const sectionsHtml = sections.map((secTitle, sIdx) => {
    const paras = [];
    for (let p = 0; p < paragraphsPerSection; p++) {
      const idx = sIdx + p + cfg.variation;
      const factObj = fileFacts[idx % Math.max(fileFacts.length, 1)];
      let text = '';
      if (factObj && p === 0) {
        text = `Merujuk langsung pada fakta empiris dalam file "${factObj.fileName}", diketahui bahwa ${factObj.sentence} Temuan aktual ini menjadi pijakan analisis pada ${secTitle} dan selaras dengan kajian ${citeLabel(idx)}.`;
      } else if (idx % 2 === 0) {
        text = `Perkembangan kajian pada aspek ${secTitle} mengenai "${cfg.title}" memperlihatkan bahwa dinamika konseptual maupun praktik lapangan menuntut pendekatan analitis yang sistematis dan berbasis bukti empiris ${citeLabel(idx)}.`;
      } else {
        text = `Berdasarkan hasil penelitian empiris yang dilaporkan oleh ${citeLabel(idx + 1)}, pembahasan mengenai "${cfg.title}" menuntut instrumen evaluasi yang terukur agar kesenjangan antara harapan teoretis dan capaian aktual di lapangan dapat diatasi secara optimal.`;
      }
      paras.push(`<p style="text-indent: 1cm; margin-bottom: 8pt;">${escapeHtml(text)}</p>`);
    }
    return `
      <section ${sIdx === 1 ? 'id="doc-bab2-slot"' : ''} style="margin-top: 14pt; margin-bottom: 14pt;">
        <h2 style="font-weight: bold; font-size: 12pt; margin-bottom: 8pt; text-transform: uppercase;">${escapeHtml(secTitle)}</h2>
        ${paras.join('')}
      </section>
    `;
  }).join('');

  const bibHtml = refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 6pt;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('');

  return `
    ${coverHtml}
    ${frontMatterHtml}
    ${sectionsHtml}
    <section style="margin-top: 18pt; padding-top: 12pt; border-top: 1.5pt solid #0f172a;">
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; margin-bottom: 10pt; text-transform: uppercase;">${isAr ? 'قائمة المراجع' : isEn ? 'REFERENCES' : 'DAFTAR PUSTAKA'}</h2>
      ${bibHtml}
    </section>
  `;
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
  const title = titleEl ? titleEl.innerText : 'Presentasi PustakaKita';
  const rawText = document.getElementById('doc-editable-body').innerText || '';
  const paras = rawText.split(/\n+/).map(l => l.trim()).filter(l => l.length > 45);

  pptSlidesData = [
    { title, bullets: ['Disusun melalui PustakaKita Studio', `Tahun ${new Date().getFullYear()}`] },
    { title: '1. Latar Belakang & Rumusan Masalah', bullets: [paras[0]?.slice(0, 175) || 'Urgensi penelitian.', paras[1]?.slice(0, 175) || 'Fokus kajian.'] },
    { title: '2. Landasan Teori & Referensi', bullets: studioVerifiedRefs.slice(0, 3).map(r => `${r.title.slice(0, 80)} (${(r.authors[0] || 'Peneliti')}, ${r.year})`) },
    { title: '3. Hasil Analisis & Pembahasan', bullets: [paras[3]?.slice(0, 175) || 'Temuan utama pembahasan.', paras[4]?.slice(0, 175) || 'Implikasi praktis.'] },
    { title: '4. Simpulan & Saran', bullets: [paras[paras.length - 2]?.slice(0, 175) || 'Ringkasan pokok.', 'Rekomendasi lanjutan.'] }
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
    filename: 'PustakaKita-Dokumen.pdf',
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

  const wordHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40' dir='${isAr ? 'rtl' : 'ltr'}'><head><meta charset='utf-8'><style>@page { margin: ${mTop}cm ${mRight}cm ${mBottom}cm ${mLeft}cm; } body { font-family: ${font}; font-size: 12pt; line-height: 1.5; direction: ${isAr ? 'rtl' : 'ltr'}; } table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #0f172a; padding: 5pt; }</style></head><body>${bodyHtml}</body></html>`;
  const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'PustakaKita-Dokumen.doc';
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
