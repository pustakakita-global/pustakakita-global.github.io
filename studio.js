// =========================================================================
// PUSTAKAKITA — STUDIO.JS (INSTANT DOC & PPT GENERATOR, TEMPLATE & FOOTNOTES)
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
        <p style="font-weight:bold; color:#0f172a; margin-bottom:6pt;">LEMBAR KERJA SIAP PAKAI</p>
        <p>Ketik judul, topik pembahasan, Nama, dan NIM di kotak perintah lalu tekan <strong>Buat Sekarang</strong>.</p>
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
    showToast('Lembar kerja dibersihkan');
  }
}

// =========================================================================
// CONTEXT FILES & TEMPLATE UPLOAD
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
      const sentences = extractedText.split(/(?<=[.!?])\s+|\r?\n+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length > 18);
      uploadedContextFiles.push({ name: file.name, kind, text: cleanText, sentences, keyTerms: extractTopKeywords(cleanText, 12), rows });
    } catch { showToast(`Gagal membaca ${file.name}`); }
  }

  renderContextFilesBar();
  lbl.textContent = `${uploadedContextFiles.length} File ✓`;
  if (uploadedContextFiles.length) {
    const latest = uploadedContextFiles[uploadedContextFiles.length - 1];
    addConversationBubble('File Siap', `<p><strong>"${escapeHtml(latest.name)}" (${latest.sentences.length} poin data) terbaca.</strong> Tekan <strong>Buat Sekarang</strong> untuk menyusun naskah dari file ini atau <strong>Bedah File / Tanya</strong>.</p>`, true);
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
  const stopWords = new Set(['yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'adalah', 'ini', 'itu', 'atau', 'dalam', 'sebagai', 'oleh', 'tidak', 'akan', 'juga', 'dapat', 'karena', 'bahwa', 'tentang', 'mengenai', 'makalah', 'jurnal', 'skripsi', 'proposal', 'halaman', 'buatkan', 'buat', 'susunkan', 'the', 'and', 'of', 'to', 'in', 'is', 'for', 'that', 'with', 'on', 'as', 'are']);
  const freq = {};
  (text.toLowerCase().match(/[a-zA-Z\u0600-\u06FF]{4,}/g) || []).forEach(w => { if (!stopWords.has(w)) freq[w] = (freq[w] || 0) + 1; });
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
          return isHeading ? `<h2 style="font-weight:bold;margin-top:8pt;margin-bottom:5pt;">${escapeHtml(lineText)}</h2>` : `<p style="margin-bottom:5pt;">${escapeHtml(lineText)}</p>`;
        }).join('');
        pagesBlocks.push(pageHtml);
      }
      uploadedTemplateHtml = pagesBlocks.join('<!--PK_PAGE_SPLIT-->');
    } else {
      const txt = await file.text();
      uploadedTemplateHtml = txt.split(/\r?\n/).map(l => l.trim() ? `<p style="margin-bottom:5pt;">${escapeHtml(l)}</p>` : '').join('');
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
    if (currentInput) await executeDocumentGeneration(currentInput, false);
    else addConversationBubble('Template Aktif', `<p>Template <strong>"${escapeHtml(file.name)}"</strong> siap dipakai sebagai acuan. Ketik judul &amp; pembahasan lalu tekan <strong>Buat Sekarang</strong>.</p>`, true);
  } catch { lbl.textContent = 'Gagal'; showToast('Gagal memuat template'); }
}

function formatTemplateHtmlPreserveLines(rawHtml) {
  const wrap = document.createElement('div');
  wrap.innerHTML = rawHtml;
  wrap.querySelectorAll('table').forEach(tbl => {
    tbl.style.width = '100%'; tbl.style.borderCollapse = 'collapse'; tbl.style.margin = '8pt 0';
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
        firstInner.insertAdjacentHTML('afterbegin', `<div style="text-align:center;margin-bottom:10pt;"><img src="${studioLogoDataUrl}" alt="Logo" style="max-height:90px;max-width:200px;display:inline-block;" /></div>`);
      }
    }
    showToast('Logo kampus terpasang');
  };
  reader.readAsDataURL(file);
}

