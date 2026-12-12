// =========================================================================
// PUSTAKAKITA — STUDIO.JS (TEMPLATE CLONER, DEEP CHAPTERS, FOOTNOTES & PPT)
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
let uploadedTemplateHtml = '';
let uploadedTemplateName = '';
let uploadedTemplateDetectedType = 'makalah';
let studioExcelTables = [];
let studioVerifiedRefs = [];
let pptSlidesData = [];
let lastPromptCommand = '';
let variationCounter = 0;

let lastParsedMeta = {
  title: '', topicCore: '', topicKeywords: [], docType: 'makalah', docLang: 'id',
  targetPages: 10, citationMode: 'both', author: '', nim: '', institution: '',
  course: '', lecturer: '', wantsTable: false, wantsDiagram: false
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
  return String(str || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
    ? `<div class="pk-page-footnotes" style="border-top: 0.75pt solid #334155; margin-top: 6pt; padding-top: 4pt; font-size: 9pt; line-height: 1.3; color: #1e293b; text-align: left;">${footnotesHtml}</div>`
    : '';

  return `
    <div class="pk-page-card" style="
      width: ${g.wMm}mm; min-height: ${g.hMm}mm; height: ${g.hMm}mm;
      padding: ${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm;
      font-family: ${fontFam}; font-size: 12pt; line-height: 1.5;
      background: #ffffff; color: #090d16; box-sizing: border-box;
      display: flex; flex-direction: column; justify-content: space-between;
      margin: 0 auto 14px auto; box-shadow: 0 2px 10px rgba(0,0,0,0.08);
      overflow: hidden; page-break-after: always; break-after: page;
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
  if (body) {
    body.innerHTML = createPhysicalPageHtml(`
      <div style="text-align:center; padding-top: 65mm; color: #64748b; font-size: 11pt;">
        <p style="font-weight:bold; color:#0f172a; margin-bottom:6pt;">LEMBAR KERJA SIAP PAKAI (HP &amp; KOMPUTER)</p>
        <p>Unggah <strong>Template Acuan</strong> (opsional) lalu ketik judul, fokus pembahasan, Nama, NIM, dan kutipan (<strong>footnote / bodynote</strong>) di panel kiri.</p>
      </div>
    `, '', true, '');
  }
  pptSlidesData = [];
  const pptList = document.getElementById('ppt-slides-list');
  if (pptList) pptList.innerHTML = '';
  if (document.getElementById('doc-page-estimate')) document.getElementById('doc-page-estimate').textContent = 'Lembar Bersih';
  if (!isBoot) {
    activeTemplateMode = false;
    uploadedTemplateHtml = '';
    uploadedTemplateName = '';
    lastPromptCommand = '';
    if (document.getElementById('lbl-tpl-status')) document.getElementById('lbl-tpl-status').textContent = '.DOCX / .PDF';
    showToast('Lembar kerja dibersihkan total');
  }
}

// =========================================================================
// CONTEXT FILE UPLOAD & ANALYSIS (PDF, DOCX, XLSX, TXT, IMAGE OCR)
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

      if (file.name.endsWith('.txt')) {
        kind = 'Teks';
        extractedText = await file.text();
      } else if (file.name.endsWith('.docx') && window.mammoth) {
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
        kind = 'Foto/Gambar';
        lbl.textContent = 'OCR Foto...';
        const ocrRes = await window.Tesseract.recognize(file, 'ind+eng');
        extractedText = (ocrRes.data && ocrRes.data.text) ? ocrRes.data.text : '';
      }

      const cleanText = extractedText.replace(/\s+/g, ' ').trim();
      const sentences = extractedText.split(/(?<=[.!?])\s+|\r?\n+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length > 18);
      const keyTerms = extractTopKeywords(cleanText, 12);
      uploadedContextFiles.push({ name: file.name, kind, text: cleanText, sentences, keyTerms, rows });
    } catch {
      showToast(`Gagal membaca ${file.name}`);
    }
  }

  renderContextFilesBar();
  lbl.textContent = `${uploadedContextFiles.length} File ✓`;

  if (uploadedContextFiles.length) {
    const latest = uploadedContextFiles[uploadedContextFiles.length - 1];
    const previewFacts = latest.sentences.slice(0, 3).map(s => `• ${escapeHtml(s.slice(0, 200))}`).join('<br/>');
    addConversationBubble(
      'File Terbaca',
      `<p><strong>"${escapeHtml(latest.name)}" (${latest.kind}) siap digunakan (${latest.sentences.length} poin data).</strong></p>
       <div class="p-2 rounded-lg themed-card border themed-border text-[11px]">${previewFacts || 'Data siap dianalisis.'}</div>
       <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
         <button type="button" onclick="analyzeUploadedFileInFull()" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold">Bedah Isi File</button>
         <button type="button" onclick="turnUploadedFileIntoPaper()" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-semibold">Susun Jadi Makalah Utuh</button>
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
    document.getElementById('lbl-ctx-status').textContent = 'PDF/XLS/Foto';
    return;
  }
  bar.classList.remove('hidden');
  list.innerHTML = uploadedContextFiles.map((f, idx) => `
    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg themed-card border themed-border font-semibold text-[11px]">
      <span>📄 ${escapeHtml(f.name)}</span>
      <button type="button" onclick="uploadedContextFiles.splice(${idx},1);renderContextFilesBar()" class="text-rose-600 font-bold">✕</button>
    </span>
  `).join('');
}

