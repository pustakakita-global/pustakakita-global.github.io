// =========================================================================
// PUSTAKAKITA — STUDIO.JS (SUBMISSION-READY ACADEMIC GENERATOR & CLEAN TEMPLATE)
// =========================================================================

const SUPABASE_URL = 'https://fnytxfzkazyaecjypxxr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_hS1bH5nh8NIcngbMxtb7ag_o7w2O1IP';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentLang = localStorage.getItem('pk_lang') || 'id';
let currentTheme = localStorage.getItem('pk_theme') || 'light';
let savedShelf = JSON.parse(localStorage.getItem('pk_shelf') || '[]');
let searchHistory = JSON.parse(localStorage.getItem('pk_search_history') || '[]');
let userProfile = JSON.parse(localStorage.getItem('pk_user_profile') || '{"name":"Pengguna","shelfName":"Rak Pribadi","shelfIcon":""}');

let uploadedContextFiles = [];
let studioLogoDataUrl = '';
let activeTemplateMode = false;
let uploadedTemplateProfile = {
  fileName: '',
  docType: 'makalah',
  layoutStyle: 'cover-center',
  detectedCourse: '',
  detectedLecturer: '',
  detectedInstitution: '',
  customHeadings: []
};
let studioExcelTables = [];
let studioVerifiedRefs = [];
let pptSlidesData = [];
let lastPromptCommand = '';
let variationCounter = 0;

let lastParsedMeta = {
  title: '', topicCore: '', topicKeywords: [], docType: 'makalah', docLang: 'id',
  targetPages: 12, citationMode: 'both', author: '', nim: '', institution: '',
  course: '', lecturer: '', wantsTable: false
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
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3000);
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function getPaperGeometry() {
  const wMm = Number(document.getElementById('st-width-mm')?.value) || 210;
  const hMm = Number(document.getElementById('st-height-mm')?.value) || 297;
  const font = document.getElementById('st-font-family')?.value || "'Times New Roman', Newsreader, serif";
  const mTop = Number(document.getElementById('st-m-top')?.value) || 3;
  const mBottom = Number(document.getElementById('st-m-bottom')?.value) || 3;
  const mLeft = Number(document.getElementById('st-m-left')?.value) || 4;
  const mRight = Number(document.getElementById('st-m-right')?.value) || 3;
  const isAr = (document.getElementById('st-doc-lang')?.value || 'auto') === 'ar';
  const colMode = document.getElementById('st-layout-col')?.value || '1col';
  return { wMm, hMm, font, mTop, mBottom, mLeft, mRight, isAr, colMode };
}

function createPhysicalPageHtml(innerContentHtml, pageNumberLabel, isCover = false, footnotesHtml = '') {
  const g = getPaperGeometry();
  const fontFam = g.isAr ? "'Amiri', 'Noto Naskh Arabic', serif" : g.font;
  const footnoteBlock = (!isCover && footnotesHtml)
    ? `<div class="pk-page-footnotes" style="border-top: 0.75pt solid #1e293b; margin-top: 6pt; padding-top: 4pt; font-size: 8.5pt; line-height: 1.3; font-weight: normal; color: #1e293b; text-align: left;">${footnotesHtml}</div>`
    : '';

  return `
    <div class="pk-page-card" style="
      width: ${g.wMm}mm; min-height: ${g.hMm}mm; height: ${g.hMm}mm;
      padding: ${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm;
      font-family: ${fontFam}; font-size: 12pt; line-height: 1.5; font-weight: normal;
      background: #ffffff; color: #090d16; box-sizing: border-box;
      display: flex; flex-direction: column; justify-content: space-between;
      margin: 0 auto 14px auto; box-shadow: 0 2px 10px rgba(0,0,0,0.08);
      overflow: hidden; page-break-after: always; break-after: page;
    " dir="${g.isAr ? 'rtl' : 'ltr'}">
      <div class="pk-page-inner" style="flex: 1; overflow: hidden; font-weight: normal; ${g.colMode === '2col' && !isCover ? 'column-count: 2; column-gap: 0.75cm;' : ''}">
        ${innerContentHtml}
      </div>
      <div style="flex-shrink: 0;">
        ${footnoteBlock}
        <div class="pk-page-footer" style="text-align: center; font-size: 10pt; font-weight: normal; color: #334155; padding-top: 4pt;">
          ${isCover ? '' : escapeHtml(pageNumberLabel)}
        </div>
      </div>
    </div>
  `;
}

function resetWorkspaceClean(isBoot = false) {
  const body = document.getElementById('doc-editable-body');
  if (body) {
    body.innerHTML = createPhysicalPageHtml(`
      <div style="text-align:center; padding-top: 65mm; color: #64748b; font-size: 11pt;">
        <p style="font-weight:bold; color:#0f172a; margin-bottom:6pt;">LEMBAR KARYA ILMIAH SIAP KUMPUL</p>
        <p>Ketik judul makalah/jurnal, Nama, NIM, Mata Kuliah, dan Dosen di kotak perintah lalu tekan <strong>Buat Sekarang</strong>.</p>
      </div>
    `, '', true, '');
  }
  pptSlidesData = [];
  const pptList = document.getElementById('ppt-slides-list');
  if (pptList) pptList.innerHTML = '';
  if (document.getElementById('doc-page-estimate')) document.getElementById('doc-page-estimate').textContent = 'Lembar Bersih';
  if (!isBoot) {
    activeTemplateMode = false;
    uploadedTemplateProfile = { fileName: '', docType: 'makalah', layoutStyle: 'cover-center', detectedCourse: '', detectedLecturer: '', detectedInstitution: '', customHeadings: [] };
    lastPromptCommand = '';
    if (document.getElementById('lbl-tpl-status')) document.getElementById('lbl-tpl-status').textContent = '.DOCX / .PDF';
    showToast('Lembar kerja dibersihkan');
  }
}

// =========================================================================
// CONTEXT FILES & TEMPLATE MODEL EXTRACTOR (NO POLLUTING SAMPLE TEXT)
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
    addConversationBubble('File Materi Siap', `<p><strong>"${escapeHtml(latest.name)}" (${latest.sentences.length} poin data)</strong> siap dijadikan bahan utama naskah.</p>`, true);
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
  const stopWords = new Set(['yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'adalah', 'ini', 'itu', 'atau', 'dalam', 'sebagai', 'oleh', 'tidak', 'akan', 'juga', 'dapat', 'karena', 'bahwa', 'tentang', 'mengenai', 'makalah', 'jurnal', 'skripsi', 'proposal', 'halaman', 'buatkan', 'buat', 'susunkan', 'berjudul', 'judul', 'studi', 'kasus', 'analisis', 'pengaruh', 'peran', 'implementasi', 'the', 'and', 'of', 'to', 'in', 'is', 'for', 'that', 'with', 'on', 'as', 'are']);
  const freq = {};
  (text.toLowerCase().match(/[a-zA-Z\u0600-\u06FF]{3,}/g) || []).forEach(w => { if (!stopWords.has(w)) freq[w] = (freq[w] || 0) + 1; });
  return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, limit).map(e => e[0]);
}

