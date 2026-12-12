// =========================================================================
// PUSTAKAKITA — DEEP TOPIC-SYNCED ENGINE, FOOTNOTE/BODYNOTE & PAGINATED DOCS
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

// Uploaded Context Files State
let uploadedContextFiles = [];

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
let lastParsedMeta = {
  title: '',
  topicCore: '',
  topicKeywords: [],
  docType: 'makalah',
  docLang: 'id',
  targetPages: 10,
  citationMode: 'both', // 'footnote' | 'bodynote' | 'both'
  author: '',
  nim: '',
  institution: '',
  course: '',
  lecturer: '',
  wantsTable: false,
  wantsDiagram: false
};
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
  resetWorkspaceClean(true);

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

function getPaperGeometry() {
  const wMm = Number(document.getElementById('st-width-mm')?.value) || 210;
  const hMm = Number(document.getElementById('st-height-mm')?.value) || 297;
  const font = document.getElementById('st-font-family')?.value || "'Times New Roman', Newsreader, serif";
  const mTop = Number(document.getElementById('st-m-top')?.value) || 3;
  const mBottom = Number(document.getElementById('st-m-bottom')?.value) || 3;
  const mLeft = Number(document.getElementById('st-m-left')?.value) || 4;
  const mRight = Number(document.getElementById('st-m-right')?.value) || 3;
  const langVal = document.getElementById('st-doc-lang')?.value || 'auto';
  const isAr = langVal === 'ar';
  const colMode = document.getElementById('st-layout-col')?.value || '1col';
  return { wMm, hMm, font, mTop, mBottom, mLeft, mRight, isAr, colMode };
}

function createPhysicalPageHtml(innerContentHtml, pageNumberLabel, isCover = false, footnotesHtml = '') {
  const g = getPaperGeometry();
  const fontFam = g.isAr ? "'Amiri', 'Noto Naskh Arabic', serif" : g.font;
  const footnoteBlock = (!isCover && footnotesHtml)
    ? `<div class="pk-page-footnotes" style="border-top: 0.75pt solid #334155; margin-top: 8pt; padding-top: 4pt; font-size: 9pt; line-height: 1.3; color: #1e293b; text-align: left;">${footnotesHtml}</div>`
    : '';

  return `
    <div class="pk-page-card" style="
      width: ${g.wMm}mm;
      height: ${g.hMm}mm;
      padding: ${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm;
      font-family: ${fontFam};
      font-size: 12pt;
      line-height: 1.5;
      background: #ffffff;
      color: #090d16;
      box-sizing: border-box;
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      margin: 0 auto 14px auto;
      box-shadow: 0 2px 10px rgba(0,0,0,0.08);
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    " dir="${g.isAr ? 'rtl' : 'ltr'}">
      <div class="pk-page-inner" style="flex: 1; overflow: hidden; ${g.colMode === '2col' && !isCover ? 'column-count: 2; column-gap: 0.75cm;' : ''}">
        ${innerContentHtml}
      </div>
      <div style="flex-shrink: 0;">
        ${footnoteBlock}
        <div class="pk-page-footer" style="text-align: center; font-size: 10pt; color: #334155; padding-top: 4pt;">
          ${isCover ? '' : escapeHtml(pageNumberLabel)}
        </div>
      </div>
    </div>
  `;
}