function clearContextFiles() {
  uploadedContextFiles = [];
  renderContextFilesBar();
}

function extractTopKeywords(text, limit = 10) {
  const stopWords = new Set(['yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'adalah', 'ini', 'itu', 'atau', 'dalam', 'sebagai', 'oleh', 'tidak', 'akan', 'juga', 'dapat', 'karena', 'bahwa', 'tentang', 'mengenai', 'makalah', 'jurnal', 'skripsi', 'proposal', 'halaman', 'buatkan', 'buat', 'susunkan', 'the', 'and', 'of', 'to', 'in', 'is', 'for', 'that', 'with', 'on', 'as', 'are']);
  const freq = {};
  (text.toLowerCase().match(/[a-zA-Z\u0600-\u06FF]{4,}/g) || []).forEach(w => {
    if (!stopWords.has(w)) freq[w] = (freq[w] || 0) + 1;
  });
  return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, limit).map(e => e[0]);
}

function findRelevantFactsFromFiles(query, maxSentences = 10) {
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
// INSTANT FACTUAL Q&A / FILE ANALYZER
// =========================================================================
function detectTargetLanguage(prompt) {
  const manual = document.getElementById('st-doc-lang')?.value || 'auto';
  if (manual !== 'auto') return manual;
  const lower = prompt.toLowerCase();
  if (/[\u0600-\u06FF]/.test(prompt) || /\b(bahasa arab|arabic)\b/.test(lower)) return 'ar';
  if (/\b(english|bahasa inggris|in english)\b/.test(lower) || /^(what|how|why|explain|analyze|summarize)\b/i.test(prompt.trim())) return 'en';
  return 'id';
}

async function translateSnippetIfNeeded(text, targetLang) {
  if (!text || targetLang === 'id') return text;
  try {
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(text.slice(0, 2800))}`);
    const data = await res.json();
    return (data[0] || []).map(p => p[0]).join('') || text;
  } catch {
    return text;
  }
}

async function analyzeUploadedFileInFull() {
  if (!uploadedContextFiles.length) return;
  const latest = uploadedContextFiles[uploadedContextFiles.length - 1];
  document.getElementById('universal-input').value = `Bedah pokok masalah dan penyelesaian lengkap dari file ${latest.name}`;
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
  if (!q && !uploadedContextFiles.length) return showToast('Ketik pertanyaan atau lampirkan file dulu');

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

  let mainAnalysisId = '';
  if (fileFacts.length) {
    const coreIssue = fileFacts[0].sentence;
    const detail = fileFacts[1] ? fileFacts[1].sentence : '';
    const refNote = topRefs[0] ? ` Hal ini diperkuat oleh studi ${(topRefs[0].authors[0] || 'peneliti')} (${topRefs[0].year}) dalam "${topRefs[0].title}".` : '';
    mainAnalysisId = `Berdasarkan bukti langsung pada file lampiran, pokok bahasan/masalah utama adalah: "${coreIssue}"${detail ? ` Data pendukung menunjukkan bahwa "${detail}".` : ''}${refNote}`;
  } else if (topRefs.length) {
    mainAnalysisId = `Merujuk publikasi ilmiah terindeks terkait "${effectiveQuery}" oleh ${(topRefs[0].authors[0] || 'peneliti')} (${topRefs[0].year}): ${(topRefs[0].abstract || '').slice(0, 380)}.`;
  } else {
    mainAnalysisId = `Silakan lampirkan dokumen/foto terkait atau perjelas kata kunci spesifik untuk dianalisis.`;
  }

  const finalAnalysisText = await translateSnippetIfNeeded(mainAnalysisId, targetLang);
  const refsHtml = topRefs.length
    ? `<div class="pt-1 text-[11px] font-mono themed-text-muted">${topRefs.map(r => `<div>• ${escapeHtml(formatCitation(r, 'apa'))}</div>`).join('')}</div>`
    : '';

  addConversationBubble(
    'Hasil Analisis',
    `<div dir="${targetLang === 'ar' ? 'rtl' : 'ltr'}" class="space-y-1.5">
       <p class="leading-relaxed">${escapeHtml(finalAnalysisText)}</p>
       ${refsHtml}
       <button type="button" onclick="sendLastAnswerToPaper()" class="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-semibold text-[11px]">+ Masukkan ke Halaman Naskah</button>
     </div>`,
    true
  );

  window._lastGroundedAnswer = { text: finalAnalysisText, refs: topRefs };
  document.getElementById('universal-input').value = '';
  if (btn) { btn.disabled = false; btn.textContent = 'Jawab & Bedah File'; }
}

function sendLastAnswerToPaper() {
  const ans = window._lastGroundedAnswer;
  if (!ans) return;
  const body = document.getElementById('doc-editable-body');
  if (body.innerText.includes('LEMBAR KERJA SIAP PAKAI')) body.innerHTML = '';
  const fnBlock = (ans.refs || []).map((r, i) => `<div><sup>${i + 1}</sup> ${formatFootnoteText(r, 15 + i * 4)}</div>`).join('');
  const nextNum = document.querySelectorAll('.pk-page-card').length + 1;
  body.insertAdjacentHTML('beforeend', createPhysicalPageHtml(`
    <h2 style="font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 8pt; text-align: center;">ANALISIS &amp; PEMBAHASAN</h2>
    <p style="text-indent: 1cm; margin-bottom: 8pt; text-align: justify;">${escapeHtml(ans.text)}<sup>1</sup></p>
  `, String(nextNum), false, fnBlock));
  showToast('Halaman analisis & footnote ditambahkan');
}

// =========================================================================
// TEMPLATE UPLOADER & CLONER (KEEPS STRUCTURE, FILLS ALL CHAPTERS TO BIB)
// =========================================================================
async function handleStudioTemplateUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const lbl = document.getElementById('lbl-tpl-status');
  lbl.textContent = 'Membaca...';

  try {
    uploadedTemplateName = file.name;
    activeTemplateMode = true;
    document.getElementById('st-identity-layout').value = 'template-exact';

    if (file.name.endsWith('.docx') && window.mammoth) {
      const result = await window.mammoth.convertToHtml(
        { arrayBuffer: await file.arrayBuffer() },
        { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Heading 1'] => h2:fresh", "p[style-name='Heading 2'] => h3:fresh"] }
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
            ? `<h2 style="font-weight: bold; margin-top: 8pt; margin-bottom: 5pt;">${escapeHtml(lineText)}</h2>`
            : `<p style="margin-bottom: 5pt;">${escapeHtml(lineText)}</p>`;
        }).join('');
        pagesBlocks.push(pageHtml);
      }
      uploadedTemplateHtml = pagesBlocks.join('<!--PK_PAGE_SPLIT-->');
    } else {
      const txt = await file.text();
      uploadedTemplateHtml = txt.split(/\r?\n/).map(l => l.trim() ? `<p style="margin-bottom: 5pt;">${escapeHtml(l)}</p>` : '').join('');
    }

    const lowerAll = uploadedTemplateHtml.toLowerCase();
    if (/\b(issn|abstract|keywords|pendahuluan|metode penelitian|hasil dan pembahasan|imrad)\b/.test(lowerAll)) uploadedTemplateDetectedType = 'jurnal';
    else if (/\b(skripsi|tesis|disertasi|bab iv|bab v)\b/.test(lowerAll)) uploadedTemplateDetectedType = 'skripsi';
    else if (/\b(proposal|latar belakang|anggaran biaya)\b/.test(lowerAll)) uploadedTemplateDetectedType = 'proposal';
    else uploadedTemplateDetectedType = 'makalah';

    const rawPages = uploadedTemplateHtml.split('<!--PK_PAGE_SPLIT-->');
    document.getElementById('doc-editable-body').innerHTML = rawPages
      .map((pgHtml, i) => createPhysicalPageHtml(formatTemplateHtmlPreserveLines(pgHtml), i === 0 ? '' : String(i), i === 0, ''))
      .join('');
    lbl.textContent = `${uploadedTemplateDetectedType.toUpperCase()} ✓`;

    const currentInput = document.getElementById('universal-input').value.trim();
    if (currentInput) {
      await executeDocumentGeneration(currentInput, false, false);
    } else {
      addConversationBubble(
        'Template Siap Diisi Penuh',
        `<p><strong>Template "${escapeHtml(file.name)}" (${uploadedTemplateDetectedType.toUpperCase()}) berhasil dimuat sebagai model penulisan.</strong></p>
         <p class="text-[11px]">Sekarang ketik judul, topik pembahasan, Nama, dan NIM Anda lalu tekan <strong>Buatkan Naskah</strong> untuk mengisi seluruh bab hingga Daftar Pustaka.</p>`,
        true
      );
    }
  } catch {
    lbl.textContent = 'Gagal';
    showToast('Gagal membaca template');
  }
}

function formatTemplateHtmlPreserveLines(rawHtml) {
  const wrap = document.createElement('div');
  wrap.innerHTML = rawHtml;
  wrap.querySelectorAll('table').forEach(tbl => {
    tbl.style.width = '100%';
    tbl.style.borderCollapse = 'collapse';
    tbl.style.margin = '8pt 0';
    tbl.querySelectorAll('td, th').forEach(cell => { cell.style.border = '1px solid #0f172a'; cell.style.padding = '4pt'; });
  });
  wrap.querySelectorAll('p').forEach(p => {
    const txt = p.textContent.trim();
    if (!txt && !p.querySelector('img')) { p.style.height = '6pt'; return; }
    if (p.align === 'center' || p.style.textAlign === 'center') p.style.textAlign = 'center';
    else if (txt.length > 85) p.style.textAlign = 'justify';
    p.style.marginBottom = '5pt';
  });
  return wrap.innerHTML;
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
        if (firstInner.innerText.includes('LEMBAR KERJA SIAP PAKAI')) firstInner.innerHTML = '';
        firstInner.insertAdjacentHTML('afterbegin', `<div style="text-align:center; margin-bottom:10pt;"><img src="${studioLogoDataUrl}" alt="Logo" style="max-height:90px; max-width:200px; display:inline-block;" /></div>`);
      }
    }
    showToast('Logo asli terpasang');
  };
  reader.readAsDataURL(file);
}

// =========================================================================
// COMMAND PARSER & IDENTITY LAYOUTS
// =========================================================================
function parseNaturalCommand(prompt) {
  const lower = prompt.toLowerCase();
  const pageMatch = lower.match(/(\d+)\s*(halaman|lembar|hal|pages|page)/i);
  const targetPages = pageMatch ? Math.min(Math.max(parseInt(pageMatch[1], 10), 4), 40) : 12;

  let docType = activeTemplateMode ? uploadedTemplateDetectedType : 'makalah';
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

  const docLang