function findRelevantFactsFromFiles(query, maxSentences = 10) {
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

// Ekstrak HANYA model struktur, logo, dosen, mata kuliah, kampus dari template upload!
async function handleStudioTemplateUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const lbl = document.getElementById('lbl-tpl-status');
  lbl.textContent = 'Menganalisis...';

  try {
    let rawText = '';
    let extractedImg = '';

    if (file.name.endsWith('.docx') && window.mammoth) {
      const htmlRes = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = htmlRes.value || '';
      rawText = tempDiv.innerText || '';
      const firstImg = tempDiv.querySelector('img');
      if (firstImg && firstImg.src) extractedImg = firstImg.src;
    } else if (file.name.endsWith('.pdf') && window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      for (let p = 1; p <= Math.min(pdf.numPages, 15); p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();
        rawText += content.items.map(it => it.str).join(' ') + '\n';
      }
    } else {
      rawText = await file.text();
    }

    const lower = rawText.toLowerCase();
    let detectedType = 'makalah';
    if (/\b(issn|abstract|keywords|pendahuluan|metode penelitian|hasil dan pembahasan|imrad)\b/.test(lower)) detectedType = 'jurnal';
    else if (/\b(skripsi|tesis|disertasi|bab iv|bab v)\b/.test(lower)) detectedType = 'skripsi';
    else if (/\b(proposal|latar belakang|anggaran biaya)\b/.test(lower)) detectedType = 'proposal';

    let layoutStyle = 'cover-center';
    if (detectedType === 'jurnal') layoutStyle = 'journal-header';
    else if (/\bnama\s*[:\-]/i.test(rawText) && /\bnim\s*[:\-]/i.test(rawText)) layoutStyle = 'top-logo-left-id';

    const courseMatch = rawText.match(/(?:mata kuliah|matkul)\s*[:\-]?\s*([^\n\r]{3,75})/i);
    const lecturerMatch = rawText.match(/(?:dosen(?:\s+pengampu)?)\s*[:\-]?\s*([^\n\r]{3,75})/i);
    const instMatch = rawText.match(/((?:institut|universitas|sekolah tinggi|politeknik|fakultas)\s+[^\n\r]{3,80})/i);

    if (extractedImg && !studioLogoDataUrl) {
      studioLogoDataUrl = extractedImg;
      document.getElementById('lbl-logo-status').textContent = 'Dari Template ✓';
    }

    activeTemplateMode = true;
    uploadedTemplateProfile = {
      fileName: file.name,
      docType: detectedType,
      layoutStyle,
      detectedCourse: courseMatch ? courseMatch[1].trim() : '',
      detectedLecturer: lecturerMatch ? lecturerMatch[1].trim() : '',
      detectedInstitution: instMatch ? instMatch[1].trim() : '',
      customHeadings: []
    };

    document.getElementById('st-identity-layout').value = layoutStyle;
    lbl.textContent = `Model ${detectedType.toUpperCase()} ✓`;

    const currentInput = document.getElementById('universal-input').value.trim();
    if (currentInput) {
      await executeDocumentGeneration(currentInput, false);
    } else {
      addConversationBubble(
        'Model Template Dipelajari',
        `<p><strong>Model penulisan dari "${escapeHtml(file.name)}" (${detectedType.toUpperCase()}) siap dijadikan acuan.</strong></p>
         <p class="text-[11px]">${uploadedTemplateProfile.detectedCourse ? `• Mata Kuliah: <strong>${escapeHtml(uploadedTemplateProfile.detectedCourse)}</strong><br/>` : ''}${uploadedTemplateProfile.detectedLecturer ? `• Dosen: <strong>${escapeHtml(uploadedTemplateProfile.detectedLecturer)}</strong><br/>` : ''}${uploadedTemplateProfile.detectedInstitution ? `• Kampus: <strong>${escapeHtml(uploadedTemplateProfile.detectedInstitution)}</strong><br/>` : ''}${extractedImg ? '• Logo kampus dari template otomatis ikut terpasang.<br/>' : ''}Ketik judul &amp; identitas Anda lalu tekan <strong>Buat Sekarang</strong>—seluruh isi akan disusun 100% baru sesuai judul Anda.</p>`,
        true
      );
    }
  } catch {
    lbl.textContent = 'Gagal';
    showToast('Gagal menganalisis template');
  }
}

function handleStudioLogoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    studioLogoDataUrl = ev.target.result;
    document.getElementById('lbl-logo-status').textContent = 'Terpasang ✓';
    if (lastParsedMeta.title) reapplyIdentityLayout();
    else {
      const firstInner = document.querySelector('.pk-page-inner');
      if (firstInner) {
        if (firstInner.innerText.includes('LEMBAR KARYA ILMIAH')) firstInner.innerHTML = '';
        firstInner.insertAdjacentHTML('afterbegin', `<div style="text-align:center;margin-bottom:10pt;"><img src="${studioLogoDataUrl}" alt="Logo" style="max-height:90px;max-width:200px;display:inline-block;" /></div>`);
      }
    }
    showToast('Logo kampus terpasang');
  };
  reader.readAsDataURL(file);
}