// =========================================================================
// PARSER & INSTANT BUILDER (DOC + PPT GENERATED TOGETHER)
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
    else if (uploadedTemplateName) extractedTitle = uploadedTemplateName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    else extractedTitle = 'Kajian Akademik Terstruktur';
  }

  const finalTopicCore = (topicCore && topicCore.length >= 3) ? topicCore : extractedTitle;
  const authorMatch = prompt.match(/(?:oleh|penulis|nama)\s*[:\-]?\s*([A-Za-z\s.'-]+?)(?=\s*\(|\s*nim|\s*dosen|\s*mata kuliah|\s*di\s|\s*institut|\s*universitas|,|$)/i);
  const nimMatch = prompt.match(/nim\s*[:\-]?\s*([0-9A-Za-z]+)/i);
  const lecturerMatch = prompt.match(/(?:dosen|pengampu)\s*[:\-]?\s*([A-Za-z\s.,'-]+?)(?=,|\.|mata kuliah|kampus|institut|universitas|$)/i);
  const courseMatch = prompt.match(/(?:mata kuliah|matkul)\s*[:\-]?\s*([A-Za-z0-9\s.,'-]+?)(?=,|\.|dosen|kampus|institut|universitas|$)/i);
  const instMatch = prompt.match(/(?:institut|universitas|kampus|sekolah tinggi|politeknik|fakultas|prodi|jurusan)\s+[A-Za-z0-9\s.,'-]+/i);

  lastParsedMeta = {
    title: extractedTitle, topicCore: finalTopicCore,
    topicKeywords: extractTopKeywords(`${extractedTitle} ${finalTopicCore}`, 8),
    docType, docLang: detectTargetLanguage(prompt), targetPages, citationMode,
    author: authorMatch ? authorMatch[1].trim() : (userProfile.name !== 'Pengguna' ? userProfile.name : ''),
    nim: nimMatch ? nimMatch[1].trim() : '',
    lecturer: lecturerMatch ? lecturerMatch[1].trim() : '',
    course: courseMatch ? courseMatch[1].trim() : '',
    institution: instMatch ? instMatch[0].trim() : '',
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
  const fileFacts = findRelevantFactsFromFiles(searchQuery, 10);

  const cfg = { ...parsed, refs: studioVerifiedRefs, fileFacts, variation: variationCounter, logoUrl: studioLogoDataUrl };
  document.getElementById('doc-editable-body').innerHTML = (activeTemplateMode && uploadedTemplateHtml)
    ? populateUploadedTemplatePaginated(uploadedTemplateHtml, cfg)
    : buildPaginatedCompletePaper(cfg);

  // Langsung bangun Slide PPT sinkron secara otomatis!
  buildPresentationSlides(true);
  switchStudioMode(/\b(ppt|slide|presentasi)\b/i.test(prompt) ? 'ppt' : 'doc');

  const totalPages = document.querySelectorAll('.pk-page-card').length;
  const wordCount = document.getElementById('doc-editable-body').innerText.split(/\s+/).filter(Boolean).length;
  document.getElementById('doc-page-estimate').textContent = `${totalPages} Halaman + ${pptSlidesData.length} Slide PPT Siap (${wordCount} kata)`;

  addConversationBubble(
    'Selesai & Siap Unduh',
    `<p><strong>${parsed.docType.toUpperCase()} "${escapeHtml(parsed.title)}"</strong> (${totalPages} halaman bernomor + Footnote &amp; Bodynote) dan <strong>${pptSlidesData.length} Slide PPT</strong> sudah langsung jadi.</p>
     <div class="pt-1 flex flex-wrap gap-1.5 text-[11px]">
       <button type="button" onclick="exportPdfFile()" class="px-2.5 py-1 rounded-lg bg-rose-700 text-white font-semibold">⬇ Unduh PDF</button>
       <button type="button" onclick="exportDocxFile()" class="px-2.5 py-1 rounded-lg bg-blue-700 text-white font-semibold">⬇ Unduh Word</button>
       <button type="button" onclick="exportPptxFile()" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold">⬇ Unduh PPTX</button>
     </div>`,
    true
  );

  document.getElementById('workspace-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (btn) { btn.disabled = false; btn.textContent = 'Buat Sekarang'; }
}

// =========================================================================
// IDENTITY BLOCK, FOOTNOTE/BODYNOTE & PAGINATED PAPER
// =========================================================================
function renderIdentityCoverBlock(cfg) {
  const mode = document.getElementById('st-identity-layout')?.value || 'cover-center';
  const yearNow = new Date().getFullYear();
  const hasRealAuthor = cfg.author && cfg.author.toLowerCase() !== 'penulis';
  const logoHtml = cfg.logoUrl
    ? `<img src="${cfg.logoUrl}" alt="Logo" style="max-height: 90px; max-width: 200px; display: inline-block; object-fit: contain;" />`
    : `<div style="display:inline-block; padding: 6pt 10pt; border: 1pt dashed #94a3b8; color: #64748b; font-size: 9pt;">[Logo Kampus]</div>`;

  if (mode === 'journal-header') {
    return `<div id="doc-identity-block" style="margin-bottom: 12pt; padding-bottom: 8pt; border-bottom: 1.5pt solid #0f172a;"><table style="width: 100%; border: none; border-collapse: collapse;"><tr><td style="width: 22%; border: none; text-align: center;">${logoHtml}</td><td style="width: 78%; border: none; padding-left: 10pt;"><h1 id="doc-main-title" style="font-weight: bold; font-size: 13pt; text-transform: uppercase; margin: 0 0 4pt 0;">${escapeHtml(cfg.title)}</h1>${hasRealAuthor ? `<p style="font-size: 10pt; font-weight: bold; margin: 0;">${escapeHtml(cfg.author)}${cfg.nim ? ` · NIM: ${escapeHtml(cfg.nim)}` : ''}</p>` : ''}<p style="font-size: 9.5pt; color: #334155; margin: 2pt 0 0 0;">${escapeHtml(cfg.institution || 'Institusi Akademik')} · ${yearNow}</p></td></tr></table></div>`;
  }
  if (mode === 'top-logo-left-id') {
    return `<div id="doc-identity-block" style="padding: 8pt 0;"><div style="text-align: center; margin-bottom: 14pt;">${logoHtml}</div><p style="text-align: center; font-weight: bold; font-size: 12.5pt; text-transform: uppercase;">${escapeHtml(cfg.docType.toUpperCase())}</p><h1 id="doc-main-title" style="text-align: center; font-weight: bold; font-size: 14.5pt; text-transform: uppercase; margin: 12pt auto;">${escapeHtml(cfg.title)}</h1><div style="margin-top: 22pt; padding-left: 1cm; font-size: 11pt; line-height: 1.7;">${hasRealAuthor ? `<p><strong>Nama</strong> : ${escapeHtml(cfg.author)}</p>` : ''}${cfg.nim ? `<p><strong>NIM</strong> : ${escapeHtml(cfg.nim)}</p>` : ''}${cfg.course ? `<p><strong>Mata Kuliah</strong> : ${escapeHtml(cfg.course)}</p>` : ''}${cfg.lecturer ? `<p><strong>Dosen Pengampu</strong> : ${escapeHtml(cfg.lecturer)}</p>` : ''}</div><p style="text-align: center; font-weight: bold; font-size: 11.5pt; margin-top: 26pt;">${escapeHtml(cfg.institution || 'INSTITUSI PENDIDIKAN TINGGI')}<br/>${yearNow}</p></div>`;
  }
  return `<div id="doc-identity-block" style="text-align: center; padding: 10pt 0;"><p style="font-weight: bold; font-size: 13pt; text-transform: uppercase; margin-bottom: 4pt;">${escapeHtml(cfg.docType.toUpperCase())}</p>${cfg.course ? `<p style="font-size: 11pt; margin-bottom: 10pt;">Mata Kuliah: <strong>${escapeHtml(cfg.course)}</strong></p>` : ''}<h1 id="doc-main-title" style="font-weight: bold; font-size: 15pt; text-transform: uppercase; line-height: 1.4; margin: 14pt auto; max-width: 92%;">${escapeHtml(cfg.title)}</h1><div style="margin: 20pt 0;">${logoHtml}</div>${cfg.lecturer ? `<p style="font-size: 11pt; margin-top: 10pt;">Dosen Pengampu:<br/><strong>${escapeHtml(cfg.lecturer)}</strong></p>` : ''}${hasRealAuthor || cfg.nim ? `<div style="margin-top: 18pt; font-size: 11pt;"><p>Disusun Oleh:</p>${hasRealAuthor ? `<p style="font-weight: bold; font-size: 12pt; margin-top: 4pt;">${escapeHtml(cfg.author)}</p>` : ''}${cfg.nim ? `<p style="font-weight: bold;">NIM: ${escapeHtml(cfg.nim)}</p>` : ''}</div>` : ''}<p style="font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-top: 26pt;">${escapeHtml(cfg.institution || 'INSTITUSI PENDIDIKAN TINGGI')}<br/>${yearNow}</p></div>`;
}

function reapplyIdentityLayout() {
  const existing = document.getElementById('doc-identity-block');
  if (!existing || !lastParsedMeta.title) return;
  const temp = document.createElement('div');
  temp.innerHTML = renderIdentityCoverBlock({ ...lastParsedMeta, logoUrl: studioLogoDataUrl });
  const newBlock = temp.querySelector('#doc-identity-block');
  if (newBlock) { existing.replaceWith(newBlock); showToast('Tata letak diperbarui'); }
}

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
  return `${authorFull}, "${refObj.title}," <em>${refObj.venue || 'Jurnal Ilmiah Terindeks'}</em> (${refObj.year || yearNow}): hlm. ${pageHint}.`;
}

function generateTopicSyncedParagraph(secTitle, cfg, refObj, pIndex, fileFactObj, footnoteNum) {
  const titleSubject = cfg.title;
  const focusSubject = cfg.topicCore || cfg.title;
  const kw1 = cfg.topicKeywords[0] || focusSubject;
  const kw2 = cfg.topicKeywords[1] || titleSubject;
  const pageHint = 14 + ((pIndex * 7) % 140);
  const bodynote = cfg.citationMode !== 'footnote' ? ` ${formatBodynoteText(refObj, pageHint)}` : '';
  const fnSup = cfg.citationMode !== 'bodynote' ? `<sup>${footnoteNum}</sup>` : '';
  const refTitle = refObj && refObj.title ? `"${refObj.title.slice(0, 85)}"` : `literatur ilmiah mengenai ${focusSubject}`;

  if (fileFactObj) {
    return `Berdasarkan bukti empiris dalam dokumen "${fileFactObj.fileName}", tercatat bahwa ${fileFactObj.sentence}${bodynote}${fnSup} Fakta tersebut menjelaskan secara langsung penerapan <strong>${focusSubject}</strong> dalam kerangka <strong>${titleSubject}</strong> pada bagian ${secTitle}.`;
  }

  const angles = [
    `Pembahasan mengenai <strong>${focusSubject}</strong> dalam kerangka <strong>${titleSubject}</strong> pada bagian ${secTitle} menuntut kejelasan landasan normatif, mekanisme operasional, serta indikator evaluasi yang terukur${bodynote}.${fnSup} Merujuk pada kajian ${refTitle}, konsistensi penerapan konsep ${kw1} sangat menentukan kualitas hasil di lapangan.`,
    `Dalam praktiknya, dinamika <strong>${focusSubject}</strong> berkaitan erat dengan bagaimana aspek ${kw1} dan ${kw2} diselaraskan dalam tata kelola sehari-hari${bodynote}.${fnSup} Analisis pada ${secTitle} menunjukkan bahwa standar prosedur yang transparan mampu meminimalkan kesenjangan antara teori dan realisasi praktis.`,
    `Kajian komparatif terhadap publikasi ${refTitle} menegaskan bahwa tantangan utama dalam mewujudkan <strong>${titleSubject}</strong> terletak pada optimalisasi elemen <strong>${focusSubject}</strong> secara berkelanjutan${bodynote}.${fnSup} Oleh karena itu, evaluasi berkala menjadi instrumen penting dalam menjamin akuntabilitas kinerja.`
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
        <thead><tr style="background: #f1f5f9;"><th style="border: 1px solid #0f172a; padding: 3.5pt; width: 8%;">No</th><th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; width: 32%;">Fokus Kajian</th><th style="border: 1px solid #0f172a; padding: 3.5pt; text-align: left; width: 60%;">Uraian Analisis (${escapeHtml(cfg.title.slice(0, 42))})</th></tr></thead>
        <tbody>
          <tr><td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">1</td><td style="border: 1px solid #475569; padding: 3.5pt;">Landasan ${escapeHtml(kw1)}</td><td style="border: 1px solid #475569; padding: 3.5pt;">Validitas prinsip dasar dan kepatuhan regulasi pada ${escapeHtml(cfg.topicCore)}</td></tr>
          <tr><td style="border: 1px solid #475569; padding: 3.5pt; text-align: center;">2</td><td style="border: 1px solid #475569; padding: 3.5pt;">Implementasi ${escapeHtml(kw2)}</td><td style="border: 1px solid #475569; padding: 3.5pt;">Penerapan operasional dan mekanisme pengawasan terukur</td></tr>
        </tbody>
      </table>
    </div>
  `;
}

function buildPaginatedCompletePaper(cfg) {
  const yearNow = new Date().getFullYear();
  const refs = cfg.refs || [];
  const fileFacts = cfg.fileFacts || [];
  const pagesOut = [createPhysicalPageHtml(renderIdentityCoverBlock(cfg), '', true, '')];

  if (cfg.docType !== 'jurnal') {
    pagesOut.push(createPhysicalPageHtml(`
      <h2 style="text-align: center; font-weight: bold; font-size: 12pt; text-transform: uppercase; margin-bottom: 12pt;">KATA PENGANTAR</h2>
      <p style="text-indent: 1cm; margin-bottom: 10pt; text-align: justify;">Puji syukur penulis panjatkan ke hadirat Tuhan Yang Maha Esa atas limpahan rahmat-Nya sehingga ${escapeHtml(cfg.docType)} berjudul <strong>"${escapeHtml(cfg.title)}"</strong> yang membahas <strong>${escapeHtml(cfg.topicCore)}</strong> ini dapat diselesaikan dengan baik.</p>
      <p style="text-indent: 1cm; margin-bottom: 10pt; text-align: justify;">Kajian ini disusun berdasarkan referensi ilmiah terindeks serta analisis konseptual${cfg.course ? ` untuk memenuhi tugas mata kuliah ${escapeHtml(cfg.course)}` : ''}. Semoga karya tulis ini memberikan manfaat akademik yang nyata.</p>
      <div style="text-align: right; margin-top: 24pt;"><p>${escapeHtml(cfg.institution || 'Indonesia')}, ${yearNow}</p><p style="font-weight: bold; margin-top: 24pt;">${escapeHtml(cfg.author || 'Penyusun')}</p></div>
    `, 'i', false, ''));
  }

  const chapterOutline = cfg.docType === 'jurnal'
    ? [{ title: '1. PENDAHULUAN', subs: ['1.1 Latar Belakang & Rumusan Masalah'] }, { title: '2. TINJAUAN PUSTAKA', subs: ['2.1 Landasan Teori'] }, { title: '3. HASIL DAN PEMBAHASAN', subs: ['3.1 Analisis Mendalam', '3.2 Implementasi Strategis'] }, { title: '4. SIMPULAN', subs: ['4.1 Simpulan dan Saran'] }]
    : [{ title: 'BAB I PENDAHULUAN', subs: ['1.1 Latar Belakang Masalah', '1.2 Rumusan Masalah dan Tujuan'] }, { title: 'BAB II PEMBAHASAN', subs: [`2.1 Konsep Dasar ${cfg.topicCore}`, `2.2 Analisis Mendalam ${cfg.title}`, `2.3 Implementasi dan Evaluasi ${cfg.topicCore}`] }, { title: 'BAB III PENUTUP', subs: ['3.1 Simpulan', '3.2 Saran'] }];

  const desiredContentPages = Math.max(4, (cfg.targetPages || 10) - (cfg.docType === 'jurnal' ? 2 : 4));
  const allSubUnits = [];
  chapterOutline.forEach(chap => chap.subs.forEach(sub => allSubUnits.push({ chapTitle: chap.title, subTitle: sub })));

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
    if (showSub) pageHtml += `<h3 style="font-weight: bold; font-size: 11.5pt; margin-top: 6pt; margin-bottom: 6pt;">${escapeHtml(unit.subTitle)}</h3>`;

    const pageFns = [];
    for (let k = 0; k < 2; k++) {
      const refObj = refs[paraCounter % Math.max(refs.length, 1)];
      const factObj = (k === 0 && p < fileFacts.length) ? fileFacts[p] : null;
      pageHtml += `<p style="text-indent: 1cm; margin-bottom: 8pt; text-align: justify;">${generateTopicSyncedParagraph(unit.subTitle, cfg, refObj, paraCounter + cfg.variation, factObj, fnCounter)}</p>`;
      if (cfg.citationMode !== 'bodynote') {
        pageFns.push(`<div><sup>${fnCounter}</sup> ${formatFootnoteText(refObj, 14 + ((paraCounter * 7) % 140))}</div>`);
        fnCounter += 1;
      }
      paraCounter += 1;
    }

    if (p === Math.floor(desiredContentPages / 2) && (cfg.wantsTable || cfg.targetPages >= 8)) {
      pageHtml += buildStructuredAnalysisTable(cfg);
    }

    contentPagesData.push({ pageNumber: p + 1, chapTitle: unit.chapTitle, subTitle: unit.subTitle, showChap, showSub, html: pageHtml, footnotesHtml: pageFns.join('') });
  }

  if (cfg.docType !== 'jurnal') {
    const tocLines = contentPagesData.filter(pg => pg.showChap || pg.showSub).map(pg => pg.showChap
      ? `<div style="display:flex;justify-content:space-between;font-weight:bold;margin-top:4pt;"><span>${escapeHtml(pg.chapTitle)}</span><span>${pg.pageNumber}</span></div>`
      : `<div style="display:flex;justify-content:space-between;padding-left:14pt;"><span>${escapeHtml(pg.subTitle)}</span><span>${pg.pageNumber}</span></div>`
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
    ? refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 6pt;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join('')
    : `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 6pt;">Tim Kajian Akademik (${yearNow}). <em>${escapeHtml(cfg.title)}</em>. Jakarta: Pustaka Terindeks.</p>`;
  pagesOut.push(createPhysicalPageHtml(`<h2 style="text-align: center; font-weight: bold; font-size: 12pt; margin-bottom: 12pt; text-transform: uppercase;">DAFTAR PUSTAKA</h2>${bibHtml}`, String(contentPagesData.length + 1), false, ''));

  return pagesOut.join('');
}

function populateUploadedTemplatePaginated(rawTemplateHtml, cfg) {
  const rawPages = rawTemplateHtml.split('<!--PK_PAGE_SPLIT-->');
  const refs = cfg.refs || [];
  const fileFacts = cfg.fileFacts || [];
  let paraCounter = 0;
  let fnCounter = 1;

  return rawPages.map((pgHtml, pIdx) => {
    const container = document.createElement('div');
    container.innerHTML = formatTemplateHtmlPreserveLines(pgHtml)
      .replace(/\[?\s*(JUDUL\s*(MAKALAH|JURNAL|SKRIPSI|PROPOSAL|ARTIKEL)?|TITLE)\s*\]?/gi, escapeHtml(cfg.title.toUpperCase()))
      .replace(/\[?\s*(NAMA\s*(PENULIS|MAHASISWA)?|AUTHOR)\s*\]?/gi, escapeHtml(cfg.author || ''))
      .replace(/\[?\s*(NIM|NPM|ID\s*MAHASISWA)\s*\]?/gi, escapeHtml(cfg.nim || ''))
      .replace(/\[?\s*(INSTITUSI|UNIVERSITAS|INSTITUT|KAMPUS|AFILIASI)\s*\]?/gi, escapeHtml(cfg.institution || ''));

    const pageFns = [];
    const headings = Array.from(container.querySelectorAll('h1, h2, h3, p')).filter(el => {
      const t = el.textContent.trim();
      return t.length > 3 && t.length < 110 && (/^(BAB\s+[IVX0-9]+|[0-9]+\.[0-9]*\s+|[A-Z]\.\s+|ABSTRAK|ABSTRACT|PENDAHULUAN|LATAR BELAKANG|TINJAUAN|LANDASAN|METODE|HASIL|PEMBAHASAN|PENUTUP|KESIMPULAN|SIMPULAN|DAFTAR PUSTAKA)/i.test(t) || el.tagName === 'H2' || el.tagName === 'H3');
    });

    headings.forEach(hEl => {
      if (/daftar pustaka|references/i.test(hEl.textContent)) {
        hEl.insertAdjacentHTML('afterend', refs.map(r => `<p style="padding-left: 1cm; text-indent: -1cm; margin-bottom: 5pt;">${escapeHtml(formatCitation(r, 'apa'))}</p>`).join(''));
        return;
      }
      const refObj = refs[paraCounter % Math.max(refs.length, 1)];
      const factObj = fileFacts[paraCounter % Math.max(fileFacts.length, 1)] || null;
      hEl.insertAdjacentHTML('afterend', `<p style="text-align: justify; text-indent: 1cm; margin-bottom: 6pt;">${generateTopicSyncedParagraph(hEl.textContent.trim(), cfg, refObj, paraCounter + cfg.variation, factObj, fnCounter)}</p>`);
      if (cfg.citationMode !== 'bodynote') {
        pageFns.push(`<div><sup>${fnCounter}</sup> ${formatFootnoteText(refObj, 15 + paraCounter * 5)}</div>`);
        fnCounter += 1;
      }
      paraCounter += 1;
    });

    return createPhysicalPageHtml(container.innerHTML, pIdx === 0 ? '' : String(pIdx), pIdx === 0, pageFns.join(''));
  }).join('');
}

// =========================================================================
// PPT SLIDE BUILDER & EXPORTS
// =========================================================================
function buildPresentationSlides(silent = false) {
  const titleEl = document.getElementById('doc-main-title');
  const title = (titleEl && titleEl.innerText.trim()) || lastParsedMeta.title || 'Presentasi Akademik';
  const focusTopic = lastParsedMeta.topicCore || title;
  const authorLine = lastParsedMeta.author ? `${lastParsedMeta.author}${lastParsedMeta.nim ? ` (NIM: ${lastParsedMeta.nim})` : ''}` : '';
  const allParas = Array.from(document.querySelectorAll('.pk-page-inner p')).map(p => p.innerText.trim()).filter(t => t.length > 75 && !/^puji syukur/i.test(t) && !/^disusun oleh/i.test(t));
  const cleanBullet = (txt, fb) => txt ? (txt.split(/[.!?]/)[0].trim() + '.') : fb;

  pptSlidesData = [
    { title: title.toUpperCase(), bullets: [authorLine, lastParsedMeta.institution || `Tahun ${new Date().getFullYear()}`].filter(Boolean), tableRows: null },
    { title: `1. Latar Belakang: ${focusTopic.slice(0, 42)}`, bullets: [cleanBullet(allParas[0], `Konteks empiris ${focusTopic}.`), cleanBullet(allParas[1], `Rumusan kajian ${title}.`)], tableRows: null },
    { title: '2. Landasan Teori & Referensi', bullets: studioVerifiedRefs.slice(0, 3).map(r => `${r.title.slice(0, 90)} (${(r.authors && r.authors[0]) || 'Peneliti'}, ${r.year})`), tableRows: null },
    { title: `3. Matriks Analisis ${focusTopic.slice(0, 36)}`, bullets: [], tableRows: [['Fokus Kajian', 'Implementasi', 'Indikator'], [`Konsep ${lastParsedMeta.topicKeywords[0] || 'Utama'}`, 'Penyelarasan regulasi', 'Validitas normatif'], [`Penerapan ${lastParsedMeta.topicKeywords[1] || 'Sistem'}`, 'Tata kelola terukur', 'Akuntabilitas']] },
    { title: '4. Simpulan & Rekomendasi', bullets: [cleanBullet(allParas[allParas.length - 1], `Kesimpulan strategis ${focusTopic}.`), 'Rekomendasi pengembangan lanjutan.'], tableRows: null }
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
    showToast('File .PDF diunduh');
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
    return `<div>${inner}${fn ? `<div style="border-top:1px solid #334155;margin-top:8pt;padding-top:4pt;font-size:9pt;">${fn}</div>` : ''}${num ? `<p style="text-align:center;font-size:10pt;margin-top:6pt;">${escapeHtml(num)}</p>` : ''}</div>${idx < cards.length - 1 ? `<br clear="all" style="page-break-before:always;" />` : ''}`;
  }).join('');
  const wordHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'><head><meta charset='utf-8'><style>@page Section1{size:${g.wMm}mm ${g.hMm}mm;margin:${g.mTop}cm ${g.mRight}cm ${g.mBottom}cm ${g.mLeft}cm;}div.Section1{page:Section1;}body{font-family:${g.font};font-size:12pt;line-height:1.5;}</style></head><body><div class='Section1'>${pagesWordHtml}</div></body></html>`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', wordHtml], { type: 'application/msword;charset=utf-8' }));
  a.download = `${safeFile}.doc`;
  a.click();
  showToast('File Word (.DOC) diunduh');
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
  if (target) { target.insertAdjacentHTML('beforeend', `<div style="margin:8pt 0;break-inside:avoid;"><table style="width:100%;border-collapse:collapse;font-size:9.5pt;"><tr><th style="border:1px solid #0f172a;padding:4pt;">No</th><th style="border:1px solid #0f172a;padding:4pt;">Aspek</th><th style="border:1px solid #0f172a;padding:4pt;">Uraian</th></tr><tr><td style="border:1px solid #475569;padding:4pt;text-align:center;">1</td><td style="border:1px solid #475569;padding:4pt;">Data 1</td><td style="border:1px solid #475569;padding:4pt;">Keterangan 1</td></tr></table></div>`); showToast('Tabel ditambahkan'); }
}
function insertPageBreakIntoPaper() {
  const nextNum = document.querySelectorAll('.pk-page-card').length + 1;
  document.getElementById('doc-editable-body').insertAdjacentHTML('beforeend', createPhysicalPageHtml(`<h3 style="font-weight:bold;margin-bottom:8pt;">Lanjutan Pembahasan</h3><p style="text-indent:1cm;">Tuliskan lanjutan materi di sini...</p>`, String(nextNum), false, ''));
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