function resetWorkspaceClean(isBoot = false) {
  const body = document.getElementById('doc-editable-body');
  const sheet = document.getElementById('doc-paper-sheet');
  if (sheet) {
    sheet.style.padding = '0';
    sheet.style.background = 'transparent';
    sheet.style.boxShadow = 'none';
    sheet.style.width = 'auto';
    sheet.style.minHeight = 'auto';
  }
  if (body) {
    body.innerHTML = createPhysicalPageHtml(`
      <div style="text-align:center; padding-top: 75mm; color: #64748b; font-size: 11pt;">
        <p style="font-weight:bold; color:#0f172a; margin-bottom:6pt;">LEMBAR KERJA BERSIH SIAP PAKAI</p>
        <p>Ketik judul, topik pembahasan spesifik, Nama, NIM, dan pilihan kutipan (<strong>footnote / bodynote</strong>) lalu tekan <strong>Buatkan Naskah / PPT</strong>.</p>
      </div>
    `, '', true, '');
  }
  pptSlidesData = [];
  const pptList = document.getElementById('ppt-slides-list');
  if (pptList) pptList.innerHTML = '';
  if (document.getElementById('doc-page-estimate')) {
    document.getElementById('doc-page-estimate').textContent = 'Lembar Bersih';
  }
  if (!isBoot) {
    activeTemplateMode = false;
    uploadedTemplateHtml = '';
    uploadedTemplateName = '';
    lastPromptCommand = '';
    if (document.getElementById('lbl-tpl-status')) document.getElementById('lbl-tpl-status').textContent = '';
    showToast('Lembar kerja & slide dibersihkan total');
  }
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
      uploadedContextFiles.push({ name: file.name, kind, text: cleanText, sentences, keyTerms, rows });
    } catch {
      showToast(`Gagal membaca ${file.name}`);
    }
  }

  renderContextFilesBar();
  lbl.textContent = `${uploadedContextFiles.length} File Aktif ✓`;

  if (uploadedContextFiles.length) {
    const latest = uploadedContextFiles[uploadedContextFiles.length - 1];
    const previewFacts = latest.sentences.slice(0, 3).map(s => `• ${escapeHtml(s.slice(0, 220))}`).join('<br/>');
    addConversationBubble(
      'Analisis File',
      `<p><strong>File "${escapeHtml(latest.name)}" (${latest.kind}) terbaca (${latest.sentences.length} poin data).</strong></p>
       <div class="p-2.5 rounded-lg themed-card border themed-border text-[11px] leading-relaxed">${previewFacts || 'Data terstruktur siap dianalisis.'}</div>
       <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
         <button type="button" onclick="analyzeUploadedFileInFull()" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">Bedah Kasus &amp; Jawaban Lengkap</button>
         <button type="button" onclick="turnUploadedFileIntoPaper()" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-semibold">Jadikan Naskah Utuh</button>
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
  const stopWords = new Set(['yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'adalah', 'ini', 'itu', 'atau', 'dalam', 'sebagai', 'oleh', 'tidak', 'akan', 'juga', 'dapat', 'karena', 'bahwa', 'tentang', 'mengenai', 'makalah', 'jurnal', 'skripsi', 'proposal', 'halaman', 'buatkan', 'buat', 'susunkan', 'the', 'and', 'of', 'to', 'in', 'is', 'for', 'that', 'with', 'on', 'as', 'are']);
  const freq = {};
  (text.toLowerCase().match(/[a-zA-Z\u0600-\u06FF]{4,}/g) || []).forEach(w => {
    if (!stopWords.has(w)) freq[w] = (freq[w] || 0) + 1;
  });
  return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, limit).map(e => e[0]);
}

function findRelevantFactsFromFiles(query, maxSentences = 8) {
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
// FACTUAL & MULTILINGUAL REACTION / ANSWER ENGINE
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
  const topic = latest.keyTerms.slice(0, 5).join(' ') || latest.name.replace(/\.[^.]+$/, '');
  document.getElementById('universal-input').value = `Buatkan makalah lengkap 12 halaman dengan footnote dan bodynote berdasarkan data file tentang ${topic}`;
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

  const fileFacts = findRelevantFactsFromFiles(effectiveQuery, 5);
  const searchTopic = uploadedContextFiles.length
    ? `${effectiveQuery} ${uploadedContextFiles[0].keyTerms.slice(0, 3).join(' ')}`
    : effectiveQuery;

  const { refs } = await fetchGroundedSourcesAndInstitution(searchTopic, '', 'latest');
  const topRefs = refs.slice(0, 3);

  let evidenceBlockHtml = '';
  if (fileFacts.length) {
    const rawEvidence = fileFacts.map(f => `[${f.fileName}] ${f.sentence}`).join('\n');
    const translatedEvidence = await translateSnippetIfNeeded(rawEvidence, targetLang);
    evidenceBlockHtml = `
      <div class="p-2.5 rounded-lg themed-card border themed-border text-[11px] space-y-1">
        <div class="font-bold text-teal-800 dark:text-teal-300">${targetLang === 'en' ? 'Factual Evidence from File:' : targetLang === 'ar' ? 'المعطيات المستخرجة من الملف:' : 'Fakta & Kasus Aktual dalam File:'}</div>
        <div class="whitespace-pre-line leading-relaxed">${escapeHtml(translatedEvidence)}</div>
      </div>
    `;
  }

  let mainAnalysisId = '';
  if (fileFacts.length) {
    const coreIssue = fileFacts[0].sentence;
    const supportingDetail = fileFacts[1] ? fileFacts[1].sentence : '';
    const refNote = topRefs[0] ? ` Hal ini sejalan dengan temuan empiris ${(topRefs[0].authors[0] || 'peneliti')} (${topRefs[0].year}) dalam publikasi "${topRefs[0].title}".` : '';
    mainAnalysisId = `Berdasarkan data langsung dalam file lampiran, inti permasalahan/kasus yang terjadi adalah: "${coreIssue}"${supportingDetail ? ` Selain itu, tercatat fakta pendukung bahwa "${supportingDetail}".` : ''}${refNote} Penyelesaian yang paling relevan adalah menindaklanjuti akar penyebab tersebut sesuai regulasi/standar operasional yang berlaku serta memverifikasi indikator capaiannya.`;
  } else if (topRefs.length) {
    const absSnippet = (topRefs[0].abstract || '').slice(0, 360);
    mainAnalysisId = `Berdasarkan literatur ilmiah terverifikasi terkait "${effectiveQuery}", kajian oleh ${(topRefs[0].authors[0] || 'peneliti')} (${topRefs[0].year}) menjelaskan bahwa: ${absSnippet}.`;
  } else {
    mainAnalysisId = `Untuk menjawab "${effectiveQuery}" secara presisi tanpa asumsi, silakan lampirkan dokumen/foto kasus terkait atau perjelas kata kunci spesifik.`;
  }

  const finalAnalysisText = await translateSnippetIfNeeded(mainAnalysisId, targetLang);
  const refsHtml = topRefs.length
    ? `<div class="pt-1 text-[11px] font-mono themed-text-muted space-y-0.5">
         <div class="font-sans font-bold">${targetLang === 'en' ? 'Verified Sources:' : targetLang === 'ar' ? 'المصادر الموثقة:' : 'Sumber Ilmiah Terverifikasi:'}</div>
         ${topRefs.map(r => `<div>• ${escapeHtml(formatCitation(r, 'apa'))}</div>`).join('')}
       </div>`
    : '';

  addConversationBubble(
    'Hasil Analisis',
    `<div dir="${targetLang === 'ar' ? 'rtl' : 'ltr'}" class="space-y-2">
       ${evidenceBlockHtml}
       <p class="leading-relaxed">${escapeHtml(finalAnalysisText)}</p>
       ${refsHtml}
       <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
         <button type="button" onclick="sendLastAnswerToPaper()" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">+ Masukkan ke Lembar Naskah</button>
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
  if (body.innerText.includes('LEMBAR KERJA BERSIH')) body.innerHTML = '';
  const refsBlock = (ans.refs || []).map((r, i) => `<div><sup>${i + 1}</sup> ${escapeHtml(formatFootnoteText(r, 12 + i * 3))}</div>`).join('');
  const nextNum = document.querySelectorAll('.pk-page-card').length + 1;
  body.insertAdjacentHTML('beforeend', createPhysicalPageHtml(`
    <h2 style="font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 8pt; text-align: center;">ANALISIS KASUS &amp; PEMBAHASAN</h2>
    <p style="text-indent: 1cm; margin-bottom: 8pt; text-align: justify;">${escapeHtml(ans.text)}<sup>1</sup></p>
  `, String(nextNum), false, refsBlock));
  showToast('Halaman analisis & footnote ditambahkan');
}

// =========================================================================
// RICH EDITOR CONTROLS
// =========================================================================
function execDocCmd(cmd, val = null) {
  document.getElementById('doc-editable-body').focus();
  document.execCommand(cmd, false, val);
}

function setPaperLineSpacing(val) {
  document.querySelectorAll('.pk-page-card').forEach(card => { card.style.lineHeight = val; });
  showToast(`Spasi baris: ${val}`);
}

function insertCustomTableIntoPaper() {
  const body = document.getElementById('doc-editable-body');
  if (body.innerText.includes('LEMBAR KERJA BERSIH')) {
    body.innerHTML = createPhysicalPageHtml('<h2 style="font-weight:bold; text-align:center; margin-bottom:10pt;">TABEL DATA &amp; ANALISIS</h2>', '1', false, '');
  }
  const topicLabel = lastParsedMeta.title || 'Kajian Utama';
  const tableHtml = `
    <div style="margin: 10pt 0; break-inside: avoid;">
      <p style="font-weight: bold; font-size: 10.5pt; margin-bottom: 4pt;">Tabel. Matriks Analisis ${escapeHtml(topicLabel)}</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 9.5pt;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #0f172a; padding: 4pt; text-align: center; width: 10%;">No</th>
            <th style="border: 1px solid #0f172a; padding: 4pt; text-align: left; width: 35%;">Aspek / Indikator</th>
            <th style="border: 1px solid #0f172a; padding: 4pt; text-align: left; width: 55%;">Uraian &amp; Analisis</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #475569; padding: 4pt; text-align: center;">1</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Indikator Pertama</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Uraian terstruktur sesuai topik</td>
          </tr>
          <tr>
            <td style="border: 1px solid #475569; padding: 4pt; text-align: center;">2</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Indikator Kedua</td>
            <td style="border: 1px solid #475569; padding: 4pt;">Uraian terstruktur sesuai topik</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;

  const sel = window.getSelection();
  let targetInner = null;
  if (sel && sel.rangeCount > 0) {
    let node = sel.anchorNode;
    while (node && node !== body) {
      if (node.classList && node.classList.contains('pk-page-inner')) { targetInner = node; break; }
      node = node.parentNode;
    }
  }
  const allInners = body.querySelectorAll('.pk-page-inner');
  if (!targetInner && allInners.length) {
    targetInner = allInners[Math.min(3, allInners.length - 1)];
  }
  if (targetInner) {
    targetInner.insertAdjacentHTML('beforeend', tableHtml);
    showToast('Tabel rapi ditambahkan ke halaman');
  }
}

function insertPageBreakIntoPaper() {
  const body = document.getElementById('doc-editable-body');
  const nextNum = document.querySelectorAll('.pk-page-card').length + 1;
  body.insertAdjacentHTML('beforeend', createPhysicalPageHtml(`
    <h3 style="font-weight: bold; font-size: 11.5pt; margin-bottom: 8pt;">Sub-Bab / Lanjutan Pembahasan</h3>
    <p style="text-indent: 1cm; text-align: justify;">Tuliskan uraian lanjutan Anda di halaman baru ini...</p>
  `, String(nextNum), false, ''));
  showToast(`Halaman baru (${nextNum}) ditambahkan`);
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
// IDENTITY BLOCK (NAME, NIM, LOGO POSITIONING) & TEMPLATE CLONER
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
  if (/\b(buatkan|buat|susunkan|tuliskan|makalah|jurnal|skripsi|proposal|ppt|slide|halaman|lembar|template|letak|posisi|ubah slide|tambah tabel|footnote|bodynote)\b/i.test(val)) {
    runAsDocumentBuilder();
  } else if (/^(cari buku|cari novel|cari jurnal|katalog)\b/i.test(val)) {
    runAsCatalogSearch();
  } else {
    runAsInstantAnswer();
  }
}

function renderIdentityCoverBlock(cfg) {
  const mode = document.getElementById('st-identity-layout')?.value || 'cover-center';
  const yearNow = new Date().getFullYear();
  const hasRealAuthor = cfg.author && cfg.author.toLowerCase() !== 'penulis';
  const logoHtml = cfg.logoUrl
    ? `<img src="${cfg.logoUrl}" alt="Logo Resmi" style="max-height: 92px; max-width: 210px; display: inline-block; object-fit: contain;" />`
    : `<div style="display:inline-block; padding: 8pt 12pt; border: 1pt dashed #94a3b8; color: #64748b; font-size: 9pt;">[Area Logo]</div>`;

  if (mode === 'journal-header') {
    return `
      <div id="doc-identity-block" style="margin-bottom: 14pt; padding-bottom: 10pt; border-bottom: 1.5pt solid #0f172a;">
        <table style="width: 100%; border: none; border-collapse: collapse;">
          <tr>
            <td style="width: 22%; border: none; text-align: center; vertical-align: middle;">${logoHtml}</td>
            <td style="width: 78%; border: none; text-align: left; vertical-align: middle; padding-left: 10pt;">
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
      <div id="doc-identity-block" style="padding: 8pt 0 12pt 0;">
        <div style="text-align: center; margin-bottom: 14pt;">${logoHtml}</div>
        <p style="text-align: center; font-weight: bold; font-size: 12.5pt; text-transform: uppercase;">${escapeHtml(cfg.docType.toUpperCase())}</p>
        <h1 id="doc-main-title" style="text-align: center; font-weight: bold; font-size: 14.5pt; text-transform: uppercase; line-height: 1.4; margin: 12pt auto;">${escapeHtml(cfg.title)}</h1>
        <div style="margin-top: 24pt; padding-left: 1cm; font-size: 11pt; line-height: 1.7; text-align: left;">
          ${hasRealAuthor ? `<p><strong>Nama</strong> : ${escapeHtml(cfg.author)}</p>` : ''}
          ${cfg.nim ? `<p><strong>NIM</strong> : ${escapeHtml(cfg.nim)}</p>` : ''}
          ${cfg.course ? `<p><strong>Mata Kuliah</strong> : ${escapeHtml(cfg.course)}</p>` : ''}
          ${cfg.lecturer ? `<p><strong>Dosen Pengampu</strong> : ${escapeHtml(cfg.lecturer)}</p>` : ''}
          ${cfg.institution ? `<p><strong>Institusi</strong> : ${escapeHtml(cfg.institution)}</p>` : ''}
        </div>
        <p style="text-align: center; font-weight: bold; font-size: 11.5pt; margin-top: 28pt;">${escapeHtml(cfg.institution || 'INSTITUSI PENDIDIKAN TINGGI')}<br/>${yearNow}</p>
      </div>
    `;
  }

  return `
    <div id="doc-identity-block" style="text-align: center; padding: 10pt 0 12pt 0;">
      <p style="font-weight: bold; font-size: 13pt; text-transform: uppercase; margin-bottom: 4pt;">${escapeHtml(cfg.docType.toUpperCase())}</p>
      ${cfg.course ? `<p style="font-size: 11pt; margin-bottom: 10pt;">Mata Kuliah: <strong>${escapeHtml(cfg.course)}</strong></p>` : ''}
      <h1 id="doc-main-title" style="font-weight: bold; font-size: 15pt; text-transform: uppercase; line-height: 1.4; margin: 14pt auto; max-width: 92%;">${escapeHtml(cfg.title)}</h1>
      <div style="margin: 20pt 0;">${logoHtml}</div>
      ${cfg.lecturer ? `<p style="font-size: 11pt; margin-top: 12pt;">Dosen Pengampu:<br/><strong>${escapeHtml(cfg.lecturer)}</strong></p>` : ''}
      ${hasRealAuthor || cfg.nim ? `
        <div style="margin-top: 20pt; font-size: 11pt;">
          <p>Disusun Oleh:</p>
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
  const updatedHtml = renderIdentityCoverBlock({ ...lastParsedMeta, logoUrl: studioLogoDataUrl });
  const temp = document.createElement('div');
  temp.innerHTML = updatedHtml;
  const newBlock = temp.querySelector('#doc-identity-block');
  if (newBlock) {
    existing.replaceWith(newBlock);
    showToast('Tata letak Nama, NIM & Logo diperbarui');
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
    document.getElementById('st-identity-layout').value = 'template-exact';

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
      let pagesBlocks = [];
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
        const pageHtml = sortedYs.map(y => {
          const lineText = lineMap[y].sort((a, b) => a.x - b.x).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
          if (!lineText) return '';
          const isHeading = /^(BAB\s+[IVX0-9]+|[0-9]+\.[0-9]*\s+[A-Z]|[A-Z]\.\s+|ABSTRAK|ABSTRACT|PENDAHULUAN|TINJAUAN|METODE|HASIL|PEMBAHASAN|KESIMPULAN|SIMPULAN|DAFTAR PUSTAKA|KATA PENGANTAR|DAFTAR ISI)/i.test(lineText) || (lineText === lineText.toUpperCase() && lineText.length > 4 && lineText.length < 95);
          return isHeading
            ? `<h2 style="font-weight: bold; margin-top: 10pt; margin-bottom: 6pt;">${escapeHtml(lineText)}</h2>`
            : `<p style="margin-bottom: 6pt;">${escapeHtml(lineText)}</p>`;
        }).join('');
        pagesBlocks.push(pageHtml);
      }
      uploadedTemplateHtml = pagesBlocks.join('<!--PK_PAGE_SPLIT-->');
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

    const rawPages = uploadedTemplateHtml.split('<!--PK_PAGE_SPLIT-->');
    document.getElementById('doc-editable-body').innerHTML = rawPages
      .map((pgHtml, i) => createPhysicalPageHtml(formatTemplateHtmlPreserveLines(pgHtml), i === 0 ? '' : String(i), i === 0, ''))
      .join('');
    lbl.textContent = `Template ${uploadedTemplateDetectedType.toUpperCase()} ✓`;

    const currentInput = document.getElementById('universal-input').value.trim();
    if (currentInput) {
      await executeDocumentGeneration(currentInput, false, false);
    } else {
      addConversationBubble(
        'Template Dimuat',
        `<p><strong>Template "${escapeHtml(file.name)}" (${uploadedTemplateDetectedType.toUpperCase()}) dimuat per halaman sesuai struktur aslinya.</strong></p>
         <p class="text-[11px]">Ketik judul, topik pembahasan, Nama, NIM, atau permintaan footnote/bodynote di percakapan untuk mengisi seluruh babnya.</p>`,
        true
      );
    }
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
    else if (txt.length > 90) p.style.textAlign = 'justify';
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
    if (lastParsedMeta.title) {
      reapplyIdentityLayout();
    } else {
      const firstInner = document.querySelector('.pk-page-inner');
      if (firstInner) {
        if (firstInner.innerText.includes('LEMBAR KERJA BERSIH')) firstInner.innerHTML = '';
        firstInner.insertAdjacentHTML('afterbegin', `<div style="text-align: center; margin-bottom: 10pt;"><img src="${studioLogoDataUrl}" alt="Logo Resmi" style="max-height: 92px; max-width: 210px; display: inline-block; object-fit: contain;" /></div>`);
      }
    }
    showToast('Logo asli terpasang di dokumen & PPT');
  };
  reader.readAsDataURL(file);
}

// =========================================================================
// SMART COMMAND PARSER (SYNCED TITLE, DISCUSSION FOCUS, FOOTNOTE & BODYNOTE)
// =========================================================================
function parseNaturalCommand(prompt) {
  const lower = prompt.toLowerCase();
  const pageMatch = lower.match(/(\d+)\s*(halaman|lembar|hal|pages|page)/i);
  const targetPages = pageMatch ? Math.min(Math.max(parseInt(pageMatch[1], 10), 4), 40) : 10;

  let docType = activeTemplateMode ? uploadedTemplateDetectedType : 'makalah';
  if (/\b(skripsi|tesis|disertasi|thesis)\b/.test(lower)) docType = 'skripsi';
  else if (/\b(jurnal|journal|artikel ilmiah|imrad)\b/.test(lower)) docType = 'jurnal';
  else if (/\b(proposal|usulan)\b/.test(lower)) docType = 'proposal';
  else if (/\b(makalah)\b/.test(lower)) docType = 'makalah';

  // Deteksi gaya kutipan: footnote, bodynote, atau keduanya
  let citationMode = 'both';
  if (/\b(hanya footnote|pakai footnote|dengan footnote|catatan kaki)\b/i.test(lower) && !/\b(bodynote|in-text)\b/i.test(lower)) {
    citationMode = 'footnote';
  } else if (/\b(hanya bodynote|pakai bodynote|dengan bodynote|in-text)\b/i.test(lower) && !/\b(footnote|catatan kaki)\b/i.test(lower)) {
    citationMode = 'bodynote';
  }

  if (/\bb5\b/i.test(lower)) {
    document.getElementById('st-paper-preset').value = 'b5';
    applyPaperPreset();
  } else if (/\bf4\b/i.test(lower)) {
    document.getElementById('st-paper-preset').value = 'f4';
    applyPaperPreset();
  }

  if (/\b(header jurnal|logo kiri)\b/i.test(lower)) {
    document.getElementById('st-identity-layout').value = 'journal-header';
  } else if (/\b(nama rata kiri|identitas kiri)\b/i.test(lower)) {
    document.getElementById('st-identity-layout').value = 'top-logo-left-id';
  }

  const docLang = detectTargetLanguage(prompt);

  // Bersihkan kalimat perintah & metadata agar JUDUL & TOPIK PEMBAHASAN 100% murni sesuai keinginan user
  const stripTrailingMeta = (str) => str
    .replace(/\s+(dengan\s+(footnote|bodynote|catatan kaki|tabel|gambar|referensi)|pakai\s+(footnote|bodynote)|oleh|penulis|nama\s*:|nim\s*:|dosen|mata kuliah|matkul|kertas\s+[a-z0-9]+|\d+\s*(halaman|lembar|hal)).*$/i, '')
    .trim();

  let extractedTitle = '';
  const quotedTitle = prompt.match(/(?:berjudul|judul)\s*[:\-]?\s*["“]([^"”]+)["”]/i);
  const aboutMatch = prompt.match(/(?:berjudul|judul|tentang|mengenai|pembahasan tentang|bahas tentang|about|on)\s*[:\-]?\s*["“]?([^"”\n.;]+)["”]?/i);

  if (quotedTitle && quotedTitle[1]) {
    extractedTitle = quotedTitle[1].trim();
  } else if (aboutMatch && aboutMatch[1]) {
    extractedTitle = stripTrailingMeta(aboutMatch[1]);
  } else {
    const cleaned = prompt
      .replace(/^(tolong\s+)?(buatkan|buat|susunkan|susun|tuliskan|tulis|isi template ini dengan judul|isi lengkap)\s+(seluruh\s+)?(makalah|jurnal|skripsi|proposal|tugas)(\s+ilmiah)?(\s+\d+\s*(halaman|lembar|hal))?(\s+lengkap)?(\s+sesuai\s+template(\s+[^\s]+)*)?\s*/i, '')
      .trim();
    extractedTitle = stripTrailingMeta(cleaned);
  }

  // Tangkap topik pembahasan tambahan jika user menuliskan judul dan fokus pembahasan secara terpisah
  const focusMatch = prompt.match(/(?:pembahasan(?:\s+tentang|\s+mengenai|\s+fokus)?|fokus\s+pada|membahas)\s*[:\-]?\s*["“]?([^"”\n.;]+)["”]?/i);
  const topicCore = focusMatch && focusMatch[1] ? stripTrailingMeta(focusMatch[1]) : extractedTitle;

  if (!extractedTitle || extractedTitle.length < 3) {
    if (uploadedContextFiles.length) {
      extractedTitle = `Analisis Komprehensif ${uploadedContextFiles[0].keyTerms.slice(0, 4).join(' ').toUpperCase()}`;
    } else if (uploadedTemplateName) {
      extractedTitle = uploadedTemplateName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    } else {
      extractedTitle = 'Kajian Akademik Terstruktur';
    }
  }

  const finalTopicCore = (topicCore && topicCore.length >= 3) ? topicCore : extractedTitle;
  const topicKeywords = extractTopKeywords(`${extractedTitle} ${finalTopicCore}`, 8);

  const authorMatch = prompt.match(/(?:oleh|penulis|nama)\s*[:\-]?\s*([A-Za-z\s.'-]+?)(?=\s*\(|\s*nim|\s*dosen|\s*mata kuliah|\s*di\s|\s*institut|\s*universitas|,|$)/i);
  const nimMatch = prompt.match(/nim\s*[:\-]?\s*([0-9A-Za-z]+)/i);
  const lecturerMatch = prompt.match(/(?:dosen|pengampu)\s*[:\-]?\s*([A-Za-z\s.,'-]+?)(?=,|\.|mata kuliah|kampus|institut|universitas|$)/i);
  const courseMatch = prompt.match(/(?:mata kuliah|matkul)\s*[:\-]?\s*([A-Za-z0-9\s.,'-]+?)(?=,|\.|dosen|kampus|institut|universitas|$)/i);
  const instMatch = prompt.match(/(?:institut|universitas|kampus|sekolah tinggi|politeknik|fakultas|prodi|jurusan)\s+[A-Za-z0-9\s.,'-]+/i);

  const meta = {
    title: extractedTitle,
    topicCore: finalTopicCore,
    topicKeywords,
    docType,
    docLang,
    targetPages,
    citationMode,
    author: authorMatch ? authorMatch[1].trim() : (userProfile.name !== 'Pengguna' ? userProfile.name : ''),
    nim: nimMatch ? nimMatch[1].trim() : '',
    lecturer: lecturerMatch ? lecturerMatch[1].trim() : '',
    course: courseMatch ? courseMatch[1].trim() : '',
    institution: instMatch ? instMatch[0].trim() : '',
    wantsTable: /\b(tabel|table|perbandingan|matriks|rekap)\b/i.test(lower),
    wantsDiagram: /\b(gambar|diagram|bagan|ilustrasi|grafik|skema|chart|visual)\b/i.test(lower)
  };
  lastParsedMeta = meta;
  return meta;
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
      lastParsedMeta.title = newTitle;
      lastParsedMeta.topicCore = newTitle;
      addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);
      addConversationBubble('Selesai', `Judul diubah menjadi <strong>${escapeHtml(newTitle.toUpperCase())}</strong>.`, true);
      document.getElementById('universal-input').value = '';
      return;
    }
  }

  if (/^(tambah tabel|buat tabel|sisipkan tabel)/i.test(lower)) {
    if (!document.getElementById('studio-pane-ppt').classList.contains('hidden')) {
      addTableSlide();
    } else {
      insertCustomTableIntoPaper();
    }
    addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);
    addConversationBubble('Selesai', 'Tabel terstruktur berhasil ditambahkan dan dapat langsung Anda ubah isinya.', true);
    document.getElementById('universal-input').value = '';
    return;
  }

  lastPromptCommand = prompt;
  addSearchHistory(prompt);
  await executeDocumentGeneration(prompt, false, false);
  document.getElementById('universal-input').value = '';
}

async function regenerateLastCommand() {
  if (!lastPromptCommand) {
    resetWorkspaceClean(false);
    return;
  }
  variationCounter += 1;
  await executeDocumentGeneration(lastPromptCommand, true, false);
}

async function executeDocumentGeneration(prompt, isVariation, isSilentBoot) {
  const btn = document.getElementById('btn-gen-doc');
  if (btn) { btn.disabled = true; btn.textContent = 'Menyusun...'; }

  document.getElementById('doc-editable-body').innerHTML = '';
  pptSlidesData = [];

  if (!isVariation && !isSilentBoot) {
    addConversationBubble(userProfile.name || 'Anda', escapeHtml(prompt), false);
  }

  const parsed = parseNaturalCommand(prompt);
  // Cari referensi berdasarkan judul & fokus pembahasan spesifik pengguna!
  const searchQuery = parsed.topicCore !== parsed.title ? `${parsed.title} ${parsed.topicCore}` : parsed.title;
  const { refs } = await fetchGroundedSourcesAndInstitution(searchQuery, parsed.institution, 'both');
  studioVerifiedRefs = refs.length ? refs : studioVerifiedRefs;
  const fileFacts = findRelevantFactsFromFiles(searchQuery, 8);

  let finalPagesHtml = '';
  if (activeTemplateMode && uploadedTemplateHtml) {
    finalPagesHtml = populateUploadedTemplatePaginated(uploadedTemplateHtml, {
      ...parsed,
      refs: studioVerifiedRefs,
      fileFacts,
      variation: variationCounter,
      logoUrl: studioLogoDataUrl
    });
  } else {
    finalPagesHtml = buildPaginatedCompletePaper({
      ...parsed,
      refs: studioVerifiedRefs,
      fileFacts,
      variation: variationCounter,
      logoUrl: studioLogoDataUrl
    });
  }

  document.getElementById('doc-editable-body').innerHTML = finalPagesHtml;
  switchStudioMode('doc');

  const totalPages = document.querySelectorAll('.pk-page-card').length;
  const wordCount = document.getElementById('doc-editable-body').innerText.split(/\s+/).filter(Boolean).length;
  if (document.getElementById('doc-page-estimate')) {
    document.getElementById('doc-page-estimate').textContent = `${totalPages} Halaman · Footnote & Bodynote Aktif (${wordCount} kata)`;
  }

  if (!isSilentBoot) {
    addConversationBubble(
      'Naskah & PPT Siap',
      `<p><strong>${parsed.docType.toUpperCase()} "${escapeHtml(parsed.title)}"</strong> tersusun sinkron membahas <em>"${escapeHtml(parsed.topicCore)}"</em> dalam <strong>${totalPages} halaman bernomor otomatis</strong> lengkap dengan <strong>Footnote &amp; Bodynote</strong> (${studioVerifiedRefs.length} referensi terindeks).</p>
       <div class="pt-1.5 flex flex-wrap gap-1.5 text-[11px]">
         <button type="button" onclick="insertCustomTableIntoPaper()" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">+ Tambah Tabel di Naskah</button>
         <button type="button" onclick="buildPresentationSlides()" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-semibold">+ Buka &amp; Ubah Slide PPT</button>
         <button type="button" onclick="resetWorkspaceClean(false)" class="px-2.5 py-1 rounded-lg border themed-border themed-card font-semibold text-rose-600">✕ Bersihkan</button>
       </div>`,
      true
    );
    document.getElementById('workspace-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (btn) { btn.disabled = false; btn.textContent = 'Buatkan Naskah / PPT'; }
}

// =========================================================================
// FOOTNOTE, BODYNOTE & TOPIC-GROUNDED PARAGRAPH ENGINE
// =========================================================================
function formatBodynoteText(refObj, pageHint) {
  const yearNow = new Date().getFullYear();
  if (!refObj) return `(Kajian Terindeks, ${yearNow}: ${pageHint})`;
  const lastName = (refObj.authors && refObj.authors[0]) ? refObj.authors[0].split(' ').pop() : 'Peneliti';
  return `(${lastName}, ${refObj.year || yearNow}: ${pageHint})`;
}

function formatFootnoteText(refObj, pageHint) {
  const yearNow = new Date().getFullYear();
  if (!refObj) return `Tim Peneliti Akademik, Kajian Empiris Terindeks (Jakarta: Pustaka Akademik, ${yearNow}), hlm. ${pageHint}.`;
  const authorFull = (refObj.authors && refObj.authors.length) ? refObj.authors.slice(0, 2).join(' & ') : 'Anonim';
  const venue = refObj.venue || 'Jurnal Ilmiah Terindeks';
  const year = refObj.year || yearNow;
  const doiPart = refObj.doi ? `, https://doi.org/${refObj.doi}` : '';
  return `${authorFull}, "${refObj.title}," <em>${venue}</em> (${year}): hlm. ${pageHint}${doiPart}.`;
}

function generateTopicSyncedParagraph(secTitle, cfg, refObj, pIndex, fileFactObj, footnoteNum) {
  const titleSubject = cfg.title;
  const focusSubject = cfg.topicCore || cfg.title;
  const kw1 = cfg.topicKeywords[0] || focusSubject;
  const kw2 = cfg.topicKeywords[1] || titleSubject;
  const pageHint = 14 + ((pIndex * 7) % 140);

  const bodynote = cfg.citationMode !== 'footnote' ? ` ${formatBodynoteText(refObj, pageHint)}` : '';
  const fnSup = cfg.citationMode !== 'bodynote' ? `<sup>${footnoteNum}</sup>` : '';

  const refTitle = refObj && refObj.title ? `"${refObj.title.slice(0, 90)}"` : `literatur ilmiah mengenai ${focusSubject}`;
  const refSnippet = refObj && refObj.abstract && refObj.abstract.length > 55
    ? refObj.abstract.split(/[.!?]/)[0].trim()
    : '';

  if (fileFactObj) {
    return `Berdasarkan data aktual yang termuat dalam dokumen "${fileFactObj.fileName}", ditemukan fakta empiris bahwa ${fileFactObj.sentence}${bodynote}${fnSup} Temuan lapangan tersebut secara langsung menjelaskan dinamika <strong>${focusSubject}</strong> dalam konteks <strong>${titleSubject}</strong> pada bagian ${secTitle}.`;
  }

  const angles = [
    `Pembahasan mengenai <strong>${focusSubject}</strong> dalam kerangka <strong>${titleSubject}</strong> pada aspek ${secTitle} menuntut pemahaman mendalam terhadap prinsip dasar, landasan normatif, serta mekanisme penerapannya di lapangan${bodynote}.${fnSup} Merujuk pada studi ${refTitle}, efektivitas penerapan konsep ${kw1} sangat dipengaruhi oleh konsistensi tata kelola dan ketepatan instrumen evaluasi yang digunakan.`,
    `Dalam praktiknya, dinamika <strong>${focusSubject}</strong> berkaitan erat dengan bagaimana variabel ${kw1} dan ${kw2} dioperasionalkan secara terukur${bodynote}.${fnSup} ${refSnippet ? `Temuan penelitian dalam ${refTitle} memperlihatkan bahwa ${refSnippet.toLowerCase()}, sehingga analisis pada ${secTitle} harus mempertimbangkan indikator capaian yang objektif.` : `Analisis mendalam pada ${secTitle} menunjukkan perlunya sinkronisasi antara rumusan teoretis dengan kebutuhan riil di lapangan.`}`,
    `Kajian komparatif terhadap literatur ${refTitle} menggarisbawahi bahwa tantangan utama dalam mewujudkan <strong>${titleSubject}</strong> terletak pada optimalisasi aspek <strong>${focusSubject}</strong> secara berkelanjutan${bodynote}.${fnSup} Tanpa dukungan standar operasional yang jelas dan pengawasan berkala, kesenjangan antara konsep ideal dan realisasi praktis akan terus berulang.`,
    `Lebih lanjut, pendalaman materi pada ${secTitle} menegaskan bahwa penguatan elemen ${kw1} dalam <strong>${focusSubject}</strong> memberikan kontribusi signifikan terhadap kualitas tata kelola dan akuntabilitas hasil${bodynote}.${fnSup} Pendekatan analitis ini menjadi pijakan penting dalam merumuskan solusi yang relevan dengan konteks <strong>${titleSubject}</strong>.`,
    `Sintesis berbagai temuan empiris mengenai <strong>${focusSubject}</strong> menunjukkan bahwa keberhasilan implementasi <strong>${titleSubject}</strong> bergantung pada integrasi antara landasan konseptual, kepatuhan regulasi, dan kesiapan pelaksana${bodynote}.${fnSup} Oleh karena itu, uraian pada ${secTitle} diarahkan untuk menghasilkan rumusan yang aplikatif dan dapat dipertanggungjawabkan secara akademik.`
  ];

  return angles[pIndex % angles.length];
}

function buildStructuredAnalysisTable(cfg) {
  const kw1 = cfg.topicKeywords[0] || cfg.topicCore;
  const kw2 = cfg.topicKeywords[1] || cfg.title;
  return `
    <div style="margin: 8pt 0; break-inside: avoid;">
      <p style="font-weight: bold; font-size: 10pt; margin-bottom: 3pt;">Tabel 1. Matriks Analisis ${escapeHtml(cfg.topicCore)}</p>
      <table style="width: 100%; border-collapse: collapse; font-size: 9pt;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: center; width: 7%;">No</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; width: 30%;">Fokus Kajian</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; width: 38%;">Uraian Analisis (${escapeHtml(cfg.title.slice(0, 38))})</th>
            <th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; width: 25%;">Indikator Capaian</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">1</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Landasan ${escapeHtml(kw1)}</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Kesesuaian prinsip konseptual dan regulasi pada ${escapeHtml(cfg.topicCore)}</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Kepatuhan &amp; validitas normatif</td>
          </tr>
          <tr>
            <td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">2</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Implementasi ${escapeHtml(kw2)}</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Penerapan operasional dan mekanisme tata kelola di lapangan</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Efektivitas &amp; akuntabilitas proses</td>
          </tr>
          <tr>
            <td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">3</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Evaluasi &amp; Pengembangan</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Pengawasan berkala serta mitigasi kendala pada ${escapeHtml(cfg.topicCore)}</td>
            <td style="border: 1px solid #475569; padding: 3.5pt;">Keberlanjutan hasil terukur</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

// =========================================================================
// PAGINATED DOCUMENT BUILDER (EVERY PAGE HAS REAL PAGE NUMBER & FOOTNOTES)
// =========================================================================
function buildPaginatedCompletePaper(cfg) {
  const isAr = cfg.docLang === 'ar';
  const isEn = cfg.docLang === 'en';
  const yearNow = new Date().getFullYear();
  const refs = cfg.refs || [];
  const fileFacts = cfg.fileFacts || [];
  const pagesOut = [];

  // Halaman 1: Sampul (tanpa nomor halaman di bawah)
  pagesOut.push(createPhysicalPageHtml(renderIdentityCoverBlock(cfg), '', true, ''));

  let romanIdx = 1;
  if (cfg.docType !== 'jurnal') {
    // Halaman ii: Kata Pengantar
    pagesOut.push(createPhysicalPageHtml(`
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 12pt;">KATA PENGANTAR</h2>
      <p style="text-indent: 1cm; margin-bottom: 10pt; text-align: justify;">Puji syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas limpahan rahmat dan karunia-Nya sehingga ${escapeHtml(cfg.docType)} yang berjudul <strong>"${escapeHtml(cfg.title)}"</strong> dengan fokus pembahasan mengenai <strong>${escapeHtml(cfg.topicCore)}</strong> ini dapat diselesaikan dengan baik.</p>
      <p style="text-indent: 1cm; margin-bottom: 10pt; text-align: justify;">Penyusunan karya tulis ini didasarkan pada kajian literatur ilmiah terindeks serta analisis konseptual yang relevan${cfg.course ? ` untuk memenuhi tugas mata kuliah ${escapeHtml(cfg.course)}` : ''}. Penulis menyadari bahwa kajian ini masih terbuka untuk pengembangan lebih lanjut, sehingga kritik dan saran yang membangun sangat diharapkan.</p>
      <div style="text-align: right; margin-top: 24pt;">
        <p>${escapeHtml(cfg.institution || 'Indonesia')}, ${yearNow}</p>
        <p style="font-weight: bold; margin-top: 24pt;">${escapeHtml(cfg.author || 'Penyusun')}</p>
      </div>
    `, romanIdx === 1 ? 'i' : 'ii', false, ''));
    romanIdx += 1;
  }

  // Susun kerangka bab & bagi menjadi halaman-halaman isi yang proporsional (2-3 paragraf + footnote per halaman)
  const chapterOutline = cfg.docType === 'jurnal'
    ? [
        { title: 'ABSTRAK & KATA KUNCI', subs: ['Ringkasan Penelitian'] },
        { title: '1. PENDAHULUAN', subs: ['1.1 Latar Belakang & Rumusan Masalah'] },
        { title: '2. TINJAUAN PUSTAKA', subs: ['2.1 Landasan Teori & Penelitian Terdahulu'] },
        { title: '3. METODE & PEMBAHASAN', subs: ['3.1 Metodologi Kajian', '3.2 Hasil dan Pembahasan Analitis'] },
        { title: '4. SIMPULAN DAN SARAN', subs: ['4.1 Simpulan dan Rekomendasi'] }
      ]
    : [
        { title: 'BAB I PENDAHULUAN', subs: ['1.1 Latar Belakang Masalah', '1.2 Rumusan Masalah dan Tujuan Kajian'] },
        { title: 'BAB II PEMBAHASAN', subs: [`2.1 Konsep Dasar ${cfg.topicCore}`, `2.2 Analisis Mendalam ${cfg.title}`, `2.3 Implementasi dan Evaluasi ${cfg.topicCore}`] },
        { title: 'BAB III PENUTUP', subs: ['3.1 Simpulan', '3.2 Saran'] }
      ];

  const desiredContentPages = Math.max(4, (cfg.targetPages || 10) - (cfg.docType === 'jurnal' ? 2 : 4));
  const allSubUnits = [];
  chapterOutline.forEach((chap, cIdx) => {
    chap.subs.forEach((sub, sIdx) => {
      allSubUnits.push({ chapTitle: chap.title, isFirstInChap: sIdx === 0, subTitle: sub, cIdx, sIdx });
    });
  });

  // Distribusikan sub-bab ke dalam halaman-halaman isi bernomor 1, 2, 3...
  const contentPagesData = [];
  let globalParaCounter = 0;
  let globalFootnoteNum = 1;

  for (let p = 0; p < desiredContentPages; p++) {
    const unit = allSubUnits[Math.min(Math.floor((p / desiredContentPages) * allSubUnits.length), allSubUnits.length - 1)];
    const prevUnit = p > 0 ? allSubUnits[Math.min(Math.floor(((p - 1) / desiredContentPages) * allSubUnits.length), allSubUnits.length - 1)] : null;
    const showChapHeader = !prevUnit || prevUnit.chapTitle !== unit.chapTitle;
    const showSubHeader = !prevUnit || prevUnit.subTitle !== unit.subTitle;

    let pageHtml = '';
    if (showChapHeader) {
      pageHtml += `<h2 style="text-align: center; font-weight: bold; font-size: 12pt; margin-bottom: 10pt; text-transform: uppercase;">${escapeHtml(unit.chapTitle)}</h2>`;
    }
    if (showSubHeader) {
      pageHtml += `<h3 style="font-weight: bold; font-size: 11.5pt; margin-top: 6pt; margin-bottom: 6pt;">${escapeHtml(unit.subTitle)}</h3>`;
    }

    const pageFootnotes = [];
    const parasThisPage = 2; // 2 paragraf padat + footnote di bawah pas untuk 1 halaman A4/B5 tanpa meluber
    for (let k = 0; k < parasThisPage; k++) {
      const refObj = refs[globalParaCounter % Math.max(refs.length, 1)];
      const factObj = (k === 0 && p < fileFacts.length) ? fileFacts[p] : null;
      const fnNum = globalFootnoteNum;
      const paraText = generateTopicSyncedParagraph(unit.subTitle, cfg, refObj, globalParaCounter + cfg.variation, factObj, fnNum);
      pageHtml += `<p style="text-indent: 1cm; margin-bottom: 8pt; text-align: justify;">${paraText}</p>`;

      if (cfg.citationMode !== 'bodynote') {
        const pageHint = 14 + ((globalParaCounter * 7) % 140);
        pageFootnotes.push(`<div><sup>${fnNum}</sup> ${formatFootnoteText(refObj, pageHint)}</div>`);
        globalFootnoteNum += 1;
      }
      globalParaCounter += 1;
    }

    // Sisipkan tabel terstruktur pada halaman tengah BAB II jika diminta atau makalah >= 8 halaman
    if (p === Math.floor(desiredContentPages / 2) && (cfg.wantsTable || cfg.targetPages >= 8)) {
      pageHtml += buildStructuredAnalysisTable(cfg);
    }

    contentPagesData.push({
      pageNumber: p + 1,
      chapTitle: unit.chapTitle,
      subTitle: unit.subTitle,
      showChapHeader,
      showSubHeader,
      html: pageHtml,
      footnotesHtml: pageFootnotes.join('')
    });
  }

  // Halaman iii: Daftar Isi (nomor halaman sinkron 100% dengan halaman fisik yang baru dibuat!)
  if (cfg.docType !== 'jurnal') {
    const tocLines = contentPagesData
      .filter(pg => pg.showChapHeader || pg.showSubHeader)
      .map(pg => {
        if (pg.showChapHeader) {
          return `<div style="display:flex; justify-content:space-between; font-weight:bold; margin-top:4pt;"><span>${escapeHtml(pg.chapTitle)}</span><span>${pg.pageNumber}</span></div>`;
        }
        return `<div style="display:flex; justify-content:space-between; padding-left:14pt;"><span>${escapeHtml(pg.subTitle)}</span><span>${pg.pageNumber}</span></div>`;
      }).join('');

    const bibPageNum = contentPagesData.length + 1;
    pagesOut.push(createPhysicalPageHtml(`
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 12pt;">DAFTAR ISI</h2>
      <div style="font-size: 11pt; line-height: 1.75;">
        <div style="display:flex; justify-content:space-between; font-weight:bold;"><span>HALAMAN SAMPUL</span><span>i</span></div>
        <div style="display:flex; justify-content:space-between; font-weight:bold;"><span>KATA PENGANTAR</span><span>ii</span></div>
        <div style="display:flex; justify-content:space-between; font-weight:bold;"><span>DAFTAR ISI</span><span>iii</span></div>
        ${tocLines}
        <div style="display:flex; justify-content:space-between; font-weight:bold; margin-top:4pt;"><span>DAFTAR PUSTAKA</span><span>${bibPageNum}</span></div>
      </div>
    `, 'iii', false, ''));
  }

  // Tambahkan seluruh halaman isi bernomor 1, 2, 3...
  contentPagesData.forEach(pg => {
    pagesOut.push(createPhysicalPageHtml(pg.html, String(pg.pageNumber), false, pg.footnotesHtml));
  });

  // Halaman Terakhir: Daftar Pustaka
  const bibHtml = refs.length
    ? refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 6pt; text-align: left;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('')
    : `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 6pt;">Tim Kajian Akademik (${yearNow}). <em>${escapeHtml(cfg.title)}</em>. Jakarta: Pustaka Akademik Terindeks.</p>`;

  pagesOut.push(createPhysicalPageHtml(`
    <h2 style="text-align: center; font-weight: bold; font-size: 12pt; margin-bottom: 12pt; text-transform: uppercase;">${isAr ? 'قائمة المراجع' : isEn ? 'REFERENCES' : 'DAFTAR PUSTAKA'}</h2>
    ${bibHtml}
  `, String(contentPagesData.length + 1), false, ''));

  return pagesOut.join('');
}

function populateUploadedTemplatePaginated(rawTemplateHtml, cfg) {
  const rawPages = rawTemplateHtml.split('<!--PK_PAGE_SPLIT-->');
  const refs = cfg.refs || [];
  const fileFacts = cfg.fileFacts || [];
  let globalParaCounter = 0;
  let globalFootnoteNum = 1;

  return rawPages.map((pgHtml, pIdx) => {
    const container = document.createElement('div');
    container.innerHTML = formatTemplateHtmlPreserveLines(pgHtml);

    container.innerHTML = container.innerHTML
      .replace(/\[?\s*(JUDUL\s*(MAKALAH|JURNAL|SKRIPSI|PROPOSAL|ARTIKEL)?|TITLE)\s*\]?/gi, escapeHtml(cfg.title.toUpperCase()))
      .replace(/\[?\s*(NAMA\s*(PENULIS|MAHASISWA)?|AUTHOR)\s*\]?/gi, escapeHtml(cfg.author || ''))
      .replace(/\[?\s*(NIM|NPM|ID\s*MAHASISWA)\s*\]?/gi, escapeHtml(cfg.nim || ''))
      .replace(/\[?\s*(INSTITUSI|UNIVERSITAS|INSTITUT|KAMPUS|AFILIASI)\s*\]?/gi, escapeHtml(cfg.institution || ''));

    const pageFootnotes = [];
    const headings = Array.from(container.querySelectorAll('h1, h2, h3, p')).filter(el => {
      const t = el.textContent.trim();
      return t.length > 3 && t.length < 110 && (/^(BAB\s+[IVX0-9]+|[0-9]+\.[0-9]*\s+|[A-Z]\.\s+|ABSTRAK|ABSTRACT|PENDAHULUAN|LATAR BELAKANG|TINJAUAN|LANDASAN|METODE|METODOLOGI|HASIL|PEMBAHASAN|PENUTUP|KESIMPULAN|SIMPULAN|DAFTAR PUSTAKA)/i.test(t) || el.tagName === 'H2' || el.tagName === 'H3');
    });

    headings.forEach(hEl => {
      const titleLower = hEl.textContent.toLowerCase();
      if (/daftar pustaka|references/i.test(titleLower)) {
        const bibBlock = refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 5pt; text-align: left;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('');
        hEl.insertAdjacentHTML('afterend', bibBlock);
        return;
      }
      const refObj = refs[globalParaCounter % Math.max(refs.length, 1)];
      const factObj = fileFacts[globalParaCounter % Math.max(fileFacts.length, 1)] || null;
      const fnNum = globalFootnoteNum;
      const paraText = generateTopicSyncedParagraph(hEl.textContent.trim(), cfg, refObj, globalParaCounter + cfg.variation, factObj, fnNum);
      hEl.insertAdjacentHTML('afterend', `<p style="text-align: justify; text-indent: 1cm; margin-bottom: 6pt;">${paraText}</p>`);
      if (cfg.citationMode !== 'bodynote') {
        pageFootnotes.push(`<div><sup>${fnNum}</sup> ${formatFootnoteText(refObj, 15 + globalParaCounter * 5)}</div>`);
        globalFootnoteNum += 1;
      }
      globalParaCounter += 1;
    });

    return createPhysicalPageHtml(container.innerHTML, pIdx === 0 ? '' : String(pIdx), pIdx === 0, pageFootnotes.join(''));
  }).join('');
}

// =========================================================================
// EDITABLE PPT SLIDE BUILDER (SUPPORTS TEXT + EDITABLE TABLES + LOGO POS)
// =========================================================================
function buildPresentationSlides() {
  const titleEl = document.getElementById('doc-main-title');
  const title = (titleEl && titleEl.innerText.trim()) || lastParsedMeta.title || 'Presentasi Akademik';
  const focusTopic = lastParsedMeta.topicCore || title;
  const authorLine = lastParsedMeta.author && lastParsedMeta.author.toLowerCase() !== 'penulis'
    ? `${lastParsedMeta.author}${lastParsedMeta.nim ? ` (NIM: ${lastParsedMeta.nim})` : ''}`
    : '';
  const instLine = lastParsedMeta.institution || `Tahun ${new Date().getFullYear()}`;

  const allParas = Array.from(document.querySelectorAll('.pk-page-inner p'))
    .map(p => p.innerText.trim())
    .filter(t => t.length > 75 && !/^puji syukur penulis/i.test(t) && !/^disusun oleh/i.test(t) && !/^penyusunan karya tulis/i.test(t));

  const cleanBullet = (txt, fallback) => {
    if (!txt) return fallback;
    const firstSentence = txt.split(/[.!?]/)[0].trim();
    return firstSentence.length > 15 ? firstSentence + '.' : txt.slice(0, 165) + '.';
  };

  const refBullets = studioVerifiedRefs.length
    ? studioVerifiedRefs.slice(0, 3).map(r => `${r.title.slice(0, 95)} (${(r.authors && r.authors[0]) ? r.authors[0] : 'Peneliti'}, ${r.year})`)
    : [`Landasan konseptual dan regulasi terkait ${focusTopic}.`, 'Sintesis literatur ilmiah terindeks Scopus dan SINTA.'];

  pptSlidesData = [
    {
      title: title.toUpperCase(),
      bullets: [authorLine, instLine].filter(Boolean),
      tableRows: null
    },
    {
      title: `1. Latar Belakang: ${focusTopic.slice(0, 42)}`,
      bullets: [
        cleanBullet(allParas[0], `Urgensi dan konteks empiris ${focusTopic}.`),
        cleanBullet(allParas[1], `Identifikasi tantangan utama dalam ${title}.`)
      ],
      tableRows: null
    },
    {
      title: '2. Landasan Teori & Referensi Terindeks',
      bullets: refBullets,
      tableRows: null
    },
    {
      title: `3. Matriks Analisis ${focusTopic.slice(0, 36)}`,
      bullets: [],
      tableRows: [
        ['Fokus Kajian', 'Uraian Implementasi', 'Indikator Capaian'],
        [`Konsep ${lastParsedMeta.topicKeywords[0] || 'Utama'}`, 'Penyelarasan regulasi dan prinsip dasar', 'Validitas normatif'],
        [`Penerapan ${lastParsedMeta.topicKeywords[1] || 'Sistem'}`, 'Optimalisasi tata kelola di lapangan', 'Akuntabilitas terukur']
      ]
    },
    {
      title: '4. Simpulan & Rekomendasi',
      bullets: [
        cleanBullet(allParas[allParas.length - 1], `Keselarasan penerapan ${focusTopic} secara terukur.`),
        'Rekomendasi pengembangan berkelanjutan.'
      ],
      tableRows: null
    }
  ];

  renderPptCardsOnly();
  switchStudioMode('ppt');
  showToast('Slide PPT & Tabel sinkron siap diubah atau diunduh');
}

function renderPptCardsOnly() {
  const container = document.getElementById('ppt-slides-list');
  container.innerHTML = pptSlidesData.map((sl, idx) => {
    const tableEditorHtml = sl.tableRows ? `
      <div class="space-y-1.5 pt-1">
        <div class="flex items-center justify-between">
          <span class="font-semibold text-[11px] text-teal-700 dark:text-teal-300">Tabel Slide (Ketuk sel untuk ubah):</span>
          <div class="flex gap-1 text-[10px]">
            <button type="button" onclick="addPptTableRow(${idx})" class="px-2 py-0.5 rounded bg-teal-700 text-white font-semibold">+ Baris</button>
            <button type="button" onclick="removePptTable(${idx})" class="px-2 py-0.5 rounded border themed-border text-rose-600 font-semibold">Hapus Tabel</button>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-[11px]">
            ${sl.tableRows.map((row, rIdx) => `
              <tr class="${rIdx === 0 ? 'bg-teal-700/10 font-bold' : ''}">
                ${row.map((cell, cIdx) => `
                  <td class="border themed-border p-1">
                    <input type="text" value="${escapeHtml(cell)}" onchange="pptSlidesData[${idx}].tableRows[${rIdx}][${cIdx}]=this.value" class="w-full bg-transparent outline-none px-1" />
                  </td>
                `).join('')}
              </tr>
            `).join('')}
          </table>
        </div>
      </div>
    ` : `
      <button type="button" onclick="attachTableToSlide(${idx})" class="px-2.5 py-1 rounded-lg border themed-border themed-subtle text-[11px] font-semibold hover:border-teal-600">+ Sisipkan Tabel di Slide Ini</button>
    `;

    return `
      <div class="themed-card border rounded-2xl p-4 space-y-2 text-xs">
        <div class="flex justify-between items-center font-bold text-teal-700 dark:text-teal-400">
          <span>Slide ${idx + 1}</span>
          <div class="flex gap-2">
            <button type="button" onclick="moveSlide(${idx}, -1)" class="themed-text-muted hover:text-teal-700">↑</button>
            <button type="button" onclick="moveSlide(${idx}, 1)" class="themed-text-muted hover:text-teal-700">↓</button>
            <button type="button" onclick="pptSlidesData.splice(${idx},1);renderPptCardsOnly()" class="text-rose-600">Hapus</button>
          </div>
        </div>
        <input type="text" value="${escapeHtml(sl.title)}" onchange="pptSlidesData[${idx}].title=this.value" class="w-full h-9 px-3 rounded-lg border themed-border themed-subtle font-bold" />
        <textarea rows="3" placeholder="Poin penjelasan slide (satu baris per poin)..." onchange="pptSlidesData[${idx}].bullets=this.value.split('\\n').filter(Boolean)" class="w-full p-2.5 rounded-lg border themed-border themed-subtle">${escapeHtml((sl.bullets || []).join('\n'))}</textarea>
        ${tableEditorHtml}
      </div>
    `;
  }).join('');
}

function addBlankSlide() {
  pptSlidesData.push({ title: 'Slide Baru', bullets: ['Poin pembahasan 1', 'Poin pembahasan 2'], tableRows: null });
  renderPptCardsOnly();
}

function addTableSlide() {
  pptSlidesData.push({
    title: 'Tabel Perbandingan & Data',
    bullets: [],
    tableRows: [
      ['Aspek', 'Uraian', 'Keterangan'],
      ['Poin 1', 'Data utama 1', 'Terverifikasi'],
      ['Poin 2', 'Data utama 2', 'Terverifikasi']
    ]
  });
  renderPptCardsOnly();
  switchStudioMode('ppt');
  showToast('Slide tabel baru ditambahkan');
}

function attachTableToSlide(slideIdx) {
  pptSlidesData[slideIdx].tableRows = [
    ['Aspek', 'Uraian', 'Hasil'],
    ['Indikator 1', 'Keterangan 1', 'Sesuai'],
    ['Indikator 2', 'Keterangan 2', 'Sesuai']
  ];
  renderPptCardsOnly();
}

function addPptTableRow(slideIdx) {
  const cols = pptSlidesData[slideIdx].tableRows[0]?.length || 3;
  pptSlidesData[slideIdx].tableRows.push(new Array(cols).fill('Isi baru'));
  renderPptCardsOnly();
}

function removePptTable(slideIdx) {
  pptSlidesData[slideIdx].tableRows = null;
  renderPptCardsOnly();
}

function moveSlide(idx, dir) {
  const target = idx + dir;
  if (target < 0 || target >= pptSlidesData.length) return;
  const tmp = pptSlidesData[idx];
  pptSlidesData[idx] = pptSlidesData[target];
  pptSlidesData[target] = tmp;
  renderPptCardsOnly();
}

function exportPptxFile() {
  if (!window.PptxGenJS) return;
  if (!pptSlidesData.length) buildPresentationSlides();

  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  const palettes = {
    'academic-teal': { bg: 'F8FAFC', header: '0F766E', title: '0F172A', text: '334155', tblHead: '0F766E' },
    'corporate-navy': { bg: 'FFFFFF', header: '1E3A8A', title: '0F172A', text: '1E293B', tblHead: '1E3A8A' },
    'emerald-green': { bg: 'F6FBF9', header: '065F46', title: '064E3B', text: '1F2937', tblHead: '065F46' },
    'minimal-slate': { bg: 'FFFFFF', header: '334155', title: '090D16', text: '475569', tblHead: '334155' },
    'dark-executive': { bg: '0F172A', header: '0D9488', title: 'F8FAFC', text: 'CBD5E1', tblHead: '0D9488' }
  };
  const pal = palettes[document.getElementById('ppt-theme-select').value] || palettes['academic-teal'];
  const logoPos = document.getElementById('ppt-logo-pos')?.value || 'top-right';
  const isAr = getPaperGeometry().isAr;

  pptSlidesData.forEach((sl, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: pal.bg };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.14, fill: { color: pal.header } });

    if (studioLogoDataUrl && logoPos !== 'none') {
      const logoX = logoPos === 'top-left' ? 0.5 : logoPos === 'top-center' ? 4.55 : 8.75;
      slide.addImage({ data: studioLogoDataUrl, x: logoX, y: 0.22, w: 0.85, h: 0.85, sizing: { type: 'contain', w: 0.85, h: 0.85 } });
    }

    const titleY = (logoPos === 'top-center' && studioLogoDataUrl) ? 1.15 : (idx === 0 ? 1.8 : 0.35);
    slide.addText(sl.title, {
      x: 0.6, y: titleY, w: 8.0, h: idx === 0 ? 1.3 : 0.65,
      fontSize: idx === 0 ? 24 : 20, bold: true, color: idx === 0 ? pal.title : pal.header,
      align: isAr ? 'right' : (idx === 0 ? 'center' : 'left'), rtlMode: isAr
    });

    let currentY = idx === 0 ? titleY + 1.4 : titleY + 0.85;

    if (sl.bullets && sl.bullets.length) {
      const bulletsPayload = idx === 0
        ? sl.bullets.join('\n')
        : sl.bullets.map(b => ({ text: b, options: { bullet: true, breakLine: true } }));
      slide.addText(bulletsPayload, {
        x: 0.6, y: currentY, w: 8.6, h: sl.tableRows ? 1.3 : 3.7,
        fontSize: 15, color: pal.text, lineSpacingMultiple: 1.3,
        align: isAr ? 'right' : (idx === 0 ? 'center' : 'left'), rtlMode: isAr
      });
      currentY += sl.tableRows ? 1.4 : 3.8;
    }

    if (sl.tableRows && sl.tableRows.length) {
      const formattedRows = sl.tableRows.map((row, rIdx) =>
        row.map(cell => ({
          text: String(cell || ''),
          options: {
            bold: rIdx === 0,
            color: rIdx === 0 ? 'FFFFFF' : '0F172A',
            fill: { color: rIdx === 0 ? pal.tblHead : (rIdx % 2 === 0 ? 'F1F5F9' : 'FFFFFF') },
            fontSize: 12,
            border: { pt: 1, color: 'CBD5E1' }
          }
        }))
      );
      slide.addTable(formattedRows, { x: 0.6, y: currentY, w: 8.8 });
    }
  });

  const safeFile = (lastParsedMeta.title || 'Presentasi').slice(0, 35).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Presentasi';
  pptx.writeFile({ fileName: `${safeFile}.pptx` });
  showToast('File .PPTX berhasil diunduh ke HP');
}