// =========================================================================
// PARSER & SINGLE-COMMAND SUBMISSION-READY GENERATOR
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
  const targetPages = pageMatch ? Math.min(Math.max(parseInt(pageMatch[1], 10), 6), 40) : 12;

  let docType = activeTemplateMode ? uploadedTemplateProfile.docType : 'makalah';
  if (/\b(skripsi|tesis|disertasi|thesis)\b/.test(lower)) docType = 'skripsi';
  else if (/\b(jurnal|journal|artikel|imrad)\b/.test(lower)) docType = 'jurnal';
  else if (/\b(proposal|usulan)\b/.test(lower)) docType = 'proposal';
  else if (/\b(makalah)\b/.test(lower)) docType = 'makalah';

  let citationMode = 'both';
  if (/\b(hanya footnote|pakai footnote|dengan footnote|catatan kaki)\b/i.test(lower) && !/\b(bodynote)\b/i.test(lower)) citationMode = 'footnote';
  else if (/\b(hanya bodynote|pakai bodynote|dengan bodynote)\b/i.test(lower) && !/\b(footnote|catatan kaki)\b/i.test(lower)) citationMode = 'bodynote';

  if (/\bb5\b/i.test(lower)) { document.getElementById('st-paper-preset').value = 'b5'; applyPaperPreset(); }
  else if (/\bf4\b/i.test(lower)) { document.getElementById('st-paper-preset').value = 'f4'; applyPaperPreset(); }
  if (/\b(2 kolom|dua kolom)\b/i.test(lower)) document.getElementById('st-layout-col').value = '2col';
  if (/\b(header jurnal|logo kiri)\b/i.test(lower)) document.getElementById('st-identity-layout').value = 'journal-header';
  else if (/\b(nama rata kiri|identitas kiri)\b/i.test(lower)) document.getElementById('st-identity-layout').value = 'top-logo-left-id';

  const stripMeta = (str) => str.replace(/\s+(dengan\s+(pembahasan|footnote|bodynote|catatan kaki|tabel|gambar|referensi)|pakai\s+(footnote|bodynote)|oleh|penulis|nama\s*:|nim\s*:|dosen|mata kuliah|matkul|kertas\s+[a-z0-9]+|\d+\s*(halaman|lembar|hal)).*$/i, '').trim();

  let extractedTitle = '';
  const quotedTitle = prompt.match(/(?:berjudul|judul)\s*[:\-]?\s*["“]([^"”]+)["”]/i);
  const aboutMatch = prompt.match(/(?:berjudul|judul|tentang|mengenai|about|on)\s*[:\-]?\s*["“]?([^"”\n.;]+)["”]?/i);
  if (quotedTitle && quotedTitle[1]) extractedTitle = quotedTitle[1].trim();
  else if (aboutMatch && aboutMatch[1]) extractedTitle = stripMeta(aboutMatch[1]);
  else {
    const cleaned = prompt.replace(/^(tolong\s+)?(buatkan|buat|susunkan|susun|tuliskan|tulis|isi template ini dengan judul|isi lengkap)\s+(seluruh\s+)?(makalah|jurnal|skripsi|proposal|tugas|ppt|presentasi)(\s+ilmiah)?(\s+\d+\s*(halaman|lembar|hal))?(\s+lengkap)?(\s+sesuai\s+template(\s+[^\s]+)*)?\s*/i, '').trim();
    extractedTitle = stripMeta(cleaned);
  }

  const focusMatch = prompt.match(/(?:dengan pembahasan|pembahasan(?:\s+tentang|\s+mengenai|\s+fokus)?|fokus\s+pada|membahas)\s*[:\-]?\s*["“]?([^"”\n.;]+)["”]?/i);
  const topicCore = focusMatch && focusMatch[1] ? focusMatch[1].replace(/\s+(oleh|penulis|nama\s*:|nim\s*:|pakai\s+(footnote|bodynote)|dengan\s+(footnote|bodynote)).*$/i, '').trim() : extractedTitle;

  if (!extractedTitle || extractedTitle.length < 3) {
    if (uploadedContextFiles.length) extractedTitle = `Analisis Komprehensif ${uploadedContextFiles[0].keyTerms.slice(0, 4).join(' ').toUpperCase()}`;
    else extractedTitle = 'Kajian Akademik Terstruktur';
  }

  const finalTopicCore = (topicCore && topicCore.length >= 3) ? topicCore : extractedTitle;
  const authorMatch = prompt.match(/(?:oleh|penulis|nama)\s*[:\-]?\s*([A-Za-z\s.'-]+?)(?=\s*\(|\s*nim|\s*dosen|\s*mata kuliah|\s*di\s|\s*institut|\s*universitas|,|$)/i);
  const nimMatch = prompt.match(/nim\s*[:\-]?\s*([0-9A-Za-z]+)/i);
  const lecturerMatch = prompt.match(/(?:dosen(?:\s+pengampu)?)\s*[:\-]?\s*([A-Za-z\s.,'-]+?)(?=,|\.|mata kuliah|matkul|kampus|institut|universitas|$)/i);
  const courseMatch = prompt.match(/(?:mata kuliah|matkul)\s*[:\-]?\s*([A-Za-z0-9\s.,'-]+?)(?=,|\.|dosen|kampus|institut|universitas|$)/i);
  const instMatch = prompt.match(/(?:institut|universitas|kampus|sekolah tinggi|politeknik|fakultas|prodi|jurusan)\s+[A-Za-z0-9\s.,'-]+/i);

  lastParsedMeta = {
    title: extractedTitle,
    topicCore: finalTopicCore,
    topicKeywords: extractTopKeywords(`${extractedTitle} ${finalTopicCore}`, 8),
    docType,
    docLang: detectTargetLanguage(prompt),
    targetPages,
    citationMode,
    author: authorMatch ? authorMatch[1].trim() : (userProfile.name !== 'Pengguna' ? userProfile.name : ''),
    nim: nimMatch ? nimMatch[1].trim() : '',
    lecturer: lecturerMatch ? lecturerMatch[1].trim() : (activeTemplateMode ? uploadedTemplateProfile.detectedLecturer : ''),
    course: courseMatch ? courseMatch[1].trim() : (activeTemplateMode ? uploadedTemplateProfile.detectedCourse : ''),
    institution: instMatch ? instMatch[0].trim() : (activeTemplateMode ? uploadedTemplateProfile.detectedInstitution : ''),
    wantsTable: /\b(tabel|table|perbandingan|matriks|rekap)\b/i.test(lower)
  };
  return lastParsedMeta;
}

function handleSmartSubmit(e) {
  e.preventDefault();
  const val = document.getElementById('universal-input').value.trim();
  if (!val) return;
  if (/^(cari buku|cari novel|cari jurnal|katalog)\b/i.test(val)) runAsCatalogSearch();
  else if (/^(bedah|jelaskan|apa itu|bagaimana|mengapa|ringkas|jawab)\b/i.test(val) && !/\b(makalah|jurnal|skripsi|proposal|ppt|slide)\b/i.test(val)) runAsInstantAnswer();
  else runAsDocumentBuilder();
}

async function runAsDocumentBuilder() {
  const prompt = document.getElementById('universal-input').value.trim();
  if (!prompt && !uploadedContextFiles.length) return showToast('Ketik perintah Anda terlebih dahulu');
  const effectivePrompt = prompt || `Buatkan makalah lengkap 12 halaman dari file ${uploadedContextFiles[0].name}`;
  lastPromptCommand = effectivePrompt;
  addSearchHistory(effectivePrompt);
  await executeDocumentGeneration(effectivePrompt, false);
  document.getElementById('universal-input').value = '';
}

async function regenerateLastCommand() {
  if (!lastPromptCommand) return resetWorkspaceClean(false);
  variationCounter += 1;
  await executeDocumentGeneration(lastPromptCommand, true);
}

async function executeDocumentGeneration(prompt, isVariation) {
  const btn = document.getElementById('btn-gen-doc');
  if (btn) { btn.disabled = true; btn.textContent = 'Menyusun...'; }
  if (!isVariation) addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);

  const parsed = parseNaturalCommand(prompt);
  const searchQuery = parsed.topicCore !== parsed.title ? `${parsed.title} ${parsed.topicCore}` : parsed.title;
  const { refs } = await fetchGroundedSourcesAndInstitution(searchQuery, parsed.institution, 'both');
  studioVerifiedRefs = refs.length ? refs : studioVerifiedRefs;
  const fileFacts = findRelevantFactsFromFiles(searchQuery, 12);

  const cfg = { ...parsed, refs: studioVerifiedRefs, fileFacts, variation: variationCounter, logoUrl: studioLogoDataUrl };

  // Selalu bangun dokumen 100% bersih & rapi sesuai judul dan gaya model template!
  document.getElementById('doc-editable-body').innerHTML = buildSubmissionReadyAcademicPaper(cfg);

  // Sekaligus bangun Slide PPT yang sinkron
  buildPresentationSlides(true);
  switchStudioMode(/\b(ppt|slide|presentasi)\b/i.test(prompt) ? 'ppt' : 'doc');

  const totalPages = document.querySelectorAll('.pk-page-card').length;
  const wordCount = document.getElementById('doc-editable-body').innerText.split(/\s+/).filter(Boolean).length;
  document.getElementById('doc-page-estimate').textContent = `${totalPages} Halaman Siap Kumpul + ${pptSlidesData.length} Slide PPT (${wordCount} kata)`;

  addConversationBubble(
    'Naskah Siap Dikumpulkan',
    `<p><strong>${parsed.docType.toUpperCase()} "${escapeHtml(parsed.title)}"</strong> telah selesai disusun rapi dalam <strong>${totalPages} halaman</strong> (${wordCount} kata) dengan pembahasan terfokus pada <em>"${escapeHtml(parsed.topicCore)}"</em>, lengkap dengan <strong>Bodynote, Footnote, Nomor Halaman, dan Daftar Pustaka</strong>.</p>
     <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
       <button type="button" onclick="exportPdfFile()" class="px-2.5 py-1 rounded-lg bg-rose-700 text-white font-semibold">⬇ Unduh PDF Siap Kumpul</button>
       <button type="button" onclick="exportDocxFile()" class="px-2.5 py-1 rounded-lg bg-blue-700 text-white font-semibold">⬇ Unduh Word (.DOC)</button>
       <button type="button" onclick="exportPptxFile()" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold">⬇ Unduh PPTX</button>
     </div>`,
    true
  );

  document.getElementById('workspace-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (btn) { btn.disabled = false; btn.textContent = 'Buat Sekarang'; }
}

// =========================================================================
// PROFESSIONAL ACADEMIC COVER, DEEP TITLE-GROUNDED PROSE & FOOTNOTES
// =========================================================================
function renderIdentityCoverBlock(cfg) {
  const mode = document.getElementById('st-identity-layout')?.value || 'cover-center';
  const yearNow = new Date().getFullYear();
  const hasRealAuthor = cfg.author && cfg.author.toLowerCase() !== 'penulis';
  const logoHtml = cfg.logoUrl
    ? `<img src="${cfg.logoUrl}" alt="Logo Resmi" style="max-height: 96px; max-width: 210px; display: inline-block; object-fit: contain;" />`
    : `<div style="display:inline-block; padding: 6pt 12pt; border: 1pt dashed #94a3b8; color: #64748b; font-size: 9pt;">[Area Logo Institusi]</div>`;

  if (mode === 'journal-header') {
    return `
      <div id="doc-identity-block" style="margin-bottom: 14pt; padding-bottom: 10pt; border-bottom: 1.5pt solid #0f172a;">
        <table style="width: 100%; border: none; border-collapse: collapse;">
          <tr>
            <td style="width: 22%; border: none; text-align: center; vertical-align: middle;">${logoHtml}</td>
            <td style="width: 78%; border: none; padding-left: 10pt; vertical-align: middle;">
              <h1 id="doc-main-title" style="font-weight: bold; font-size: 13.5pt; text-transform: uppercase; margin: 0 0 4pt 0;">${escapeHtml(cfg.title)}</h1>
              ${hasRealAuthor ? `<p style="font-size: 10.5pt; font-weight: bold; margin: 0;">${escapeHtml(cfg.author)}${cfg.nim ? ` · NIM: ${escapeHtml(cfg.nim)}` : ''}</p>` : ''}
              <p style="font-size: 9.5pt; color: #334155; margin: 2pt 0 0 0;">${escapeHtml(cfg.institution || 'Institusi Akademik')} · ${yearNow}</p>
            </td>
          </tr>
        </table>
      </div>
    `;
  }

  if (mode === 'top-logo-left-id') {
    return `
      <div id="doc-identity-block" style="padding: 8pt 0;">
        <div style="text-align: center; margin-bottom: 14pt;">${logoHtml}</div>
        <p style="text-align: center; font-weight: bold; font-size: 13pt; text-transform: uppercase;">${escapeHtml(cfg.docType.toUpperCase())}</p>
        <h1 id="doc-main-title" style="text-align: center; font-weight: bold; font-size: 15pt; text-transform: uppercase; line-height: 1.4; margin: 14pt auto;">${escapeHtml(cfg.title)}</h1>
        <div style="margin-top: 24pt; padding-left: 1cm; font-size: 11.5pt; line-height: 1.8;">
          ${hasRealAuthor ? `<p style="font-weight: normal;"><strong>Nama Mahasiswa</strong> : ${escapeHtml(cfg.author)}</p>` : ''}
          ${cfg.nim ? `<p style="font-weight: normal;"><strong>NIM</strong> : ${escapeHtml(cfg.nim)}</p>` : ''}
          ${cfg.course ? `<p style="font-weight: normal;"><strong>Mata Kuliah</strong> : ${escapeHtml(cfg.course)}</p>` : ''}
          ${cfg.lecturer ? `<p style="font-weight: normal;"><strong>Dosen Pengampu</strong> : ${escapeHtml(cfg.lecturer)}</p>` : ''}
        </div>
        <p style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-top: 28pt;">${escapeHtml(cfg.institution || 'INSTITUSI PENDIDIKAN TINGGI')}<br/>${yearNow}</p>
      </div>
    `;
  }

  return `
    <div id="doc-identity-block" style="text-align: center; padding: 8pt 0;">
      <p style="font-weight: bold; font-size: 13.5pt; text-transform: uppercase; margin-bottom: 4pt;">${escapeHtml(cfg.docType.toUpperCase())}</p>
      ${cfg.course ? `<p style="font-size: 11.5pt; font-weight: normal; margin-bottom: 12pt;">Diajukan untuk Memenuhi Tugas Mata Kuliah: <strong>${escapeHtml(cfg.course)}</strong></p>` : ''}
      <h1 id="doc-main-title" style="font-weight: bold; font-size: 15pt; text-transform: uppercase; line-height: 1.45; margin: 16pt auto; max-width: 92%;">${escapeHtml(cfg.title)}</h1>
      <div style="margin: 22pt 0;">${logoHtml}</div>
      ${cfg.lecturer ? `<p style="font-size: 11.5pt; font-weight: normal; margin-top: 10pt;">Dosen Pengampu:<br/><strong>${escapeHtml(cfg.lecturer)}</strong></p>` : ''}
      ${hasRealAuthor || cfg.nim ? `
        <div style="margin-top: 20pt; font-size: 11.5pt;">
          <p style="font-weight: normal;">Disusun Oleh:</p>
          ${hasRealAuthor ? `<p style="font-weight: bold; font-size: 12pt; margin-top: 4pt;">${escapeHtml(cfg.author)}</p>` : ''}
          ${cfg.nim ? `<p style="font-weight: bold;">NIM: ${escapeHtml(cfg.nim)}</p>` : ''}
        </div>
      ` : ''}
      <p style="font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-top: 28pt;">${escapeHtml(cfg.institution || 'INSTITUSI PENDIDIKAN TINGGI')}<br/>${yearNow}</p>
    </div>
  `;
}

function reapplyIdentityLayout() {
  const existing = document.getElementById('doc-identity-block');
  if (!existing || !lastParsedMeta.title) return;
  const temp = document.createElement('div');
  temp.innerHTML = renderIdentityCoverBlock({ ...lastParsedMeta, logoUrl: studioLogoDataUrl });
  const newBlock = temp.querySelector('#doc-identity-block');
  if (newBlock) { existing.replaceWith(newBlock); showToast('Tata letak sampul diperbarui'); }
}

function formatBodynoteText(refObj, pageHint) {
  const yearNow = new Date().getFullYear();
  if (!refObj) return `(Tim Kajian Akademik, ${yearNow}: ${pageHint})`;
  const lastName = (refObj.authors && refObj.authors[0]) ? refObj.authors[0].split(' ').pop() : 'Peneliti';
  return `(${lastName}, ${refObj.year || yearNow}: ${pageHint})`;
}

function formatFootnoteText(refObj, pageHint) {
  const yearNow = new Date().getFullYear();
  if (!refObj) return `Tim Kajian Akademik, <em>Analisis Ilmiah Terstruktur</em> (Jakarta: Pustaka Akademik, ${yearNow}), hlm. ${pageHint}.`;
  const authorFull = (refObj.authors && refObj.authors.length) ? refObj.authors.slice(0, 2).join(' & ') : 'Tim Peneliti';
  return `${authorFull}, "${refObj.title}," <em>${refObj.venue || 'Jurnal Ilmiah Terindeks'}</em> (${refObj.year || yearNow}): hlm. ${pageHint}.`;
}

// Menghasilkan paragraf akademik yang 100% bersih (tidak ada bold acak) dan fokus pada judul & topik
function buildDeepAcademicParagraph(sectionRole, secTitle, cfg, refObj, pIndex, fileFactObj, footnoteNum) {
  const judul = escapeHtml(cfg.title);
  const fokus = escapeHtml(cfg.topicCore || cfg.title);
  const kw1 = escapeHtml(cfg.topicKeywords[0] || cfg.topicCore);
  const kw2 = escapeHtml(cfg.topicKeywords[1] || cfg.title);
  const kw3 = escapeHtml(cfg.topicKeywords[2] || 'tata kelola');
  const pageHint = 15 + ((pIndex * 9) % 135);
  const bodynote = cfg.citationMode !== 'footnote' ? ` ${formatBodynoteText(refObj, pageHint)}` : '';
  const fnSup = cfg.citationMode !== 'bodynote' ? `<sup>${footnoteNum}</sup>` : '';
  const refTitle = refObj && refObj.title ? `"${escapeHtml(refObj.title.slice(0, 88))}"` : `literatur ilmiah mengenai ${fokus}`;
  const refAbs = refObj && refObj.abstract && refObj.abstract.length > 65
    ? escapeHtml(refObj.abstract.split(/[.!?]/)[0].trim().toLowerCase())
    : '';

  if (fileFactObj) {
    return `Berdasarkan data empiris yang tercatat dalam dokumen "${escapeHtml(fileFactObj.fileName)}", ditemukan fakta aktual bahwa ${escapeHtml(fileFactObj.sentence)}${bodynote}.${fnSup} Temuan tersebut menjadi bukti penting dalam menganalisis ${fokus} pada konteks ${judul} sebagaimana diuraikan dalam bagian ${escapeHtml(secTitle)}.`;
  }

  if (sectionRole === 'intro') {
    const introPool = [
      `Perkembangan dinamika keilmuan dan praktik kelembagaan saat ini menempatkan kajian mengenai ${judul} sebagai salah satu topik strategis yang memerlukan telaah komprehensif${bodynote}.${fnSup} Dalam konteks tersebut, pemahaman mendalam terhadap aspek ${fokus} menjadi landasan utama agar setiap kebijakan maupun operasionalisasi di lapangan berjalan selaras dengan prinsip akuntabilitas, efisiensi, dan nilai-nilai normatif yang berlaku.`,
      `Secara empiris, berbagai studi mutakhir seperti yang dipaparkan dalam ${refTitle} menunjukkan bahwa optimalisasi ${kw1} dan ${kw2} masih menghadapi tantangan struktural maupun teknis${bodynote}.${fnSup} ${refAbs ? `Sebagaimana diungkapkan dalam temuan tersebut bahwa ${refAbs}, maka` : 'Oleh karena itu,'} kajian sistematis terhadap ${judul} sangat diperlukan untuk merumuskan kerangka analisis yang terukur serta relevan dengan kebutuhan kontemporer.`,
      `Berdasarkan latar belakang tersebut, makalah ini memfokuskan pembahasan pada tiga pokok utama yang berkaitan langsung dengan ${judul}: pertama, landasan konseptual dan kerangka dasar ${fokus}; kedua, mekanisme implementasi dan integrasi aspek ${kw1} serta ${kw3} dalam praktik nyata; dan ketiga, identifikasi hambatan strategis beserta langkah pengembangannya di masa mendatang${bodynote}.${fnSup}`
    ];
    return introPool[pIndex % introPool.length];
  }

  if (sectionRole === 'closing') {
    const closePool = [
      `Berdasarkan seluruh uraian analitis pada bab-bab sebelumnya, dapat disimpulkan bahwa keberhasilan implementasi ${judul} sangat ditentukan oleh konsistensi penerapan prinsip-prinsip dasar ${fokus} secara menyeluruh${bodynote}.${fnSup} Sinergi antara landasan teoretis, kepatuhan terhadap standar regulasi, serta penguatan kapasitas sumber daya menjadi prasyarat utama dalam mewujudkan kinerja yang berkelanjutan.`,
      `Sebagai rekomendasi praktis dan akademik, para pemangku kepentingan maupun pelaksana di lapangan disarankan untuk melakukan evaluasi berkala terhadap indikator capaian ${kw1} dan ${kw2} dalam kerangka ${fokus}${bodynote}.${fnSup} Penelitian lanjutan juga diharapkan dapat memperluas cakupan pengukuran empiris guna memperkaya khazanah keilmuan terkait ${judul}.`
    ];
    return closePool[pIndex % closePool.length];
  }

  // Pembahasan Inti Bab II (Mendalam & Terstruktur)
  const bodyPool = [
    `Dalam perspektif konseptual, ${fokus} merupakan elemen fundamental yang menopang keseluruhan arsitektur ${judul}${bodynote}.${fnSup} Merujuk pada kajian ${refTitle}, keterkaitan antara variabel ${kw1} dan ${kw2} tidak hanya bersifat administratif, melainkan mencakup keselarasan tujuan strategis, validitas prosedur, serta tanggung jawab etis dalam setiap tahapan pengambilan keputusan.`,
    `Telaah lebih lanjut pada bagian ${escapeHtml(secTitle)} memperlihatkan bahwa penerapan ${fokus} menuntut standar operasional yang jelas agar tidak terjadi penyimpangan antara rumusan normatif dan realisasi di lapangan${bodynote}.${fnSup} ${refAbs ? `Bukti empiris dari studi ${refTitle} mengonfirmasi bahwa ${refAbs}, yang mana` : 'Hal ini menunjukkan bahwa'} penguatan mekanisme kontrol internal dan transparansi informasi berperan krusial dalam meningkatkan efektivitas ${judul}.`,
    `Dari sudut pandang komparatif, integrasi aspek ${kw1}, ${kw2}, dan ${kw3} dalam pengelolaan ${fokus} memberikan dampak signifikan terhadap peningkatan kualitas tata kelola${bodynote}.${fnSup} Tanpa dukungan evaluasi berbasis indikator kinerja yang objektif, upaya pengembangan ${judul} berisiko mengalami stagnasi dan sulit beradaptasi dengan perubahan lingkungan strategis.`,
    `Sintesis berbagai temuan ilmiah mengenai ${fokus} menegaskan perlunya pendekatan holistik yang memadukan landasan teoretis yang kokoh dengan inovasi tata kelola yang adaptif${bodynote}.${fnSup} Dengan menempatkan prinsip akuntabilitas dan kemanfaatan nyata sebagai orientasi utama, implementasi ${judul} dapat memberikan kontribusi terukur baik secara konseptual maupun praktis.`
  ];
  return bodyPool[pIndex % bodyPool.length];
}

function buildStructuredAnalysisTable(cfg) {
  const kw1 = escapeHtml(cfg.topicKeywords[0] || cfg.topicCore);
  const kw2 = escapeHtml(cfg.topicKeywords[1] || cfg.title);
  const kw3 = escapeHtml(cfg.topicKeywords[2] || 'Evaluasi Kinerja');
  return `
    <div style="margin: 8pt 0; break-inside: avoid;">
      <p style="font-weight: bold; font-size: 10pt; margin-bottom: 4pt; text-align: left;">Tabel 1. Matriks Analisis Komponen ${escapeHtml(cfg.topicCore)}</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 9pt; font-weight: normal;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #0f172a; padding: 4pt; text-align: center; font-weight: bold; width: 7%;">No</th>
            <th style="border: 1px solid #0f172a; padding: 4pt; text-align: left; font-weight: bold; width: 28%;">Dimensi Kajian</th>
            <th style="border: 1px solid #0f172a; padding: 4pt; text-align: left; font-weight: bold; width: 40%;">Implementasi dalam ${escapeHtml(cfg.title.slice(0, 40))}</th>
            <th style="border: 1px solid #0f172a; padding: 4pt; text-align: left; font-weight: bold; width: 25%;">Indikator Capaian</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #475569; padding: 4pt; text-align: center;">1</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Landasan ${kw1}</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Penyelarasan konsep dasar dan kepatuhan regulasi pada ${escapeHtml(cfg.topicCore)}</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Validitas normatif &amp; prosedur</td>
          </tr>
          <tr>
            <td style="border: 1px solid #475569; padding: 4pt; text-align: center;">2</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Tata Kelola ${kw2}</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Optimalisasi mekanisme kerja, transparansi, dan akuntabilitas operasional</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Efektivitas &amp; kualitas output</td>
          </tr>
          <tr>
            <td style="border: 1px solid #475569; padding: 4pt; text-align: center;">3</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Penguatan ${kw3}</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Pengawasan berkala serta mitigasi risiko berkelanjutan</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Keberlanjutan kinerja terukur</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

function buildSubmissionReadyAcademicPaper(cfg) {
  const yearNow = new Date().getFullYear();
  const refs = cfg.refs || [];
  const fileFacts = cfg.fileFacts || [];
  const pagesOut = [createPhysicalPageHtml(renderIdentityCoverBlock(cfg), '', true, '')];

  if (cfg.docType !== 'jurnal') {
    pagesOut.push(createPhysicalPageHtml(`
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 14pt;">KATA PENGANTAR</h2>
      <p style="text-indent: 1cm; margin-bottom: 10pt; text-align: justify; font-weight: normal;">Puji syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas limpahan rahmat dan karunia-Nya sehingga ${escapeHtml(cfg.docType)} yang berjudul <strong>"${escapeHtml(cfg.title)}"</strong> ini dapat diselesaikan dengan baik dan tepat waktu.</p>
      <p style="text-indent: 1cm; margin-bottom: 10pt; text-align: justify; font-weight: normal;">Penyusunan karya tulis ini bertujuan untuk mengkaji secara mendalam mengenai ${escapeHtml(cfg.topicCore)}${cfg.course ? ` sekaligus memenuhi salah satu tugas akademik pada mata kuliah ${escapeHtml(cfg.course)}` : ''}. Penulis mengucapkan terima kasih kepada ${cfg.lecturer ? `Bapak/Ibu ${escapeHtml(cfg.lecturer)} selaku dosen pengampu serta ` : ''}semua pihak yang telah memberikan dukungan dan referensi ilmiah dalam penyusunan naskah ini.</p>
      <p style="text-indent: 1cm; margin-bottom: 10pt; text-align: justify; font-weight: normal;">Penulis menyadari bahwa karya tulis ini masih terbuka untuk penyempurnaan lebih lanjut. Oleh karena itu, kritik dan saran yang konstruktif sangat penulis harapkan demi peningkatan kualitas kajian akademik di masa mendatang.</p>
      <div style="text-align: right; margin-top: 26pt; font-weight: normal;">
        <p>${escapeHtml(cfg.institution || 'Indonesia')}, ${yearNow}</p>
        <p style="font-weight: bold; margin-top: 28pt;">${escapeHtml(cfg.author || 'Penyusun')}</p>
      </div>
    `, 'i', false, ''));
  }

  const chapterOutline = cfg.docType === 'jurnal'
    ? [
        { role: 'intro', title: '1. PENDAHULUAN', subs: ['1.1 Latar Belakang dan Rumusan Masalah'] },
        { role: 'body', title: '2. TINJAUAN PUSTAKA', subs: [`2.1 Landasan Konseptual ${cfg.topicCore}`] },
        { role: 'body', title: '3. HASIL DAN PEMBAHASAN', subs: [`3.1 Analisis Mendalam ${cfg.title}`, `3.2 Implementasi dan Evaluasi ${cfg.topicCore}`] },
        { role: 'closing', title: '4. SIMPULAN DAN SARAN', subs: ['4.1 Simpulan dan Rekomendasi'] }
      ]
    : [
        { role: 'intro', title: 'BAB I PENDAHULUAN', subs: ['1.1 Latar Belakang Masalah', '1.2 Rumusan Masalah dan Tujuan Kajian'] },
        { role: 'body', title: 'BAB II PEMBAHASAN', subs: [`2.1 Konsep Dasar dan Landasan ${cfg.topicCore}`, `2.2 Analisis Mendalam ${cfg.title}`, `2.3 Strategi Implementasi dan Evaluasi ${cfg.topicCore}`] },
        { role: 'closing', title: 'BAB III PENUTUP', subs: ['3.1 Simpulan', '3.2 Saran'] }
      ];

  const desiredContentPages = Math.max(5, (cfg.targetPages || 12) - (cfg.docType === 'jurnal' ? 2 : 4));
  const allSubUnits = [];
  chapterOutline.forEach(chap => chap.subs.forEach(sub => allSubUnits.push({ role: chap.role, chapTitle: chap.title, subTitle: sub })));

  const contentPagesData = [];
  let paraCounter = 0;
  let fnCounter = 1;

  for (let p = 0; p < desiredContentPages; p++) {
    const unit = allSubUnits[Math.min(Math.floor((p / desiredContentPages) * allSubUnits.length), allSubUnits.length - 1)];
    const prevUnit = p > 0 ? allSubUnits[Math.min(Math.floor(((p - 1) / desiredContentPages) * allSubUnits.length), allSubUnits.length - 1)] : null;
    const showChap = !prevUnit || prevUnit.chapTitle !== unit.chapTitle;
    const showSub = !prevUnit || prevUnit.subTitle !== unit.subTitle;

    let pageHtml = '';
    if (showChap) pageHtml += `<h2 style="text-align: center; font-weight: bold; font-size: 12pt; margin-bottom: 10pt; text-transform: uppercase;">${escapeHtml(unit.chapTitle)}</h2>`;
    if (showSub) pageHtml += `<h3 style="font-weight: bold; font-size: 11.5pt; margin-top: 6pt; margin-bottom: 6pt; text-align: left;">${escapeHtml(unit.subTitle)}</h3>`;

    const pageFns = [];
    const isTablePage = p === Math.floor(desiredContentPages / 2) && (cfg.wantsTable || cfg.targetPages >= 8);
    const parasCount = isTablePage ? 2 : 3;

    for (let k = 0; k < parasCount; k++) {
      const refObj = refs[paraCounter % Math.max(refs.length, 1)];
      const factObj = (k === 0 && p < fileFacts.length) ? fileFacts[p] : null;
      const paraBody = buildDeepAcademicParagraph(unit.role, unit.subTitle, cfg, refObj, paraCounter + cfg.variation, factObj, fnCounter);
      pageHtml += `<p style="text-indent: 1cm; margin-bottom: 7pt; text-align: justify; font-weight: normal;">${paraBody}</p>`;
      if (cfg.citationMode !== 'bodynote') {
        pageFns.push(`<div><sup>${fnCounter}</sup> ${formatFootnoteText(refObj, 15 + ((paraCounter * 9) % 135))}</div>`);
        fnCounter += 1;
      }
      paraCounter += 1;
    }

    if (isTablePage) {
      pageHtml += buildStructuredAnalysisTable(cfg);
    }

    contentPagesData.push({ pageNumber: p + 1, chapTitle: unit.chapTitle, subTitle: unit.subTitle, showChap, showSub, html: pageHtml, footnotesHtml: pageFns.join('') });
  }

  if (cfg.docType !== 'jurnal') {
    const tocLines = contentPagesData.filter(pg => pg.showChap || pg.showSub).map(pg => pg.showChap
      ? `<div style="display:flex;justify-content:space-between;font-weight:bold;margin-top:4pt;"><span>${escapeHtml(pg.chapTitle)}</span><span>${pg.pageNumber}</span></div>`
      : `<div style="display:flex;justify-content:space-between;font-weight:normal;padding-left:14pt;"><span>${escapeHtml(pg.subTitle)}</span><span>${pg.pageNumber}</span></div>`
    ).join('');
    pagesOut.push(createPhysicalPageHtml(`
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 12pt;">DAFTAR ISI</h2>
      <div style="font-size: 11pt; line-height: 1.75;">
        <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>HALAMAN SAMPUL</span><span>i</span></div>
        <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>KATA PENGANTAR</span><span>ii</span></div>
        <div style="display:flex;justify-content:space-between;font-weight:bold;"><span>DAFTAR ISI</span><span>iii</span></div>
        ${tocLines}
        <div style="display:flex;justify-content:space-between;font-weight:bold;margin-top:4pt;"><span>DAFTAR PUSTAKA</span><span>${contentPagesData.length + 1}</span></div>
      </div>
    `, 'iii', false, ''));
  }

  contentPagesData.forEach(pg => pagesOut.push(createPhysicalPageHtml(pg.html, String(pg.pageNumber), false, pg.footnotesHtml)));

  const bibHtml = refs.length
    ? refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 6pt; font-weight: normal; text-align: left;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('')
    : `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 6pt; font-weight: normal;">Tim Kajian Akademik (${yearNow}). <em>${escapeHtml(cfg.title)}</em>. Jakarta: Pustaka Akademik Terindeks.</p>`;
  pagesOut.push(createPhysicalPageHtml(`<h2 style="text-align: center; font-weight: bold; font-size: 12pt; margin-bottom: 12pt; text-transform: uppercase;">DAFTAR PUSTAKA</h2>${bibHtml}`, String(contentPagesData.length + 1), false, ''));

  return pagesOut.join('');
}

// =========================================================================
// PPT SLIDE BUILDER & EXPORTS
// =========================================================================
function buildPresentationSlides(silent = false) {
  const titleEl = document.getElementById('doc-main-title');
  const title = (titleEl && titleEl.innerText.trim()) || lastParsedMeta.title || 'Presentasi Akademik';
  const focusTopic = lastParsedMeta.topicCore || title;
  const authorLine = lastParsedMeta.author ? `${lastParsedMeta.author}${lastParsedMeta.nim ? ` (NIM: ${lastParsedMeta.nim})` : ''}` : '';
  const allParas = Array.from(document.querySelectorAll('.pk-page-inner p')).map(p => p.innerText.trim()).filter(t => t.length > 80 && !/^puji syukur/i.test(t) && !/^disusun oleh/i.test(t) && !/^penyusunan karya/i.test(t));
  const cleanBullet = (txt, fb) => txt ? (txt.split(/[.!?]/)[0].trim() + '.') : fb;

  pptSlidesData = [
    { title: title.toUpperCase(), bullets: [authorLine, lastParsedMeta.course ? `Mata Kuliah: ${lastParsedMeta.course}` : '', lastParsedMeta.institution || `Tahun ${new Date().getFullYear()}`].filter(Boolean), tableRows: null },
    { title: `1. Latar Belakang: ${focusTopic.slice(0, 42)}`, bullets: [cleanBullet(allParas[0], `Urgensi kajian ${focusTopic}.`), cleanBullet(allParas[1], `Rumusan masalah dalam ${title}.`)], tableRows: null },
    { title: '2. Landasan Teori & Referensi Terindeks', bullets: studioVerifiedRefs.slice(0, 3).map(r => `${r.title.slice(0, 90)} (${(r.authors && r.authors[0]) || 'Peneliti'}, ${r.year})`), tableRows: null },
    { title: `3. Matriks Analisis ${focusTopic.slice(0, 36)}`, bullets: [], tableRows: [['Dimensi Kajian', 'Implementasi', 'Indikator Capaian'], [`Landasan ${lastParsedMeta.topicKeywords[0] || 'Utama'}`, 'Penyelarasan regulasi', 'Validitas normatif'], [`Tata Kelola ${lastParsedMeta.topicKeywords[1] || 'Sistem'}`, 'Akuntabilitas operasional', 'Kualitas terukur']] },
    { title: '4. Simpulan & Rekomendasi', bullets: [cleanBullet(allParas[allParas.length - 1], `Kesimpulan utama mengenai ${focusTopic}.`), 'Rekomendasi pengembangan berkelanjutan.'], tableRows: null }
  ];

  renderPptCardsOnly();
  if (!silent) { switchStudioMode('ppt'); showToast('Slide PPT diperbarui'); }
}

function renderPptCardsOnly() {
  const container = document.getElementById('ppt-slides-list');
  container.innerHTML = pptSlidesData.map((sl, idx) => {
    const tblHtml = sl.tableRows ? `
      <div class="space-y-1 pt-1">
        <div class="flex justify-between text-[11px] font-semibold text-teal-700"><span>Tabel Slide:</span><div class="flex gap-1"><button type="button" onclick="pptSlidesData[${idx}].tableRows.push(new Array(pptSlidesData[${idx}].tableRows[0].length).fill('Baru'));renderPptCardsOnly()" class="px-2 py-0.5 rounded bg-teal-700 text-white">+ Baris</button><button type="button" onclick="pptSlidesData[${idx}].tableRows=null;renderPptCardsOnly()" class="px-2 py-0.5 rounded border themed-border text-rose-600">Hapus</button></div></div>
        <table class="w-full border-collapse text-[11px]">${sl.tableRows.map((row, rIdx) => `<tr>${row.map((cell, cIdx) => `<td class="border themed-border p-1"><input type="text" value="${escapeHtml(cell)}" onchange="pptSlidesData[${idx}].tableRows[${rIdx}][${cIdx}]=this.value" class="w-full bg-transparent outline-none" /></td>`).join('')}</tr>`).join('')}</table>
      </div>` : `<button type="button" onclick="pptSlidesData[${idx}].tableRows=[['Aspek','Uraian','Hasil'],['Poin 1','Data 1','Sesuai']];renderPptCardsOnly()" class="px-2.5 py-1 rounded-lg border themed-border themed-subtle text-[11px] font-semibold">+ Tambah Tabel di Slide</button>`;

    return `
      <div class="themed-card border rounded-2xl p-3 space-y-2 text-xs">
        <div class="flex justify-between font-bold text-teal-700"><span>Slide ${idx + 1}</span><button type="button" onclick="pptSlidesData.splice(${idx},1);renderPptCardsOnly()" class="text-rose-600">Hapus</button></div>
        <input type="text" value="${escapeHtml(sl.title)}" onchange="pptSlidesData[${idx}].title=this.value" class="w-full h-9 px-3 rounded-lg border themed-border themed-subtle font-bold" />
        <textarea rows="2" onchange="pptSlidesData[${idx}].bullets=this.value.split('\\n').filter(Boolean)" class="w-full p-2 rounded-lg border themed-border themed-subtle">${escapeHtml((sl.bullets || []).join('\n'))}</textarea>
        ${tblHtml}
      </div>`;
  }).join('');
}

function addBlankSlide() { pptSlidesData.push({ title: 'Slide Baru', bullets: ['Poin penjelasan'], tableRows: null }); renderPptCardsOnly(); }
function addTableSlide() { pptSlidesData.push({ title: 'Tabel Data', bullets: [], tableRows: [['Aspek', 'Uraian', 'Hasil'], ['Poin 1', 'Keterangan 1', 'Sesuai']] }); renderPptCardsOnly(); switchStudioMode('ppt'); }

function exportPptxFile() {
  if (!window.PptxGenJS) return;
  if (!pptSlidesData.length) buildPresentationSlides(true);
  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  const pals = { 'academic-teal': { bg: 'F8FAFC', header: '0F766E', title: '0F172A', text: '334155' }, 'corporate-navy': { bg: 'FFFFFF', header: '1E3A8A', title: '0F172A', text: '1E293B' }, 'emerald-green': { bg: 'F6FBF9', header: '065F46', title: '064E3B', text: '1F2937' }, 'minimal-slate': { bg: 'FFFFFF', header: '334155', title: '090D16', text: '475569' }, 'dark-executive': { bg: '0F172A', header: '0D9488', title: 'F8FAFC', text: 'CBD5E1' } };
  const pal = pals[document.getElementById('ppt-theme-select').value] || pals['academic-teal'];
  const logoPos = document.getElementById('ppt-logo-pos')?.value || 'top-right';

  pptSlidesData.forEach((sl, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: pal.bg };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.14, fill: { color: pal.header } });
    if (studioLogoDataUrl && logoPos !== 'none') {
      const logoX = logoPos === 'top-left' ? 0.5 : logoPos === 'top-center' ? 4.55 : 8.75;
      slide.addImage({ data: studioLogoDataUrl, x: logoX, y: 0.22, w: 0.85, h: 0.85, sizing: { type: 'contain', w: 0.85, h: 0.85 } });
    }
    const titleY = idx === 0 ? 1.8 : 0.35;
    slide.addText(sl.title, { x: 0.6, y: titleY, w: 8.0, h: idx === 0 ? 1.2 : 0.65, fontSize: idx === 0 ? 24 : 20, bold: true, color: idx === 0 ? pal.title : pal.header, align: idx === 0 ? 'center' : 'left' });
    let curY = idx === 0 ? 3.2 : 1.15;
    if (sl.bullets && sl.bullets.length) {
      slide.addText(idx === 0 ? sl.bullets.join('\n') : sl.bullets.map(b => ({ text: b, options: { bullet: true, breakLine: true } })), { x: 0.6, y: curY, w: 8.6, h: 3.5, fontSize: 15, color: pal.text, align: idx === 0 ? 'center' : 'left' });
      curY += 1.5;
    }
    if (sl.tableRows && sl.tableRows.length) {
      slide.addTable(sl.tableRows.map((r, rIdx) => r.map(c => ({ text: String(c), options: { bold: rIdx === 0, color: rIdx === 0 ? 'FFFFFF' : '0F172A', fill: { color: rIdx === 0 ? pal.header : 'F1F5F9' }, fontSize: 12 } }))), { x: 0.6, y: curY, w: 8.8 });
    }
  });
  pptx.writeFile({ fileName: `${(lastParsedMeta.title || 'Presentasi').slice(0, 30).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Presentasi'}.pptx` });
  showToast('File .PPTX diunduh');
}

function exportPdfFile() {
  const body = document.getElementById('doc-editable-body');
  if (!body || !window.html2pdf) return window.print();
  const g = getPaperGeometry();
  const safeFile = (lastParsedMeta.title || 'Dokumen').slice(0, 30).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Dokumen';
  const cards = body.querySelectorAll('.pk-page-card');
  cards.forEach(c => { c.style.margin = '0'; c.style.boxShadow = 'none'; });
  window.html2pdf().set({ margin: 0, filename: `${safeFile}.pdf`, image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: [g.wMm, g.hMm], orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'] } }).from(body).save().then(() => {
    cards.forEach(c => { c.style.margin = '0 auto 14px auto'; c.style.boxShadow = '0 2px 10px rgba(0,0,0,0.08)'; });
    showToast('File .PDF siap kumpul diunduh');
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
    return `<div>${inner}${fn ? `<div style="border-top:1px solid #334155;margin-top:8pt;padding-top:4pt;font-size:8.5pt;">${fn}</div>` : ''}${num ? `<p style="text-align:center;font-size:10pt;margin-top:6pt;">${escapeHtml(num)}</p>` : ''}</div>${idx < cards.length - 1 ? `<br clear="all" style="page-break-before:always;" />` : ''}`;
  }).join('');
  const wordHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'><head><meta charset='utf-8'><style>@page Section1{size:${g.wMm}mm ${g.hMm}mm;margin:${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm;}div.Section1{page:Section1;}body{font-family:${g.font};font-size:12pt;line-height:1.5;}</style></head><body><div class='Section1'>${pagesWordHtml}</div></body></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' }));
  a.download = `${safeFile}.doc`;
  a.click();
  showToast('File Word (.DOC) siap kumpul diunduh');
}

function exportXlsxFile() {
  if (!window.XLSX) return;
  const wb = window.XLSX.utils.book_new();
  const refRows = [['No', 'Judul', 'Penulis', 'Tahun', 'Jurnal/Penerbit', 'DOI/URL']];
  (studioVerifiedRefs.length ? studioVerifiedRefs : savedShelf).forEach((r, i) => refRows.push([i + 1, r.title, (r.authors || []).join(', '), r.year, r.venue, r.doi || r.url]));
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(refRows), 'Referensi');
  window.XLSX.writeFile(wb, 'Referensi-PustakaKita.xlsx');
}

function toggleAdvancedStudioOptions() { document.getElementById('studio-advanced-box').classList.toggle('hidden'); }
function switchStudioMode(mode) {
  document.getElementById('studio-pane-doc').classList.toggle('hidden', mode !== 'doc');
  document.getElementById('studio-pane-ppt').classList.toggle('hidden', mode !== 'ppt');
  document.getElementById('stmode-doc').className = mode === 'doc' ? 'px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold' : 'px-3 py-1.5 rounded-lg themed-subtle border themed-border font-semibold';
  document.getElementById('stmode-ppt').className = mode === 'ppt' ? 'px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold' : 'px-3 py-1.5 rounded-lg themed-subtle border themed-border font-semibold';
}
function applyPaperPreset() {
  const p = document.getElementById('st-paper-preset').value;
  document.getElementById('custom-paper-dims').classList.toggle('hidden', p !== 'custom');
  if (p === 'a4') { document.getElementById('st-width-mm').value = 210; document.getElementById('st-height-mm').value = 297; }
  else if (p === 'b5') { document.getElementById('st-width-mm').value = 176; document.getElementById('st-height-mm').value = 250; }
  else if (p === 'f4') { document.getElementById('st-width-mm').value = 215; document.getElementById('st-height-mm').value = 330; }
  syncSheetTypography();
}
function syncSheetTypography() {
  const g = getPaperGeometry();
  document.querySelectorAll('.pk-page-card').forEach(c => { c.style.width = `${g.wMm}mm`; c.style.height = `${g.hMm}mm`; c.style.padding = `${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm`; c.style.fontFamily = g.isAr ? "'Amiri', serif" : g.font; });
}
function execDocCmd(cmd) { document.getElementById('doc-editable-body').focus(); document.execCommand(cmd, false, null); }
function setPaperLineSpacing(v) { document.querySelectorAll('.pk-page-card').forEach(c => c.style.lineHeight = v); }
function insertCustomTableIntoPaper() {
  const inners = document.querySelectorAll('.pk-page-inner');
  const target = inners[Math.min(3, inners.length - 1)];
  if (target) { target.insertAdjacentHTML('beforeend', `<div style="margin:8pt 0;break-inside:avoid;"><table style="width:100%;border-collapse:collapse;font-size:9.5pt;"><tr><th style="border:1px solid #0f172a;padding:4pt;font-weight:bold;">No</th><th style="border:1px solid #0f172a;padding:4pt;font-weight:bold;">Aspek</th><th style="border:1px solid #0f172a;padding:4pt;font-weight:bold;">Uraian</th></tr><tr><td style="border:1px solid #475569;padding:4pt;text-align:center;">1</td><td style="border:1px solid #475569;padding:4pt;">Data 1</td><td style="border:1px solid #475569;padding:4pt;">Keterangan 1</td></tr></table></div>`); showToast('Tabel ditambahkan'); }
}
function insertPageBreakIntoPaper() {
  const nextNum = document.querySelectorAll('.pk-page-card').length + 1;
  document.getElementById('doc-editable-body').insertAdjacentHTML('beforeend', createPhysicalPageHtml(`<h3 style="font-weight:bold;margin-bottom:8pt;">Lanjutan Pembahasan</h3><p style="text-indent:1cm;font-weight:normal;">Tuliskan lanjutan materi di sini...</p>`, String(nextNum), false, ''));
}
function addConversationBubble(sender, htmlContent, isAssistant) {
  const thread = document.getElementById('conversation-thread');
  if (!thread) return;
  const div = document.createElement('div');
  div.className = isAssistant ? 'p-2.5 rounded-xl bg-teal-700/10 border border-teal-700/20 space-y-1' : 'p-2.5 rounded-xl themed-subtle border themed-border';
  div.innerHTML = `<div class="font-bold text-[11px] ${isAssistant ? 'text-teal-800 dark:text-teal-300' : ''}">${escapeHtml(sender)}</div><div>${htmlContent}</div>`;
  thread.appendChild(div);
  thread.scrollTop = thread.scrollHeight;
}
// === END OF STUDIO.JS ===