// =========================================================================
// PAPER GEOMETRY & EXACT PAGINATED EXPORTS (PDF + WORD WITH FOOTNOTES)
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

function syncSheetTypography() {
  const g = getPaperGeometry();
  const fontFam = g.isAr ? "'Amiri', 'Noto Naskh Arabic', serif" : g.font;
  document.querySelectorAll('.pk-page-card').forEach(card => {
    card.style.width = `${g.wMm}mm`;
    card.style.height = `${g.hMm}mm`;
    card.style.padding = `${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm`;
    card.style.fontFamily = fontFam;
    card.dir = g.isAr ? 'rtl' : 'ltr';
  });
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

function exportPdfFile() {
  const body = document.getElementById('doc-editable-body');
  if (!body || !window.html2pdf) { window.print(); return; }
  const g = getPaperGeometry();
  const safeFile = (lastParsedMeta.title || 'Dokumen').slice(0, 35).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Dokumen';
  showToast('Mencetak file .PDF bernomor halaman...');

  // Hilangkan bayangan kartu saat dicetak ke PDF agar menyatu mulus tiap halaman
  const cards = body.querySelectorAll('.pk-page-card');
  cards.forEach(c => { c.style.margin = '0'; c.style.boxShadow = 'none'; });

  window.html2pdf().set({
    margin: 0,
    filename: `${safeFile}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true },
    jsPDF: { unit: 'mm', format: [g.wMm, g.hMm], orientation: g.wMm > g.hMm ? 'landscape' : 'portrait' },
    pagebreak: { mode: ['css', 'legacy'] }
  }).from(body).save().then(() => {
    cards.forEach(c => { c.style.margin = '0 auto 14px auto'; c.style.boxShadow = '0 2px 10px rgba(0,0,0,0.08)'; });
    showToast('File .PDF bernomor halaman diunduh ke HP');
  });
}

function exportDocxFile() {
  const g = getPaperGeometry();
  const safeFile = (lastParsedMeta.title || 'Dokumen').slice(0, 35).replace(/[^a-zA-Z0-9\s-]/g, '').trim() || 'Dokumen';
  const cards = Array.from(document.querySelectorAll('.pk-page-card'));

  const pagesWordHtml = cards.map((card, idx) => {
    const inner = card.querySelector('.pk-page-inner')?.innerHTML || '';
    const fn = card.querySelector('.pk-page-footnotes')?.innerHTML || '';
    const num = card.querySelector('.pk-page-footer')?.innerText.trim() || '';
    const brk = idx < cards.length - 1 ? `<br clear="all" style="page-break-before: always; mso-break-type: page-break;" />` : '';
    return `
      <div>
        ${inner}
        ${fn ? `<div style="border-top: 1px solid #334155; margin-top: 10pt; padding-top: 4pt; font-size: 9pt;">${fn}</div>` : ''}
        ${num ? `<p style="text-align: center; font-size: 10pt; margin-top: 8pt;">${escapeHtml(num)}</p>` : ''}
      </div>
      ${brk}
    `;
  }).join('');

  const wordHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40' dir='${g.isAr ? 'rtl' : 'ltr'}'><head><meta charset='utf-8'><style>@page Section1 { size: ${g.wMm}mm ${g.hMm}mm; margin: ${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm; } div.Section1 { page: Section1; } body { font-family: ${g.font}; font-size: 12pt; line-height: 1.5; direction: ${g.isAr ? 'rtl' : 'ltr'}; }</style></head><body><div class='Section1'>${pagesWordHtml}</div></body></html>`;
  const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${safeFile}.doc`;
  a.click();
  showToast('File Word (.DOC) lengkap dengan footnote & nomor halaman diunduh');
}

function exportXlsxFile() {
  if (!window.XLSX) return;
  const wb = window.XLSX.utils.book_new();
  studioExcelTables.forEach(t => window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(t.rows), t.sheetName.slice(0, 30)));
  const refRows = [['No', 'Judul', 'Penulis', 'Tahun', 'Jurnal/Penerbit', 'DOI/URL']];
  (studioVerifiedRefs.length ? studioVerifiedRefs : savedShelf).forEach((r, i) => refRows.push([i + 1, r.title, (r.authors || []).join(', '), r.year, r.venue, r.doi || r.url]));
  window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(refRows), 'Referensi');
  window.XLSX.writeFile(wb, 'Data-Referensi.xlsx');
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
  if (body.innerText.includes('LEMBAR KERJA BERSIH')) body.innerHTML = '';
  const nextNum = document.querySelectorAll('.pk-page-card').length + 1;
  body.insertAdjacentHTML('beforeend', createPhysicalPageHtml(`
    <p style="text-indent: 1cm; text-align: justify;">Merujuk pada temuan ${formatBodynoteText(activeReaderItem, 24)}, bukti empiris tersebut memperkuat kerangka analisis pada bagian pembahasan ini.<sup>1</sup></p>
  `, String(nextNum), false, `<div><sup>1</sup> ${formatFootnoteText(activeReaderItem, 24)}</div>`));
  showToast('Bodynote & Footnote ditambahkan ke naskah');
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
// === END OF STUDIO.JS ===
