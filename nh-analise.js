/* ═══ UMA ANÁLISE SÓ — 17/12/2026 ════════════════════════════════════════
   Pedido do dono: "pra que duas análises? junta as duas"; "não precisar
   ficar relendo a documentação do Dossiê IA"; "uma única análise: a do
   edital junto com a viabilidade e a precificação dos itens".

   Uma leitura do edital devolve tudo: resumo, prazos, regras, habilitação,
   riscos, a nota de viabilidade (vai para o cliente), como se disputa o
   preço e os itens (viram a planilha do cliente).

   De onde vem a economia:
   · o PDF vira TEXTO aqui no navegador; só página escaneada vai como imagem;
   · os documentos da empresa NÃO vão para a IA: ela diz o que o edital exige
     e o sistema confere com Certidões, Documentação e Dossiê já lidos. Por
     isso a conferência se atualiza sozinha, sem gastar nada, quando uma
     certidão é renovada ou quando se troca de empresa;
   · não há segunda chamada para a nota nem para os itens;
   · o mesmo edital para outra empresa aproveita a leitura que já existe;
   · chamada cara não é repetida às cegas, e resposta cortada é aproveitada.
   Depende das funções do gestao.html (ALL, db, fbSave, _hbFontes, _ae*...).
   ═══════════════════════════════════════════════════════════════════════ */

var _anaCtx = null;            /* {chave, emp, titulo, avulsa, reg} da janela aberta */
var _anaArqs = [];             /* arquivos da janela: {nome, tam, id|buf, de, usar, ordem, seu} */
var _anRodando = {};           /* chave → frase do andamento */
var AN_MAX_TEXTO = 800000, AN_MAX_IMG = 60, AN_MAX_ITENS = 80;

/* ── 1. Quais arquivos são do edital ───────────────────────────────── */
function _anClasse(nome) {
  var n = String(nome || '').replace(/[_\-.]+/g, ' ');
  var doEdital = /edital|aviso|termo de ref|\btr\b|anexo|minuta|modelo|projeto b|estudo t|errata|retifica|esclarec|planilha/i.test(n);
  var seu = !doEdital && /certid|\bcnds?\b|cndt|fgts|\bcrf\b|contrato social|altera[cç][aã]o contratual|\bcnpj\b|\brg\b|\bcnh\b|\bcpf\b|balan[cç]o|\bdre\b|atestado|procura[cç]|alvar|habilita[cç]|declara[cç]|dossi|proposta|comprovante|sicaf|fal[eê]ncia|inscri[cç][aã]o|federal|estadual|trabalhista/i.test(n);
  /* Preparatórios: não são fonte de item, preço nem exigência (18/12/2026). */
  var ordem = /\betp\b|estudo t[eé]cnico|mapa de (gerenciamento|risco|pre[cç]o|cota)|pesquisa de pre[cç]o|cota[cç][oõ]es/i.test(n) ? 5 : /edital|aviso/i.test(n) ? 0 : /errata|retifica|esclarec|impugna|adendo|termo de ref|\btr\b|projeto b[aá]sico/i.test(n) ? 1
    : /planilha|or[cç]amento|anexo|modelo/i.test(n) ? 2 : /minuta|contrato|\bata\b/i.test(n) ? 3 : 4;
  return { ordem: ordem, seu: seu };
}
function _anNovoArq(o) { var c = _anClasse(o.nome); o.ordem = c.ordem; o.seu = c.seu; o.usar = o.de === 'manual' || !c.seu; return o; }
var AN_LEGIVEL = /\.(pdf|docx|xlsx?|csv|txt|zip|png|jpe?g|webp)$/i;

async function _anListarPasta(folderId, key, nivel) {
  var q = encodeURIComponent("'" + folderId + "' in parents and trashed=false");
  var r = await fetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name,mimeType,size)&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true&key=' + key);
  if (!r.ok) throw new Error('não consegui abrir a pasta (HTTP ' + r.status + '). Confira se ela está como "Qualquer pessoa com o link"');
  var fs = (await r.json()).files || [], out = [];
  fs.forEach(function (f) {
    if (f.mimeType === 'application/vnd.google-apps.folder') return;
    var gdoc = /google-apps\.(document|spreadsheet)/.test(f.mimeType);
    var nome = f.name + (AN_LEGIVEL.test(f.name) || gdoc ? '' : /pdf/.test(f.mimeType) ? '.pdf' : /^image\//.test(f.mimeType) ? '.jpg' : '');
    out.push(_anNovoArq({ nome: nome, tam: +f.size || 0, id: f.id, gdoc: gdoc ? f.mimeType : '', de: 'pasta' }));
  });
  if (!nivel) {
    var subs = fs.filter(function (f) { return f.mimeType === 'application/vnd.google-apps.folder'; }).slice(0, 8);
    for (var i = 0; i < subs.length; i++) try {
      var sd = _anClasse(subs[i].name).seu;
      (await _anListarPasta(subs[i].id, key, 1)).forEach(function (a) { a.nome = subs[i].name + ' / ' + a.nome; if (sd) { a.seu = true; a.usar = false; } out.push(a); });
    } catch (_e) { console.warn('[análise] subpasta', _e); }
  }
  return out;
}
/* As linhas do processo, do card pedido para os irmãos. */
function _anLinhas(chave) {
  return _fpChavesDe(chave).map(function (k) {
    var id = k.slice(2), l = k.charAt(0) === 'e' ? (ALL.editais || []) : (ALL.andamento || []).concat(ALL.finalizados || []);
    return { k: k, r: l.find(function (x) { return String(x[0]) === id; }) };
  }).filter(function (x) { return x.r; });
}
function _anPncpDe(chave) {
  var m = null;
  _anLinhas(chave).forEach(function (x) { m = m || String(x.r._pncp || '').match(/^(\d{14})-\d+-0*(\d+)\/(\d{4})$/); });
  return m ? { cnpj: m[1], seq: m[2], ano: m[3] } : null;
}
function _anPastaDe(chave) {
  var f = null;
  _anLinhas(chave).forEach(function (x) { (x.k.charAt(0) === 'e' ? [14, 13] : [19]).forEach(function (i) { f = f || nhExtrairFolderId(x.r[i]); }); });
  return f;
}
/* Pasta do Drive primeiro; sem edital nela, os documentos do PNCP. */
async function _anFontes(chave) {
  var out = [], aviso = '', pasta = _anPastaDe(chave), key = localStorage.getItem('nh_drive_key');
  if (pasta && key) try { out = await _anListarPasta(pasta, key); } catch (e) { aviso = e.message; }
  else if (pasta) aviso = 'a leitura da pasta do Drive não está configurada neste computador';
  /* Link do card que é um arquivo do Drive, e não uma pasta. */
  if (!pasta && key) _anLinhas(chave).forEach(function (x) { var m = x.k.charAt(0) === 'e' && String(x.r[13] || '').match(/\/(?:file|document)\/d\/([\w-]{10,})/); if (m) out.push(_anNovoArq({ nome: 'Edital (link do card).pdf', tam: 0, id: m[1], gdoc: /\/document\//.test(x.r[13]) ? 'application/vnd.google-apps.document' : '', de: 'pasta' })); });
  var pn = _anPncpDe(chave);
  if (pn && !out.some(function (a) { return a.usar && AN_LEGIVEL.test(a.nome) && a.ordem < 4; }))
    out.push(_anNovoArq({ nome: 'Documentos publicados no PNCP.zip', tam: 0, pncp: pn, de: 'pncp' }));
  /* O mesmo arquivo em duas subpastas entra uma vez. */
  var vistos = {};
  out = out.filter(function (a) { var k = a.nome.split(' / ').pop().toLowerCase() + '|' + a.tam; if (a.tam && vistos[k]) return false; vistos[k] = 1; return true; });
  return { arqs: out.sort(function (a, b) { return a.ordem - b.ordem; }), aviso: aviso };
}

/* ── 2. Arquivo → texto ────────────────────────────────────────────── */
async function _anBaixar(a) {
  if (a.buf) return a.buf;
  var key = localStorage.getItem('nh_drive_key'), u;
  if (a.pncp) u = NH_API + '/api/pncp/edital-zip?cnpj=' + a.pncp.cnpj + '&ano=' + a.pncp.ano + '&seq=' + a.pncp.seq;
  else if (a.gdoc) u = 'https://www.googleapis.com/drive/v3/files/' + a.id + '/export?mimeType=' + encodeURIComponent(/spreadsheet/.test(a.gdoc) ? 'text/csv' : 'text/plain') + '&key=' + key;
  else u = 'https://www.googleapis.com/drive/v3/files/' + a.id + '?alt=media&supportsAllDrives=true&key=' + key;
  var r = await fetch(u);
  if (!r.ok) throw new Error(a.pncp ? (r.status === 404 ? 'o PNCP não tem documentos publicados' : 'o PNCP não entregou os documentos agora') : 'não baixou (HTTP ' + r.status + ')');
  return r.arrayBuffer();
}

/* Leitor de .zip (o .docx também é um): só o que precisamos. */
async function _anZip(buf) {
  var d = new DataView(buf), u8 = new Uint8Array(buf), fim = -1;
  for (var i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (d.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error('arquivo .zip inválido');
  var n = d.getUint16(fim + 10, true), p = d.getUint32(fim + 16, true), out = [];
  for (var k = 0; k < n && p + 46 <= u8.length; k++) {
    if (d.getUint32(p, true) !== 0x02014b50) break;
    var fl = d.getUint16(p + 8, true), met = d.getUint16(p + 10, true), comp = d.getUint32(p + 20, true), ln = d.getUint16(p + 28, true);
    var nb = u8.subarray(p + 46, p + 46 + ln), nome;
    try { nome = new TextDecoder('utf-8', { fatal: true }).decode(nb); } catch (_e) { nome = new TextDecoder('windows-1252').decode(nb); }
    out.push({ nome: nome, met: met, comp: comp, off: d.getUint32(p + 42, true), cifrado: !!(fl & 1) });
    p += 46 + ln + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return out.filter(function (e) { return !/\/$|__MACOSX/.test(e.nome); }).map(function (e) {
    e.ler = async function () {
      if (e.cifrado) throw new Error('arquivo com senha');
      var ini = e.off + 30 + d.getUint16(e.off + 26, true) + d.getUint16(e.off + 28, true), bruto = u8.slice(ini, ini + e.comp);
      if (e.met === 0) return bruto.buffer;
      if (e.met !== 8) throw new Error('compactação não suportada');
      return new Response(new Blob([bruto]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    };
    return e;
  });
}

var _anPdfJs = null;
function _anCarregarPdfJs() {
  return _anPdfJs = _anPdfJs || new Promise(function (ok, nao) {
    var b = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/', s = document.createElement('script');
    s.src = b + 'pdf.min.js';
    s.onload = function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = b + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
    s.onerror = function () { _anPdfJs = null; nao(new Error('não carregou o leitor de PDF (internet?)')); };
    document.head.appendChild(s);
  });
}
async function _anPdf(buf, lim, prog) {
  var lib = await _anCarregarPdfJs(), doc;
  try { doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 }).promise; }
  catch (e) { throw new Error(/password/i.test(e && e.name || '') ? 'PDF com senha' : 'PDF danificado'); }
  var pags = [], imgs = [], semLer = 0, np = Math.min(doc.numPages, 500);
  for (var n = 1; n <= np; n++) {
    var pg = await doc.getPage(n), tc = await pg.getTextContent(), t = '', y = null, x = 0;
    tc.items.forEach(function (it) {
      if (!it.str) { if (it.hasEOL) t += '\n'; return; }
      var ix = it.transform[4], iy = it.transform[5];
      if (y !== null && Math.abs(iy - y) > 3) t += '\n'; else if (y !== null && ix - x > 9) t += ' | '; else if (y !== null && ix - x > 1 && !/\s$/.test(t)) t += ' ';
      t += it.str; y = iy; x = ix + it.width;
    });
    t = t.replace(/[ \t]+/g, ' ').replace(/ *\n[\s]*/g, '\n').trim();
    if (t.replace(/\s/g, '').length < 40) {
      var ops = await pg.getOperatorList(), F = lib.OPS;
      var temImg = ops.fnArray.some(function (f) { return f === F.paintImageXObject || f === F.paintJpegXObject || f === F.paintInlineImageXObject || f === F.paintImageMaskXObject; });
      if (temImg && lim.img > 0) {
        var v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: Math.min(2.5, 1400 / Math.max(v0.width, v0.height)) }), cv = document.createElement('canvas');
        cv.width = v.width; cv.height = v.height;
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: v, background: '#fff' }).promise;
        imgs.push({ pag: n, dado: cv.toDataURL('image/jpeg', 0.62).split(',')[1] }); lim.img--; cv.width = cv.height = 0;
      } else if (temImg) semLer++;
    }
    pags.push(t); pg.cleanup();
    if (prog && n % 20 === 0) prog(n, np);
  }
  var cortou = doc.numPages > np;
  try { doc.destroy(); } catch (_e) { /* já fechado */ }
  return { pags: _anSemRepeticao(pags), imgs: imgs, semLer: semLer + (cortou ? doc.numPages - np : 0) };
}
/* Cabeçalho e rodapé repetidos em toda página: paga-se uma vez só. */
function _anSemRepeticao(pags) {
  if (pags.length < 6) return pags;
  var c = {}, k = function (l) { return l.trim().replace(/\d+/g, '#'); };
  pags.forEach(function (p) { var v = {}; p.split('\n').forEach(function (l) { var q = k(l); if (q.length > 3 && q.length < 160 && !v[q]) { v[q] = 1; c[q] = (c[q] || 0) + 1; } }); });
  var min = pags.length * 0.6;
  return pags.map(function (p, i) { return i === 0 ? p : p.split('\n').filter(function (l) { return !(c[k(l)] > min) || /\d,\d{2}/.test(l); }).join('\n'); });
}
function _anXml(x) {
  return x.replace(/<w:tab\/>/g, ' ').replace(/<\/w:tc>/g, ' | ').replace(/<\/w:p>|<w:br[^>]*>|<\/w:tr>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
/* A biblioteca do Excel escreve número à americana (4.14); aqui vira 4,14. */
function _anNumeroBr(ws) {
  Object.keys(ws || {}).forEach(function (c) {
    var x = ws[c]; if (c[0] === '!' || !x || x.t !== 'n' || !x.w || !/^[\sR$%()\-]*\d{1,3}(,?\d{3})*(\.\d+)?[\s%()]*$/.test(x.w)) return;
    x.w = x.w.trim().replace(/[.,]/g, function (s) { return s === '.' ? ',' : '.'; });
  });
}
async function _anLerUm(nome, buf, lim, prog, nivel, saida) {
  var ext = (String(nome).match(/\.([a-z0-9]{2,5})$/i) || [])[1] || '', u = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  ext = ext.toLowerCase();
  if (u[0] === 0x25 && u[1] === 0x50) ext = 'pdf';              /* vale o conteúdo, não o nome */
  else if (u[0] === 0x50 && u[1] === 0x4b && !/^(docx|xlsx)$/.test(ext)) ext = 'zip';
  if (ext === 'zip') {
    if (nivel > 3) { saida.fora.push(nome + ' (zip dentro de zip)'); return; }
    var l = (await _anZip(buf)).map(function (e) { var c = _anClasse(e.nome.split('/').pop()); e.ordem = c.ordem; return e; }).sort(function (a, b) { return a.ordem - b.ordem; }).slice(0, 40);
    for (var i = 0; i < l.length; i++) try { await _anLerUm(l[i].nome.split('/').pop(), await l[i].ler(), lim, prog, nivel + 1, saida); } catch (e) { saida.fora.push(l[i].nome.split('/').pop() + ' (' + e.message + ')'); }
    return;
  }
  /* Com o TR na mão e muito texto lido, o preparatório só encarece e confunde. */
  if (AN_MAX_TEXTO - lim.txt > 200000 && _anClasse(nome).ordem === 5 && saida.lidos.some(function (x) { return /termo de ref|\btr\b|projeto b[aá]sico/i.test(String(x.nome).replace(/[_\-.]+/g, ' ')); })) { saida.dispensados.push(nome); return; }
  var r = { nome: nome, pags: null, texto: '', imgs: [] };
  if (ext === 'pdf') {
    var p = await _anPdf(buf, lim, prog ? function (a, b) { prog(nome + ' — página ' + a + ' de ' + b); } : null);
    r.imgs = p.imgs; r.texto = p.pags.map(function (t, i) { return t ? '[pág. ' + (i + 1) + ']\n' + t : ''; }).filter(Boolean).join('\n');
    if (p.semLer) saida.fora.push(nome + ' (' + p.semLer + ' página' + (p.semLer > 1 ? 's' : '') + ' além do limite)');
  } else if (ext === 'docx') {
    var d = (await _anZip(buf)).filter(function (e) { return e.nome === 'word/document.xml'; })[0];
    if (!d) throw new Error('não é um Word válido');
    r.texto = _anXml(new TextDecoder().decode(await d.ler()));
  } else if (/^xlsx?$/.test(ext)) {
    var w = XLSX.read(new Uint8Array(buf), { type: 'array' });
    w.SheetNames.slice(0, 12).forEach(function (n) { _anNumeroBr(w.Sheets[n]); });
    r.texto = w.SheetNames.slice(0, 12).map(function (n) { return '[planilha ' + n + ']\n' + XLSX.utils.sheet_to_csv(w.Sheets[n], { FS: ' | ', blankrows: false }).replace(/( \| ){2,}/g, ' | ').replace(/(^| \| )"([^"\n]*)"(?= \| |$)/gm, '$1$2').slice(0, 80000); }).join('\n');
  } else if (/^(txt|csv)$/.test(ext)) r.texto = new TextDecoder().decode(buf);
  else if (/^(png|jpe?g|webp)$/.test(ext) && buf.byteLength < 4.5e6 && lim.img > 0) {
    lim.img--; var b = ''; u = new Uint8Array(buf); for (var j = 0; j < u.length; j += 32768) b += String.fromCharCode.apply(null, u.subarray(j, j + 32768));
    r.imgs.push({ pag: 1, dado: btoa(b), mime: u[0] === 0x89 ? 'image/png' : u[0] === 0x52 ? 'image/webp' : 'image/jpeg' });
  } else { saida.fora.push(nome + (ext === 'doc' || ext === 'rar' || ext === '7z' ? ' (formato .' + ext + ': salve em PDF)' : ' (formato não lido)')); return; }
  if (!r.texto && !r.imgs.length) { saida.fora.push(nome + ' (vazio)'); return; }
  /* O mesmo documento publicado duas vezes: paga-se uma. */
  var as = r.texto.length + '|' + r.texto.slice(0, 1500);
  if (r.texto.length > 300 && saida.lidos.some(function (x) { return x.as === as; })) return;
  r.as = as;
  if (lim.txt - r.texto.length < 0) { saida.fora.push(nome + (lim.txt > 20000 ? ' (só o começo: passou do limite)' : ' (passou do limite)')); if (lim.txt <= 20000) return; r.texto = r.texto.slice(0, lim.txt); }
  lim.txt -= r.texto.length; saida.lidos.push(r);
}
/* ── Repetição entre arquivos — 18/12/2026 ───────────────────────────
   O TR sai sozinho e de novo dentro do edital, a minuta copia as cláusulas:
   21% do texto, em média, é cópia exata, e a IA cobrava para ler de novo.
   Só sai bloco longo IDÊNTICO (número por número) ao de OUTRO arquivo já
   mandado; no lugar fica um aviso dizendo onde ele está. Dentro do mesmo
   arquivo nada sai: dois lotes podem ter as mesmas linhas. A conferência
   (frases, itens, soma) continua usando o texto inteiro. */
function _anEnxugar(lidos) {
  var K = 6, visto = {}, antes = 0, depois = 0;
  lidos.forEach(function (r, q) {
    var L = String(r.texto || '').split('\n'), N = L.map(function (s) { return s.replace(/\s+/g, ' ').trim(); }), out = [], i = 0, pag = '';
    var pags = N.map(function (s) { var m = s.match(/^\[(pág\. \d+|planilha .+)\]$/); if (m) pag = m[1]; return pag; });
    while (i < L.length) {
      var k = N.slice(i, i + K).join('\u0001'), v = k.length > 240 && !/\[pág\. \d/.test(k) ? visto[k] : null, n = 0;
      if (v) while (i + n < N.length && v.N[v.i + n] === N[i + n]) n++;
      if (n >= K) { out.push('[trecho idêntico ao do arquivo ' + lidos[v.q].nome + (v.pag ? ', ' + v.pag : '') + ': já lido acima]'); i += n; }
      else { out.push(L[i]); i++; }
    }
    for (var j = 0; j + K <= N.length; j++) { var c = N.slice(j, j + K).join('\u0001'); if (c.length > 240 && !visto[c]) visto[c] = { q: q, i: j, N: N, pag: pags[j] }; }
    r.enxuto = out.join('\n'); antes += L.join('\n').length; depois += r.enxuto.length;
  });
  return antes ? 1 - depois / antes : 0;
}
async function _anLer(arqs, prog) {
  var saida = { lidos: [], fora: [], dispensados: [] }, lim = { txt: AN_MAX_TEXTO, img: AN_MAX_IMG };
  for (var i = 0; i < arqs.length; i++) {
    if (prog) prog('Lendo ' + arqs[i].nome.split(' / ').pop());
    try { await _anLerUm(arqs[i].nome + (arqs[i].gdoc && !AN_LEGIVEL.test(arqs[i].nome) ? '.txt' : ''), await _anBaixar(arqs[i]), lim, prog, 0, saida); }
    catch (e) { saida.fora.push(arqs[i].nome + ' (' + (e.message || 'erro') + ')'); }
  }
  if (!saida.lidos.length) throw new Error('não consegui ler nenhum arquivo' + (saida.fora.length ? ': ' + saida.fora.slice(0, 4).join('; ') : ''));
  saida.texto = saida.lidos.map(function (r) { return r.texto; }).join('\n');
  saida.imagens = saida.lidos.reduce(function (n, r) { return n + r.imgs.length; }, 0);
  saida.completo = !saida.fora.length && !saida.imagens;
  var h = 5381; for (var c = 0; c < saida.texto.length; c += 7) h = ((h << 5) + h + saida.texto.charCodeAt(c)) | 0;
  saida.impressao = saida.texto.length + '/' + saida.imagens + '/' + h;
  saida.economia = _anEnxugar(saida.lidos); saida.enxuto = saida.lidos.map(function (r) { return r.enxuto; }).join('\n');
  saida.partes = [];
  saida.lidos.forEach(function (r) {
    saida.partes.push({ text: '===== ARQUIVO: ' + r.nome + ' =====\n' + (r.enxuto || '(páginas escaneadas abaixo)') });
    r.imgs.forEach(function (g) { saida.partes.push({ text: '[' + r.nome + ', pág. ' + g.pag + ', escaneada]' }); saida.partes.push({ inline_data: { mime_type: g.mime || 'image/jpeg', data: g.dado } }); });
  });
  return saida;
}

/* ── 3. O pedido à IA ──────────────────────────────────────────────── */
var AN_TIPOS = ['contrato_social', 'cnpj', 'socios', 'inscricao', 'federal', 'fgts', 'cndt', 'estadual', 'municipal', 'falencia', 'balanco', 'indices', 'atestado', 'conselho', 'alvara', 'declaracao', 'outro'];
var AN_COLUNAS = { marca: 'Marca / Modelo', fabricante: 'Fabricante', prazo: 'Prazo de entrega', garantia: 'Garantia', registro: 'Registro / ANVISA', posto: 'Posto / Carga horária', certificacao: 'Certificação' };
var NH_ESQUEMA_ANALISE = (function () {
  var S = { type: 'string' }, B = { type: 'boolean' }, E = function () { return { type: 'string', enum: [].slice.call(arguments) }; };
  var obj = function (campos, extra) { var p = {}; campos.forEach(function (c) { p[c] = S; }); Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; }); return { type: 'object', additionalProperties: false, required: Object.keys(p), properties: p }; };
  var lista = function (it) { return { type: 'array', items: it }; }, linha = { $ref: '#/$defs/linha' };
  var o = obj(['resumo', 'orgao', 'objeto', 'modalidade', 'sessao', 'valor_estimado'], {
    precificacao: obj(['titulo', 'explicacao', 'trecho', 'pag'], {
      criterio: E('menor_preco', 'maior_desconto', 'menor_taxa', 'maior_oferta', 'tecnica_preco', 'outro'), por: E('item', 'lote', 'global'), certeza: E('alta', 'media', 'baixa'),
      campos: lista(obj(['rotulo', 'base', 'ajuda'], { un: E('R$', '%', 'num', 'texto'), papel: E('lance', 'info'), melhor: E('menor', 'maior', 'nenhum'), negativo: B, sobre_estimado: B, itens: lista(S) })), itens_fixos: lista(S) }),
    viabilidade: obj(['motivo', 'justificativa'], { nota: { type: 'number' }, risco: E('baixo', 'medio', 'alto'),
      contrato: obj(['tipo', 'reajuste', 'recomposicao', 'garantia', 'pagamento'], { srp: E('sim', 'nao', 'indefinido'), risco: E('baixo', 'medio', 'alto'), riscos: lista(S) }) }),
    decisao: obj(['resumo', 'exequibilidade'], { custos: lista(linha), operacao: lista(linha), perguntas: lista(S) }),
    habilitacao: lista(obj(['doc', 'exigencia', 'acao', 'pag', 'trecho'], { tipo: { type: 'string', enum: AN_TIPOS }, categoria: E('Jurídica', 'Fiscal e trabalhista', 'Econômico-financeira', 'Técnica', 'Declarações', 'Outros'), obrigatorio: B, atestado_atende: E('sim', 'conferir', 'nao', 'nao_se_aplica'), momento: E('proposta', 'habilitacao', 'contratacao') })),
    riscos: lista(obj(['titulo', 'explicacao', 'pag', 'trecho'], { gravidade: E('alta', 'media', 'baixa') })),
    prazos: lista(obj(['nome', 'quando', 'descricao', 'pag', 'trecho'])),
    disputa: lista(linha), participacao: lista(linha), garantias: lista(linha), execucao: lista(linha),
    natureza: E('locacao', 'aquisicao', 'servico', 'obra', 'servico_continuado', 'software'), colunas: lista({ type: 'string', enum: Object.keys(AN_COLUNAS) }),
    itens_total: { type: 'integer' }, itens: lista(obj(['n', 'descricao', 'qtd', 'un', 'valor_unit', 'pag']))
  });
  o.$defs = { linha: obj(['nome', 'detalhe', 'pag', 'trecho']) };
  return o;
})();

function _nhPromptAnaliseEdital(hoje, at, ctx, temImagem, ramos) {
  return 'HOJE É ' + hoje + '. Você é o analista-chefe de uma assessoria de licitações (Lei 14.133/2021) e a sua leitura decide se a empresa entra na disputa, com quais documentos e com que preço. Acima estão os documentos de UMA licitação, em texto; "[pág. N]" marca a página' + (temImagem ? ', e as páginas escaneadas vão como imagem' : '') + '. ' +
    'Uma exigência esquecida inabilita a empresa; um item ou preço errado dá prejuízo. Faça, numa leitura só, a análise que a equipe usa para habilitar, o sócio para decidir e o cliente para precificar.\n\n' +
    'COMO LER\n' +
    '1. Leia todos os arquivos até o fim, inclusive anexos: exigência de habilitação aparece também no TR, no anexo de habilitação, na minuta do contrato e no meio das obrigações.\n' +
    '2. Se dois documentos se contradizem, vale nesta ordem: errata, adendo ou edital retificado mais novo; edital; TR ou projeto básico; minuta do contrato. O estudo técnico preliminar (ETP), a pesquisa de preços e mapas de cotação são preparatórios: nunca tire deles item, quantidade, preço ou exigência se o TR ou o edital trouxer. Registre a contradição em "riscos".\n' +
    '3. "pag" é a página em que a frase está ("" se não souber). "trecho" é a frase do documento copiada LITERALMENTE, até 200 caracteres: o sistema procura essa frase no edital e marca como suspeito o que não achar. É obrigatório em precificacao, habilitacao e riscos, e "" nos demais.\n' +
    '4. Não invente nem complete com o que é comum em outros editais: o que o documento não diz fica fora ou "não informado". Datas em dd/mm/aaaa hh:mm. Textos curtos, em português simples.\n' +
    '5. Não cite o nome da empresa cliente nem o conteúdo dos atestados dela fora de "habilitacao".\n\n' +
    (ramos && ramos.length ? 'RAMO DESTE EDITAL\n' + ramos.map(function (r) {
      return r.nome + '.\n- Documentos que costumam aparecer neste ramo (PROCURE cada um no texto; só inclua o que este edital exige de fato): ' + r.doc + '.\n- O que muda o preço neste ramo (responda em "decisao.custos" com o que o edital diz; se ele for omisso, vire pergunta ou risco): ' + r.preco + '.';
    }).join('\n') + '\n\n' : '') +
    'PRECIFICACAO — preço no formato errado desclassifica a empresa\n' +
    'Descubra como o lance é dado, lendo o critério de julgamento, o modo de disputa, o modelo de proposta e a planilha. NÃO presuma menor preço. Passagens aéreas, vale-alimentação, combustível, gestão de frota, peças e obras por tabela, medicamentos por CMED/ABCFARMA, estágio e publicidade costumam ser disputados por PERCENTUAL (maior desconto ou menor taxa de administração/agenciamento) ou por valor da taxa, com o gasto em si apenas repassado; folha de pagamento, concessão e leilão, por maior oferta.\n' +
    '- "criterio", "titulo" (ex.: "Maior desconto sobre a tabela SINAPI"), "explicacao": 1 ou 2 frases simples para o cliente leigo saber o que o número dele significa, dizendo se o valor é por unidade, por mês, por ano ou pelo contrato todo.\n' +
    '- "campos": crie exatamente os campos que a empresa precisa decidir para dar o lance neste edital. "un": R$, %, num ou texto. "papel": lance (é disputado) ou info (só vai na proposta). "melhor": quem ganha, menor ou maior ("nenhum" em info). "negativo": true só se o edital aceita taxa negativa. "base": sobre o que o percentual incide. "sobre_estimado": true só se incide sobre o valor estimado do próprio item. "ajuda": o que digitar, com exemplo. "itens": números dos itens em que o campo vale, [] = todos.\n' +
    '- No caso comum (menor preço por item ou lote) use UM campo: rotulo "Meu valor mínimo", un R$, lance, menor, sobre_estimado true.\n' +
    '- "itens_fixos": números dos itens que não entram na disputa (repasse, verba de peças, valor fixo). "trecho": a frase que define o critério. "certeza": alta só quando essa frase é clara; se há contradição entre edital, TR e planilha, use baixa e explique em "explicacao".\n\n' +
    'VIABILIDADE\n' +
    '- "nota" de 0 a 10: vale a pena disputar? Pese porte e valor, se o estimado cobre os custos que o TR impõe, dificuldade da operação e da habilitação, concorrência prevista, preços já praticados, CAPAG (A/B bom pagador; C/D atraso provável) e o contrato (registro de preços não obriga a comprar; mão de obra depende de repactuação). "motivo": uma frase. "justificativa": 3 a 5 frases para o sócio da empresa, que não leu o edital.\n' +
    '- "contrato": use o edital e o histórico abaixo; até 6 riscos curtos.\n\n' +
    'DECISAO — para quem não vai ler o TR\n' +
    '- "custos": tudo o que entra no preço, com os números do TR (postos e jornada, piso/convenção, adicionais, uniforme/EPI, materiais, equipamentos, veículos, deslocamento, seguros, BDI/encargos, quantidades e frequências). "operacao": o que a empresa precisa ter ou fazer (equipe, responsável técnico, estrutura local, prazo de mobilização, licenças, visita, amostra). "exequibilidade": como o órgão julga se o preço é exequível e a validade da proposta. "perguntas": 3 a 6 perguntas diretas.\n\n' +
    'HABILITACAO — a lista completa e fiel do que esta empresa tem de apresentar\n' +
    '- Percorra uma por uma: jurídica; fiscal, social e trabalhista; econômico-financeira; técnica (da empresa E do profissional); declarações; e documentos pedidos junto da proposta (catálogo, ficha, registro do produto, amostra, planilha). Uma linha por DOCUMENTO: se uma cláusula pede três documentos, são três linhas. Não junte CREA com atestado, nem FGTS com certidão federal. O mesmo documento citado em vários lugares entra uma vez.\n' +
    '- "doc": o nome curto e reconhecível (ex.: "Registro da empresa no CREA", "AFE da ANVISA", "Balanço dos 2 últimos exercícios").\n' +
    '- "exigencia": o que exatamente é pedido, com TODO número e condição: quantidade ou percentual mínimo do atestado, se aceita soma de atestados, tempo de experiência, exercícios do balanço, índice e valor mínimo, percentual de capital ou patrimônio, validade ou prazo máximo desde a emissão, reconhecimento de firma, alternativa aceita ("ou").\n' +
    '- "tipo" identifica o documento: federal (Receita/PGFN/INSS), fgts, cndt, estadual, municipal, falencia, balanco, indices (índices, capital ou patrimônio mínimo), atestado, conselho (CREA, CRA...), contrato_social, cnpj, socios, inscricao (estadual/municipal), alvara, declaracao, outro. O sistema confere a validade sozinho: não opine sobre a situação.\n' +
    '- "momento": proposta (vai com a proposta ou antes), habilitacao, ou contratacao (só o vencedor apresenta, para assinar o contrato ou começar). Documento do contrato marcado como habilitação faz a empresa desistir à toa; o contrário a inabilita.\n' +
    '- "obrigatorio": false só quando o edital diz que é facultativo, alternativo ou só para um caso (consórcio, cooperativa, ME/EPP, recuperação judicial, filial); diga o caso em "exigencia".\n' +
    '- "acao": como providenciar, se faltar. Para tipo atestado, compare com os atestados da empresa abaixo em três pontos: mesmo serviço, quantidade mínima e prazo mínimo. "atestado_atende": sim só se os três estiverem escritos no atestado e cobrirem o que o edital pede; conferir se o serviço é o mesmo mas a quantidade ou o prazo não aparece; nao se nenhum é do mesmo serviço (nos demais tipos, nao_se_aplica). Em "acao", diga qual atestado serve e o que falta nele.\n' +
    '- Declarações: tipo declaracao, e em "acao" o que precisam afirmar e se há modelo em anexo. Declarações marcadas no próprio sistema da disputa vão numa linha só.\n\n' +
    'ITENS — a planilha em que o cliente vai pôr preço\n' +
    '- Fonte: a tabela do TR (ou da planilha ou do modelo de proposta) na versão mais nova. Nunca a do ETP nem a da pesquisa de preços. Se a mesma tabela se repete, use uma só vez.\n' +
    '- "itens_total": conte as LINHAS da tabela antes de escrever. Se a disputa é por lote ou global, conte as linhas de dentro do lote, não o lote. "itens": uma entrada para CADA linha, na ordem, até ' + AN_MAX_ITENS + ', sem resumir. O objeto ou o lote nunca é um item, salvo se a tabela tem mesmo uma linha só. Cota reservada para ME/EPP é outro item.\n' +
    '- A descrição pode estar quebrada em várias linhas e os números virem só na última: junte pela numeração, sem passar número de um item para outro.\n' +
    '- "n": número do item no edital (com o lote, se a numeração recomeça: "2.1"). "descricao": até 160 caracteres, mantendo o que muda o preço (medida, potência, capacidade, concentração, marca de referência). "qtd": a quantidade que multiplica o preço unitário, sem trocar com o número de meses, o código do produto ou a quantidade por pacote. "un": a unidade da tabela; se o preço é mensal, escreva "mês" ou "posto/mês". "valor_unit": o preço de UMA unidade, nunca o total da linha; só números no formato brasileiro, com todas as casas decimais ("" se sigiloso). Confira: qtd × valor_unit tem de dar o total da linha.\n' +
    '- "colunas": só o que a proposta exige por item além do preço.\n\n' +
    'DEMAIS\n' +
    '- "resumo": 4 a 6 frases. "valor_estimado": o total da contratação como está no edital. "riscos": cláusulas restritivas ou fora da lei, multas, prazos apertados, pagamento demorado, amostra/visita obrigatória, contradições. "prazos": impugnação, esclarecimento, sessão, documentos, assinatura, início. "disputa": modo, intervalo de lances, desempate, amostra. "participacao": ME/EPP, cotas, consórcio, subcontratação. "execucao": local, vigência, medição, pagamento, reajuste, penalidades.\n\n' +
    'ANTES DE RESPONDER, confira em silêncio: toda cláusula de habilitação virou linha; cada "trecho" está igual ao texto; "itens" tem a mesma quantidade de "itens_total" e a conta de cada linha fecha.\n\n' +
    'ATESTADOS DA EMPRESA (objeto — contratante — quantidades):\n' + (at && at.length ? at.join('\n') : '(nenhum informado: use "conferir")') + '\n\n' +
    'O QUE O SISTEMA JÁ SABE SOBRE ESTE PROCESSO (para a viabilidade):\n' + (ctx ? JSON.stringify(ctx) : '(edital avulso)');
}

/* JSON cortado no meio: fecha o que ficou aberto e aproveita o resto. */
function _nhLerAnaliseEdital(resp) {
  var t = String(resp || '').replace(/```json/gi, '').replace(/```/g, ''), i = t.indexOf('{'); if (i < 0) return null;
  t = t.slice(i); var f = t.lastIndexOf('}');
  try { return JSON.parse(t.slice(0, f + 1)); } catch (_e) { /* tenta reparar */ }
  var pilha = [], asp = false, bons = [];
  for (var k = 0; k < t.length; k++) {
    var c = t[k];
    if (asp) { if (c === '\\') k++; else if (c === '"') asp = false; continue; }
    if (c === '"') asp = true;
    else if (c === '{' || c === '[') pilha.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { pilha.pop(); bons.push([k + 1, pilha.slice()]); }
    else if (c === ',') bons.push([k, pilha.slice()]);
  }
  for (var b = bons.length - 1, n = 0; b >= 0 && n < 40; b--, n++) {
    try { var o = JSON.parse(t.slice(0, bons[b][0]) + bons[b][1].reverse().join('')); o._cortada = true; return o; } catch (_e2) { bons[b][1].reverse(); }
  }
  return null;
}
/* ── Fila econômica — 18/12/2026 ─────────────────────────────────────
   Pedido do dono: baixar o custo sem trocar a IA. A mesma IA, com a mesma
   leitura, cobra metade quando a resposta pode esperar (em geral menos de
   1 hora). O número do lote fica guardado neste navegador: se a página
   fechar, a resposta já paga é buscada na volta. Sessão hoje ou amanhã, ou
   o botão "Preciso agora", vão pelo caminho imediato, a preço cheio. */
var AN_LOTES = 'nh_lotes_ia', _anPressa = {};
function _anLotes() { try { return JSON.parse(localStorage.getItem(AN_LOTES) || '{}') || {}; } catch (_e) { return {}; } }
function _anLoteGrava(k, v) { var l = _anLotes(); Object.keys(l).forEach(function (x) { if (Date.now() - l[x].em > 26 * 3600e3) delete l[x]; }); if (v) l[k] = v; else delete l[k]; try { localStorage.setItem(AN_LOTES, JSON.stringify(l)); } catch (_e) { /* sem espaço: só não retoma */ } }
async function _anPost(rota, corpo) {
  corpo.idToken = await auth.currentUser.getIdToken();
  var r = await fetch(NH_API + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }), j = await r.json().catch(function () { return {}; });
  if (!r.ok) { var e = new Error((j.error && j.error.message) || j.erro || ('Erro ' + r.status)); e.st = r.status; throw e; }
  return j;
}
function _anLoteFim(guarda) { Object.keys(_anLotes()).forEach(function (k) { if (k.indexOf(guarda + '|') === 0) _anLoteGrava(k); }); }
/* A página fechou com leitura na fila: busca a resposta, que já foi paga. */
async function _anRetomar() {
  var l = _anLotes(), ks = Object.keys(l).filter(function (k) { return /^[ae]-.+\|ed$/.test(k); });
  for (var i = 0; i < ks.length; i++) {
    var k = ks[i].slice(0, -3), g = l[ks[i]], lin = (_anLinhas(k)[0] || { r: [] }).r;
    if (_anRodando[k] || !lin.length) continue;
    try {
      var ja = await _anGuardada(k); if (ja && ja.criadoEm > g.em) { _anLoteFim(k); continue; }
      var a = (await _anFontes(k)).arqs.filter(function (x) { return (g.nomes || []).indexOf(x.nome) >= 0; });
      if (a.length !== (g.nomes || []).length) continue;
      (function (k2, lin2, a2) { _anExecutar(k2, String(lin2[2] || '').trim(), a2, false, '', true).then(function () { toast('✓ Análise pronta: ' + String(lin2[3] || k2).slice(0, 60), 'ok'); try { renderTbl(CUR); } catch (_e) { /* sem tabela */ } }).catch(function (e) { if (e.message !== 'RETOMADA') console.warn('[análise] retomada', e); }); })(k, lin, a);
    } catch (e) { console.warn('[análise] retomada', e); }
  }
}
var _anAcorda = {};
function nhAnaAgora(chave) { _anPressa[chave] = 1; _anEstado(chave, 'Certo, fazendo agora…'); if (_anAcorda[chave]) _anAcorda[chave](); }
/* eco = {chave, fase, marca}: marca muda se os arquivos mudarem. */
async function _anIA(partes, maxTok, op, eco) {
  if (!eco || _anPressa[eco.chave]) return chamarClaude(_nhClaudeKey(), partes, maxTok, op);
  var k = eco.guarda + '|' + eco.fase, g = _anLotes()[k], id = g && g.marca === eco.marca ? g.id : '', ini = g && id ? g.em : Date.now(), seguidas = 0;
  if (!id && eco.soRetomar && eco.fase === 'ed') throw new Error('RETOMADA');
  if (!id) {
    try { id = (await _anPost('/api/ia/claude', { model: CLAUDE_MODEL, max_tokens: maxTok, content: _nhClaudePartsToBlocks(partes), longo: true, lote: true, formato: op.formato, esforco: op.esforco })).lote; }
    catch (e) { console.warn('[análise] fila econômica', e); if (e.st === 401 || e.st === 403 || e.st === 400) throw e; }
    if (!id) return chamarClaude(_nhClaudeKey(), partes, maxTok, op);
    _anLoteGrava(k, { id: id, marca: eco.marca, nomes: eco.nomes, em: Date.now() });
  }
  for (;;) {
    var min = Math.round((Date.now() - ini) / 60000);
    if (!_anPressa[eco.chave]) _anEstado(eco.chave, (eco.fase === 'hab' ? 'Segunda leitura' : 'Leitura') + ' na fila econômica, pela metade do preço' + (min > 0 ? ' · há ' + min + ' min' : '') + '. Costuma sair em menos de 1 hora; pode continuar trabalhando.', true);
    /* Um relógio só: aba escondida atrasa quem conta de segundo em segundo. */
    if (!_anPressa[eco.chave]) await new Promise(function (r) { _anAcorda[eco.chave] = r; setTimeout(r, min < 10 ? 15000 : 40000); });
    var j = null; try { j = await _anPost('/api/ia/lote', { id: id, cancelar: !!_anPressa[eco.chave] }); seguidas = 0; } catch (e2) { if (++seguidas > 20) throw e2; if (e2.st === 404) j = { falhou: 'sumiu' }; }
    if (j && j.content) { var h = _anLotes()[k]; if (h && h.pago) j._ja = true; else if (h) { h.pago = 1; _anLoteGrava(k, h); } return j; }
    if (j && (j.falhou || j.cancelado)) {
      _anLoteGrava(k); console.warn('[análise] lote', j);
      if (j.falhou === 'errored' && /schema|output_config|grammar|format/i.test(j.erro || '')) throw new Error(j.erro);
      return chamarClaude(_nhClaudeKey(), partes, maxTok, op);
    }
  }
}
/* Sonnet 5: US$ 2 / US$ 10 por milhão; na fila econômica, metade. */
function _anPreco(j) {
  var u = j.usage || {}, o = { in: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), out: u.output_tokens || 0 };
  o.usd = Math.round((o.in * 2 + o.out * 10) * (j._lote ? 0.5 : 1) / 1e4) / 100; if (j._lote) o.eco = true; if (j._ja) o.ja = true;
  return o;
}
/* O esquema é grande demais para a saída rígida da Anthropic ("compiled
   grammar is too large", medido em 18/12/2026: recusava sempre, em silêncio,
   e a análise saía na segunda tentativa). Então ele vai escrito no pedido e a
   resposta é acertada aqui: lista que faltou vira [], opção escrita de outro
   jeito ("Contratação") vira a da lista. */
function _anAjustar(v, e, raiz) {
  if (e.$ref) e = raiz.$defs[e.$ref.split('/').pop()];
  if (e.type === 'object') { if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined; Object.keys(e.properties).forEach(function (k) { var x = _anAjustar(v[k], e.properties[k], raiz); if (x === undefined) delete v[k]; else v[k] = x; }); return v; }
  if (e.type === 'array') return (Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : []).filter(function (x) { return x != null; }).map(function (x) { return _anAjustar(x, e.items, raiz); }).filter(function (x) { return x !== undefined; });
  if (e.type === 'boolean') return typeof v === 'boolean' ? v : /^(true|sim|1)$/i.test(String(v));
  if (e.type === 'integer' || e.type === 'number') { var n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : undefined; }
  v = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (!e.enum || e.enum.indexOf(v) >= 0) return v;
  var lim = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%$]+/g, '_'); }, a = lim(v);
  return e.enum.filter(function (x) { return lim(x) === a; })[0] || ['habilitacao', 'conferir', 'Outros', 'outro', 'media', 'medio', 'indefinido', 'nenhum'].filter(function (x) { return e.enum.indexOf(x) >= 0; })[0] || e.enum[0];
}
async function _anChamar(partes, eco) {
  var j = await _anIA(partes.concat([{ text: 'Responda SÓ com um JSON (sem texto antes ou depois) que obedeça a este esquema, com todos os campos:\n' + JSON.stringify(NH_ESQUEMA_ANALISE) }]), 64000, { longo: true, esforco: 'medium' }, eco);
  if (j.stop_reason === 'refusal') throw new Error('a IA se recusou a analisar este documento');
  var an = _nhLerAnaliseEdital(_nhClaudeTexto(j)), uso = _anPreco(j);
  _anContar(uso, false);
  if (eco && (!an || !an.resumo)) _anLoteFim(eco.guarda);      /* resposta ruim não é reaproveitada */
  if (!an || !an.resumo) throw new Error('a IA não devolveu a análise' + (j.stop_reason === 'max_tokens' ? ' (documento grande demais: tire arquivos da lista)' : ''));
  var cort = an._cortada; an = _anAjustar(an, NH_ESQUEMA_ANALISE, NH_ESQUEMA_ANALISE); if (cort) an._cortada = cort;
  return { an: an, uso: uso };
}

/* ── 3b. Segunda leitura, só da documentação (18/12/2026) ────────────
   A leitura grande vê tudo de uma vez e pode pular uma cláusula. Esta lê só
   as páginas que falam de documento, com a lista já pronta na mão e as
   palavras que o sistema achou no texto e ninguém explicou. Nada entra sem a
   frase do edital: o que a IA disser e não estiver escrito é descartado. */
var AN_ESQ_HAB = (function () {
  var S = { type: 'string' }, B = { type: 'boolean' }, M = { type: 'string', enum: ['proposta', 'habilitacao', 'contratacao'] }, ob = function (p) { return { type: 'object', additionalProperties: false, required: Object.keys(p), properties: p }; };
  return ob({
    faltou: { type: 'array', items: ob({ doc: S, exigencia: S, tipo: { type: 'string', enum: AN_TIPOS }, categoria: { type: 'string', enum: ['Jurídica', 'Fiscal e trabalhista', 'Econômico-financeira', 'Técnica', 'Declarações', 'Outros'] }, obrigatorio: B, momento: M, acao: S, pag: S, trecho: S }) },
    corrigir: { type: 'array', items: ob({ linha: { type: 'integer' }, erro: { type: 'string', enum: ['exigencia_errada', 'momento_errado', 'nao_e_exigido'] }, exigencia: S, momento: M, pag: S, trecho: S }) }
  });
})();
function _anPagsHab(texto) {
  var re = /habilita[cç]|atestad|certid|balan[cç]o|registro (n[oa]|junto)|\bcrea\b|\bcau\b|\bcr[amqf]\b|qualifica[cç][aã]o (t[eé]c|econ)|declara[cç][aã]o|vistoria|visita t[eé]c|alvar[aá]|licen[cç]a|respons[aá]vel t[eé]c|patrim[oô]nio l|capital social|[ií]ndice|amostra|cat[aá]logo|garantia (de|da) proposta|anvisa|autoriza[cç][aã]o de func|acervo|\bart\b/gi;
  var cabe = 120000;
  return String(texto || '').split(/\n(?=\[(?:pág\. \d|planilha ))/).map(function (p, i) { return { i: i, t: p.slice(0, 30000), n: (p.match(re) || []).length }; }).filter(function (p) { return p.n > 1; })
    .sort(function (a, b) { return b.n - a.n; }).filter(function (p) { if (cabe < p.t.length) return false; cabe -= p.t.length; return true; }).sort(function (a, b) { return a.i - b.i; });
}
async function _anConferirHab(an, texto, ramos, enxuto, eco) {
  var T = NHConf.preparar(texto), r = { em: Date.now(), entrou: 0, mudou: 0, semFrase: 0, citados: [], erro: '' };
  var pags = T.vazio ? [] : _anPagsHab(enxuto || texto);
  if (pags.length) try {
    var pis = NHConf.pistas(T, an), j = await _anIA([{ text: pags.map(function (p) { return p.t; }).join('\n') }, { text:
      'Acima estão as páginas de um edital que falam de documentos. Você é o revisor que assina a lista de habilitação: o primeiro analista já fez a lista abaixo e o seu trabalho é achar o que ele ERROU ou ESQUECEU. Uma exigência esquecida inabilita a empresa.\n\n' +
      'LISTA DO PRIMEIRO ANALISTA\n' + (an.habilitacao || []).map(function (h, i) { return (i + 1) + '. ' + h.doc + ' [' + (h.momento || 'habilitacao') + (h.obrigatorio === false ? ', opcional' : '') + ']: ' + String(h.exigencia || '').slice(0, 260); }).join('\n') + '\n\n' +
      (pis.length ? 'PALAVRAS QUE O SISTEMA ACHOU NO TEXTO E QUE NÃO ESTÃO NA LISTA (verifique uma por uma; muitas são só menção, e aí não são exigência):\n' + pis.map(function (p) { return '- ' + p.nome + ' (pág. ' + p.pags.join(', ') + ')'; }).join('\n') + '\n\n' : '') +
      (ramos && ramos.length ? 'NESTE RAMO costumam pedir: ' + ramos.map(function (x) { return x.doc; }).join('; ') + '. Só vale o que está escrito aqui.\n\n' : '') +
      'RESPONDA\n- "faltou": cada documento que a EMPRESA LICITANTE tem de apresentar e que não está na lista. Um por linha. "exigencia" com todos os números e condições. "momento": proposta, habilitacao ou contratacao (só o vencedor). "acao": como providenciar. Não inclua: o que já está na lista com outro nome; obrigação de execução que não é documento; documento do órgão; regra geral da lei; penalidade ou perda de garantia que só cita o documento (é exigência apenas se a frase manda APRESENTAR, COMPROVAR ou DECLARAR); exigência do fiscal durante o contrato.\n' +
      '- "corrigir": só quando a linha está errada de verdade: exigencia_errada (número, percentual, prazo ou condição diferente do texto, ou faltando), momento_errado, nao_e_exigido. Em "exigencia", escreva o texto certo e completo; em "momento", o certo.\n' +
      '- "trecho": a frase do edital que prova, copiada LITERALMENTE, até 200 caracteres. Sem frase que prove, não responda a linha: o sistema descarta. "pag": a página.\n- Se a lista está completa e certa, devolva as duas listas vazias. Não invente para parecer útil.' }], 24000, { longo: true, formato: AN_ESQ_HAB, esforco: 'medium' }, eco);
    var uso = _anPreco(j); _anContar(uso, false, true); r.usd = uso.usd;
    var v = _nhLerAnaliseEdital(_nhClaudeTexto(j)); if (!v) throw new Error('resposta vazia');
    (v.corrigir || []).forEach(function (c) {
      var h = an.habilitacao[c.linha - 1], f = NHConf.frase(T, c.trecho); if (!h || !f.ok) return;
      if (c.erro === 'nao_e_exigido') { h.obrigatorio = false; h.revisao = 'A revisão entendeu que o edital não exige: confira.'; }
      else if (c.erro === 'momento_errado') h.momento = c.momento;
      else if (String(c.exigencia || '').length > 5) h.exigencia = c.exigencia;
      h.trecho = c.trecho; h.pag = f.pag || c.pag; r.mudou++;
    });
    (v.faltou || []).forEach(function (h) {
      var f = NHConf.frase(T, h.trecho); if (!f.ok || !h.doc) return;
      if (an.habilitacao.some(function (x) { return _dsNorm(x.doc) === _dsNorm(h.doc); })) return;
      h.atestado_atende = h.tipo === 'atestado' ? 'conferir' : 'nao_se_aplica'; h.pag = f.pag || h.pag; h.revisao = 'Achado na segunda leitura.';
      an.habilitacao.push(h); r.entrou++;
    });
  } catch (e) { console.warn('[análise] segunda leitura', e); r.erro = e.message || String(e); }
  else r.erro = 'o edital é escaneado, sem texto para conferir';
  /* A frase citada existe? A página está certa? Isto é conta, não é IA. */
  if (!T.vazio) {
    [].concat(an.habilitacao || [], an.riscos || []).forEach(function (h) { if (!h.trecho) return; var f = NHConf.frase(T, h.trecho); if (f.ok) { if (f.pag) h.pag = f.pag; } else h.sem_frase = true; });
    (an.habilitacao || []).forEach(function (h) { if (!h.trecho) h.sem_frase = true; if (h.sem_frase) r.semFrase++; });
    r.citados = NHConf.pistas(T, an).map(function (p) { return p.nome + ' (pág. ' + p.pags.slice(0, 3).join(', ') + ')'; }).slice(0, 14);
  }
  r.total = (an.habilitacao || []).length;
  an.revisao_hab = r;
  return r;
}

/* ── 4. Habilitação conferida pelo sistema, sem IA ─────────────────── */
var AN_HB = { contrato_social: 'Contrato social e alterações', cnpj: 'Cartão CNPJ', socios: 'Documentos dos sócios', inscricao: 'Inscrição estadual / municipal', federal: 'Certidão federal (Receita e PGFN)', fgts: 'FGTS (CRF)', cndt: 'Débitos trabalhistas (CNDT)', estadual: 'Certidão estadual', municipal: 'Certidão municipal', falencia: 'Falência e recuperação judicial', balanco: 'Balanço patrimonial e DRE', atestado: 'Atestados de capacidade técnica', conselho: 'Registro no conselho profissional', alvara: 'Alvará de funcionamento' };
/* Documentos fora da lista da habilitação, pelos nomes que cada um usa. */
var AN_GRUPOS = [
  { n: 'licença sanitária', re: /sanit[aá]ri|vigil[aâ]ncia|agevisa/i, lic: 1 }, { n: 'AFE da ANVISA', re: /anvisa|\bafe\b|autoriza[cç][aã]o de funcionamento/i, lic: 1 },
  { n: 'bombeiros', re: /bombeir|\bavcb\b|\bclcb\b/i, lic: 1 }, { n: 'licença ambiental', re: /ambienta|\bibama\b|licen[cç]a de opera/i, nao: /trabalho|sanit/i, lic: 1 },
  { n: 'CAT', re: /acervo|\bcat\b/i, pro: 1, sc: 1 }, { n: 'ART/RRT', re: /\bart\b|\brrt\b|anota[cç][aã]o de responsabilidade/i, pro: 1, sc: 1 },
  { n: 'responsável técnico', re: /respons[aá]vel t[eé]cnic|responsabilidade t[eé]cnica|v[ií]nculo|\bctps\b|carteira de trabalho|contrato (individual )?de trabalho|servi[cç]o t[eé]cnico/i, sc: 1 },
  { n: 'idoneidade', re: /inid[oô]ne|\btcu\b|\bceis\b|\bcnep\b|\bcnj\b|improbidade|correcional/i }, { n: 'SICAF', re: /sicaf/i }, { n: 'Cadastur', re: /cadastur/i },
  { n: 'certidão simplificada', re: /simplificada|porte empres|enquadramento|microempresa/i, sc: 1, soNome: 1 }, { n: 'CNES', re: /\bcnes\b|estabelecimentos? de sa[uú]de/i }, { n: 'CNEN', re: /\bcnen\b|radiol[oó]g|radioprote/i },
  { n: 'ANTT', re: /\bantt\b|rntrc/i }, { n: 'ANAC', re: /\banac\b/i }, { n: 'IPEM/Inmetro', re: /inmetro|\bipem\b|\bimeq\b/i }, { n: 'calibração', re: /calibra[cç]/i }, { n: 'ISO', re: /\biso ?\d|\babnt\b/i }
];
/* sc: não tem validade que baste, alguém olha. */
function _anGrupo(t) { t = _dsNorm(t); return AN_GRUPOS.filter(function (g) { return g.re.test(t) && !(g.nao && g.nao.test(t)); })[0] || null; }
var AN_CONSELHOS = [['CREA', /\bcrea\b|engenharia/i], ['CAU', /\bcau\b|arquitet/i], ['CRQ', /\bcrq\b|qu[ií]mic/i], ['CRF', /\bcrf\b|farm[aá]c/i], ['CRA', /\bcra\b|conselho (regional|federal) de administra/i], ['CRMV', /\bcrmv\b|veterin/i], ['CRM', /\bcrm\b|conselho (regional|federal) de medicina(?! vet)/i],
  ['COREN', /\bcoren\b|enfermagem/i], ['CRC', /\bcrc\b|contabilidade/i], ['CFT/CRT', /\bcft\b|\bcrt\b|t[eé]cnicos industriais/i], ['CRO', /\bcro\b|odontolog/i], ['CRN', /\bcrn\b|nutri[cç]/i], ['CRBM', /\bcrbm\b|biomedic/i], ['CREFITO', /crefito|fisioterap/i], ['CRP', /\bcrp\b|psicolog/i], ['OAB', /\boab\b/i], ['CRECI', /\bcreci\b/i]];
function _anConselhos(t) { t = _dsNorm(t); return AN_CONSELHOS.filter(function (c) { return c[1].test(t); }).map(function (c) { return c[0]; }); }
function _anHbItem(h) {
  var g = _anGrupo(h.doc);
  if (g && g.lic && (h.tipo === 'alvara' || h.tipo === 'outro' || !h.tipo) && !/funcionamento/i.test(String(h.doc).replace(/autoriza[cç][aã]o de funcionamento/i, ''))) return null;
  if (g && g.pro && (h.tipo === 'conselho' || h.tipo === 'outro' || !h.tipo) && !/atestad/i.test(h.doc)) return null;
  if (h.tipo === 'outro') return g ? null : HB_LISTA.filter(function (i) { return _hbCasa(i, String(h.doc || '')); })[0] || null;
  if (h.tipo) return HB_LISTA.filter(function (i) { return i.nome === AN_HB[h.tipo]; })[0] || null;
  if (/atestad|capacidade t[eé]cnic/i.test(h.doc || '')) return HB_LISTA.filter(function (i) { return i.atestados; })[0];
  return HB_LISTA.filter(function (i) { return _hbCasa(i, String(h.doc || '')); })[0] || null;
}
/* Documento pedido pelo edital x o que a empresa tem (18/12/2026). */
function _anAvaliar(h, f, dSessao) {
  var it = _anHbItem(h), r, nomes = [], semData = false;
  if (it && it.atestados) {
    r = _hbAvaliar(it, f);
    if (r.st === 'falta') return { s: f.erro ? 'conferir' : 'falta', d: _anNaoLi(f) };
    if (h.atestado_atende === 'nao') return { s: 'conferir', d: r.det + ', mas pela leitura nenhum cobre o que o edital pede' };
    return { s: h.atestado_atende === 'sim' ? 'tem' : 'conferir', d: r.det };
  }
  if (it && it.opcional) {
    /* Registro no conselho: CRQ não serve para quem pede CREA. */
    var ped = _anConselhos(h.doc + ' ' + (h.exigencia || '')), tem = [];
    var cons = { casa: function (x) { if (!_hbCasaDoc(it, x)) return false; var c = _anConselhos(x.nome + ' ' + (x.org || '')); c.forEach(function (k) { if (tem.indexOf(k) < 0) tem.push(k); }); return !ped.length || !c.length || c.some(function (k) { return ped.indexOf(k) >= 0; }); } };
    r = _hbAvaliar(cons, f);
    if (r.st === 'falta' && tem.length && !f.erro) return { s: 'falta', d: 'o edital pede ' + ped.join(' ou ') + ' e só há registro no ' + tem.join(', ') };
  } else if (it) r = _hbAvaliar(it, f);
  else {
    var g = _anGrupo(h.doc); if (!g) return null;
    r = _hbAvaliar({ casa: function (x) { var t = _dsNorm(x.nome + ' ' + (g.soNome ? '' : x.org || '')), ok = !/^(atestado de capac|of[ií]cio|parecer|resolu|protocolo|di[aá]rio|nf-?e|portf)/i.test(x.nome) && g.re.test(t) && !(g.nao && g.nao.test(t)); if (ok && nomes.indexOf(x.nome) < 0) nomes.push(x.nome); if (ok && _hbDias(x.validade) === null) semData = true; return ok; } }, f);
    if (nomes.length && (r.st === 'conf' || g.sc || (r.st === 'venc' && semData))) return { s: 'conferir', d: 'a empresa tem: ' + nomes.slice(0, 2).join(', ') + (r.st === 'conf' ? ' (sem validade registrada)' : '') };
  }
  if ((r.st === 'falta' || r.st === 'opc') && f.erro) return { s: 'conferir', d: _anNaoLi(f) };
  if (r.dias != null && r.dias >= 0 && dSessao != null && dSessao >= 0 && r.dias < dSessao) return { s: 'vencido', d: r.det, a: 'Vence antes da sessão: renovar.' };
  return { s: { ok: 'tem', perto: 'tem', venc: 'vencido', conf: 'conferir', falta: 'falta', opc: 'falta' }[r.st], d: r.st === 'falta' || r.st === 'opc' ? '' : r.det, hb: it };
}
function _anNaoLi(f) { return f.erro ? 'não consegui ler ' + f.erro + ' agora: abra de novo' : ''; }
/* Devolve uma cópia da análise com a situação de hoje de cada documento. */
function _anCruzar(an, f, sessao) {
  var o = Object.assign({}, an), d = _hjData(sessao) || _hjData(an.sessao), ds = d ? _hjDias(d) : null, ic = f && f.dossie && f.dossie.indices_contabeis || {};
  o.habilitacao = (an.habilitacao || []).map(function (h0) {
    var h = Object.assign({}, h0);
    if (h.tipo === 'declaracao' || _aeEhDeclaracao(h)) { h.situacao = 'gerar'; h.categoria = 'Declarações'; return h; }
    if (!f) { h.situacao = 'conferir'; h.no_dossie = ''; return h; }
    var v = _anAvaliar(h, f, ds);
    if (v) { h.situacao = v.s; h.no_dossie = v.d; if (v.a) h.acao = v.a; }
    else if (h.tipo === 'indices') { h.situacao = 'conferir'; h.no_dossie = Object.keys(ic).filter(function (k) { return ic[k]; }).map(function (k) { return k.replace(/_/g, ' ') + ' ' + ic[k]; }).join(' · '); }
    else if (h.tipo) {
      /* Documento fora da lista: procura pelo nome. */
      var pal = _dsNorm(h.doc).split(' ').filter(function (p) { return p.length > 4 && !/^(certidao|certificado|comprovante|comprovacao|documento|registro|prova|empresa|negativa|licitante|apresentacao|emitid[ao]|expedid[ao]|pessoa|juridica|orgao|competente|relativ[ao]|quando|sobre|capacidade|tecnic[ao]|atestado|contrato|servicos?|regularidade)$/.test(p); });
      var ach = pal.length ? f.lista.filter(function (x) { var n = _dsNorm(x.nome + ' ' + (x.org || '')); return pal.filter(function (p) { return n.indexOf(p) >= 0; }).length >= Math.min(2, pal.length); })[0] : null;
      h.situacao = ach || f.erro || h.categoria === 'Outros' ? 'conferir' : 'falta'; h.no_dossie = ach ? 'pode ser: ' + ach.nome + ' · ' + ach.fonte : _anNaoLi(f);
    }
    if (h.obrigatorio === false && (h.situacao === 'falta' || h.situacao === 'vencido')) h.situacao = 'conferir';
    /* Só o vencedor apresenta: não impede de disputar, mas precisa saber. */
    if (h.momento === 'contratacao' && (h.situacao === 'falta' || h.situacao === 'vencido')) { h.no_dossie = [h.situacao === 'falta' ? 'a empresa ainda não tem' : h.no_dossie, 'só é pedido de quem vencer'].filter(Boolean).join(', '); h.situacao = 'conferir'; }
    return h;
  });
  var r = o.habilitacao.map(function (h) { return h.momento === 'contratacao' && h.situacao === 'conferir' ? 'tem' : h.situacao; });
  o.status = r.some(function (s) { return s === 'falta' || s === 'vencido' || s === 'conferir'; }) ? 'PENDENCIAS' : 'APTA';
  if (!r.length) o.status = 'PENDENCIAS';      /* sem a parte da habilitação ninguém pode dizer que está apta */
  if (an.status === 'NAO_APTA' && o.status !== 'APTA') o.status = 'NAO_APTA';
  return o;
}
function _anAtestados(f) {
  if (!f) return [];
  var l = []; var c = function (v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); };
  (f.dossie && f.dossie.atestados || []).forEach(function (a) { l.push([c(a.objeto, 170), c(a.contratante, 60), c(a.quantidades, 90)].filter(Boolean).join(' — ')); });
  f.atestados.forEach(function (r) { l.push([c(r[4] || r[3], 170), c(r[13], 60)].filter(Boolean).join(' — ')); });
  return l.filter(function (x, i) { return x && l.indexOf(x) === i; }).slice(0, 60);
}

/* Pendência dos cards: some o que já foi regularizado, sem ninguém abrir
   nada e sem gravar (a gravação acontece quando a análise é aberta). */
var _anFCache = {};
async function _anAtualizarPendencias() {
  var porEmp = {}, mudou = false;
  ['editais', 'andamento'].forEach(function (aba) { (ALL[aba] || []).forEach(function (r) {
    var k = (aba === 'editais' ? 'e-' : 'a-') + r[0], p = PENDENCIAS[k], d = _hjData(r[1]), n = d ? _hjDias(d) : null;
    if (!p || p.resolvidoEm || !((p.faltantes || []).length + (p.vencidos || []).length) || n === null || n < 0 || n > 60) return;
    var e = String(p.empresa || r[2] || '').trim(); if (e) (porEmp[e] = porEmp[e] || []).push({ k: k, p: p, n: n });
  }); });
  var emps = Object.keys(porEmp).slice(0, 30);
  for (var i = 0; i < emps.length; i++) try {
    var g = _anFCache[emps[i]]; if (!g || Date.now() - g.em > 1.2e6) g = _anFCache[emps[i]] = { em: Date.now(), f: await _hbFontes(emps[i]) };
    var f = g.f;
    if (f.erro) { delete _anFCache[emps[i]]; continue; }
    porEmp[emps[i]].forEach(function (x) {
      var falta = function (o) { var v = _anAvaliar({ doc: o.doc }, f, x.n); if (v && v.s === 'conferir') conf = true; return !(v && (v.s === 'tem' || v.s === 'conferir')); }, conf = false;
      var fa = (x.p.faltantes || []).filter(falta), ve = (x.p.vencidos || []).filter(falta);
      if (fa.length + ve.length === (x.p.faltantes || []).length + (x.p.vencidos || []).length) return;
      PENDENCIAS[x.k] = Object.assign({}, x.p, { faltantes: fa, vencidos: ve, status: fa.length || ve.length || conf ? x.p.status : 'APTA' }); mudou = true;
    });
  } catch (_e) { console.warn('[pendências]', _e); }
  if (mudou) try { renderTbl(CUR); } catch (_e2) { /* tela sem tabela */ }
}

/* ── 5. Uso e limite da análise automática ─────────────────────────── */
var _anCfg = null;
function _anDia() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function _anCfgDe(x) {
  x = x || {}; var dia = _anDia(), mes = dia.slice(0, 7);
  return { ligado: x.ligado !== false, limite: x.limite > 0 ? x.limite : 10, dia: dia, n: x.dia === dia ? (x.n || 0) : 0, mes: mes, usd: x.mes === mes ? (x.usd || 0) : 0, qtd: x.mes === mes ? (x.qtd || 0) : 0 };
}
async function _anLerCfg() { try { var d = await db.collection('config').doc('ia_edital').get(); _anCfg = _anCfgDe(d.exists ? d.data() : {}); } catch (_e) { _anCfg = _anCfg || _anCfgDe({}); } return _anCfg; }
/* auto=true reserva uma vaga do dia (devolve false se acabou). */
async function _anContar(uso, auto, parte) {
  if (uso && uso.ja) return true;            /* resposta da fila já contada antes */
  try {
    var ref = db.collection('config').doc('ia_edital');
    return await db.runTransaction(async function (t) {
      var d = await t.get(ref), c = _anCfgDe(d.exists ? d.data() : {});
      if (auto) { if (!c.ligado || c.n >= c.limite) { _anCfg = c; return false; } c.n++; }
      if (uso) { if (!parte) c.qtd++; c.usd = Math.round((c.usd + uso.usd) * 100) / 100; }
      t.set(ref, c); _anCfg = c; return true;
    });
  } catch (e) { console.warn('[análise] contador', e.message); return !auto; }
}
async function nhAnaAuto(v) {
  try { await db.collection('config').doc('ia_edital').set({ ligado: !!v }, { merge: true }); toast(v ? 'Análise automática ligada' : 'Análise automática desligada: agora só roda quando alguém clicar', 'ok'); }
  catch (e) { toast('Não consegui salvar: ' + e.message, 'err'); }
  _anPintarUso();
}
async function _anPintarUso() {
  var c = await _anLerCfg(), el = document.getElementById('nh-ana-uso'); if (!el) return;
  el.innerHTML = '<label><input type="checkbox"' + (c.ligado ? ' checked' : '') + ' onchange="nhAnaAuto(this.checked)"> Analisar sozinho os editais novos</label><span>' + c.n + ' de ' + c.limite + ' hoje</span><span>Neste mês: ' + c.qtd + ' análise' + (c.qtd === 1 ? '' : 's') + ', ≈ US$ ' + c.usd.toFixed(2).replace('.', ',') + '</span>';
}

/* ── 6. Guardar tudo o que saiu da leitura ─────────────────────────── */
function _anChaveEdital(chave) { return _fpChavesDe(chave).filter(function (k) { return /^e-/.test(k) && _nhLinhaEdital(k); })[0] || ''; }
function _anTopo(v) { v = String(v == null ? '' : v).replace(/R\$/g, '').trim(); if (!v) return 0; if (v.indexOf(',') < 0 && /^\d+\.\d{1,2}$/.test(v)) return parseFloat(v); var n = NHPrecos.ler(v, { un: 'R$' }); return n || 0; }
function _anItensLimpos(l) {
  return (l || []).map(function (i, x) { var n = String(i.n || '').replace(/^0+(?=\d)/, '').trim(); return { n: n ? (/^\d+$/.test(n) ? +n : n.slice(0, 12)) : x + 1, desc: String(i.descricao || '').replace(/\s+/g, ' ').trim().slice(0, 400), unid: String(i.un || 'un').trim().slice(0, 20) || 'un', qtd: _anTopo(i.qtd), vunit: _anTopo(i.valor_unit) }; }).filter(function (i) { return i.desc.length > 1; });
}
/* Lista oficial do PNCP, de graça, quando o edital tem itens demais. */
async function _anItensPncp(chave) {
  var p = _anPncpDe(chave); if (!p) return [];
  var out = [];
  try {
    for (var g = 1; g <= 20; g++) {
      var r = await fetch('https://pncp.gov.br/api/pncp/v1/orgaos/' + p.cnpj + '/compras/' + p.ano + '/' + p.seq + '/itens?pagina=' + g + '&tamanhoPagina=50', { signal: AbortSignal.timeout(20000) });
      if (!r.ok) break;
      var j = await r.json(), l = Array.isArray(j) ? j : j.data || [];
      l.forEach(function (i) { out.push({ n: i.numeroItem > 9999 ? out.length + 1 : i.numeroItem, total: +i.valorTotal || 0, desc: String(i.descricao || '').replace(/\s+/g, ' ').trim().slice(0, 400), unid: String(i.unidadeMedida || 'un').slice(0, 20), qtd: +i.quantidade || 0, vunit: +i.valorUnitarioEstimado || 0 }); });
      if (l.length < 50) break;
    }
  } catch (_e) { return []; }
  return out;
}
/* Leitura só da tabela de itens. Edital grande vai em partes, para nenhuma
   tabela ficar de fora por falta de espaço. Devolve {itens, total}. */
var AN_ESQ_ITENS = { type: 'object', additionalProperties: false, required: ['itens_total', 'itens'], properties: { itens_total: { type: 'integer' }, itens: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'descricao', 'qtd', 'un', 'valor_unit'], properties: { n: { type: 'string' }, descricao: { type: 'string' }, qtd: { type: 'string' }, un: { type: 'string' }, valor_unit: { type: 'string' } } } } } };
async function _anLerSoItens(texto, problema, eco) {
  var pags = String(texto || '').split(/\n(?=\[(?:pág\. \d|planilha ))/), pts = pags.map(function (p, i) {
    var n = (p.match(/\b(itens?|quant(idade)?|qtde?|unid(ade)?|und|valor unit|descri[cç][aã]o|especifica[cç]|lote)\b/gi) || []).length + (p.match(/^\s*\d{1,3}\s*\|/gm) || []).length * 3 + (p.match(/\d,\d{2}/g) || []).length;
    return { i: i, n: n, t: p.slice(0, 60000) };
  }).filter(function (p) { return p.n > 2; }).sort(function (a, b) { return b.n - a.n; });
  var cabe = 420000, usa = pts.filter(function (p) { if (cabe < p.t.length) return false; cabe -= p.t.length; return true; }).sort(function (a, b) { return a.i - b.i; });
  var blocos = []; usa.forEach(function (p) { var b = blocos[blocos.length - 1]; if (!b || b.n + p.t.length > 150000) blocos.push(b = { n: 0, t: [] }); b.t.push(p.t); b.n += p.t.length; });
  var itens = [], total = 0;
  for (var k = 0; k < blocos.length; k++) {
    var j = await _anIA([{ text: blocos[k].t.join('\n') }, { text:
      'Acima estão páginas de um edital' + (blocos.length > 1 ? ' (parte ' + (k + 1) + ' de ' + blocos.length + ')' : '') + '. Extraia a TABELA DE ITENS da contratação, aquela em que a empresa vai pôr preço. Um item a menos ou um número trocado faz a empresa perder dinheiro.\n' +
      '- Fonte: a tabela do termo de referência, da planilha ou do modelo de proposta, na versão mais nova. A do estudo técnico preliminar (ETP), da pesquisa de preços ou do mapa de cotação NÃO serve se houver a do TR. Se a mesma tabela se repete, traga uma vez.' + (blocos.length > 1 ? ' Se nesta parte não há tabela de itens, devolva a lista vazia.' : '') + '\n' +
      '- Primeiro conte as linhas ("itens_total"); depois escreva uma entrada para CADA linha, na ordem, sem resumir: se há 200, traga as 200. Em lote, traga as linhas de dentro, nunca o lote. Cota reservada para ME/EPP é outro item.\n' +
      '- A descrição pode vir quebrada em várias linhas e os números só na última: junte pela numeração, sem passar número de um item para outro.\n' +
      '- "n": número no edital (com o lote, se a numeração recomeça: "2.1"). "descricao": até 160 caracteres, com o que muda o preço (medida, capacidade, concentração, marca de referência). "qtd": a quantidade que multiplica o unitário, não o número de meses nem o código. "un": a unidade; se o preço é mensal, "mês" ou "posto/mês". "valor_unit": o preço de UMA unidade, nunca o total, com todas as casas decimais; "" se não houver. Só números no formato brasileiro.\n' +
      '- Confira cada linha: qtd × valor_unit tem de dar o total escrito na tabela.' +
      (problema ? '\n\nA leitura anterior tinha este defeito, resolva: ' + problema : '') }], 60000, { longo: true, formato: AN_ESQ_ITENS, esforco: 'medium' }, eco && Object.assign({}, eco, { fase: 'it' + k }));
    var r = _nhLerAnaliseEdital(_nhClaudeTexto(j)), uso = _anPreco(j); _anContar(uso, false, true);
    if (!r) continue;
    itens = itens.concat(_anItensLimpos(r.itens)); total += Math.max(r.itens_total || 0, (r.itens || []).length);
  }
  return { itens: itens, total: total };
}
/* Todas as listas passam pela mesma conferência; fica a que tem mais prova. */
function _anMelhorLista(cands, o) {
  var m = null;
  cands.forEach(function (c) { if (!c || !c.itens || !c.itens.length) return; var r = NHConf.conferir(c.itens, o); r.de = c.de; if (!m || r.pontos > m.pontos + 0.01) m = r; });
  return m;
}
/* O texto do edital, para conferir a lista lida pelo botão (sem gastar IA). */
var _anTextos = {};
async function _anTextoDe(chave) {
  var g = _anTextos[chave]; if (g && Date.now() - g.em < 1.8e6) return g;
  var f = await _anFontes(chave), a = f.arqs.filter(function (x) { return x.usar; }); if (!a.length) return null;
  var l = await _anLer(a, null); return _anTextos[chave] = { em: Date.now(), texto: l.texto, completo: l.completo };
}
/** Confere a lista que veio do leitor rápido do TR, antes de gravar. */
async function anConferirDoc(chave, doc, aviso) {
  try {
    if (aviso) aviso('Conferindo a lista com o PNCP e com o texto do edital…');
    var pn = await _anItensPncp(chave), tx = null; try { tx = await _anTextoDe(chave); } catch (e) { console.warn('[itens] texto', e); }
    var T = tx && NHConf.preparar(tx.texto), o = { T: T, completo: !!(tx && tx.completo), pncp: pn, declarados: doc._declarados || 0 }, c = [{ de: 'TR', itens: doc.itens }, { de: 'PNCP', itens: pn }];
    var m = _anMelhorLista(c, o);
    if (tx && m && m.st === 'trava') {
      if (aviso) aviso('A lista não fechou. Lendo de novo, só a tabela de itens…');
      try { var s = await _anLerSoItens(tx.texto, m.motivos.join('; ')); o.declarados = Math.max(o.declarados, s.total); c.push({ de: 'itens', itens: s.itens }); m = _anMelhorLista(c, o); } catch (e2) { console.warn('[itens] releitura', e2); }
    }
    if (m) { doc.itens = m.itens; doc.conferencia = NHConf.paraDoc(m); }
  } catch (e3) { console.warn('[itens] conferência', e3); }
  delete doc._declarados;
  doc.travado = !!NHPrecos.forma(Object.assign({}, ITENS_TR[chave] || {}, doc), _nhProcDe(chave)).travado;
  return doc;
}
async function _anGuardarItens(eK, an, texto, completo, eco) {
  var d = ITENS_TR[eK] || {}, atual = d.itens || [], respondeu = NHPrecos.temResposta(d) || _itMarcados(d) > 0, aviso = '', m = null;
  var pn = await _anItensPncp(eK), T = NHConf.preparar(texto), o = { T: T, completo: completo, pncp: pn, declarados: +an.itens_total || 0, total: _anTopo(an.valor_estimado) };
  var c = [{ de: 'análise', itens: _anItensLimpos(an.itens) }, { de: 'PNCP', itens: pn }];
  if (!respondeu) {
    m = _anMelhorLista(c, o);
    if (!m || m.st === 'trava') {
      var pq = m ? m.motivos.join('; ') : 'a lista veio vazia';
      try { var s = await _anLerSoItens(texto, pq, eco); if (s.total) o.declarados = s.total; c.push({ de: 'itens', itens: s.itens }); m = _anMelhorLista(c, o); } catch (e) { console.warn('[análise] itens', e); }
      if (!m || m.st === 'trava') try { var g = await _nhLerTRParaChave(eK); if (g && g.ok) { c.push({ de: 'TR', itens: g.doc.itens }); m = _anMelhorLista(c, o); } } catch (_e) { /* segue com o que tem */ }
    }
  }
  var novos = m ? m.itens : [];
  if (m && m.st === 'trava') aviso = 'Confira a lista de itens antes de mandar ao cliente: ' + m.motivos[0] + '. Abra "Itens do TR".';
  var doc = { empresa: String((_nhLinhaEdital(eK) || [])[2] || '').trim().replace(/\s+/g, ' ').toUpperCase() };
  Object.assign(doc, await _nhFormaParaDoc(eK, an.precificacao, texto, completo));
  var usar = novos.length && !respondeu && (!atual.length || novos.length >= atual.length || m.st === 'ok');
  if (usar) {
    doc.itens = novos; doc.conferencia = NHConf.paraDoc(m); doc.travado = !!NHPrecos.forma(Object.assign({}, d, doc), _nhProcDe(eK)).travado; doc.natureza = String(an.natureza || ''); doc.colunas = (an.colunas || []).slice(0, 3).map(function (c) { return { id: c, rot: AN_COLUNAS[c] }; }).filter(function (c) { return c.rot; });
    doc.extraidoEm = new Date().toLocaleString('pt-BR'); doc.extraidoMs = Date.now(); doc.extraidoPor = (auth.currentUser && auth.currentUser.email) || '';
  }
  /* A IA falou de um item que não está na lista: alguém confere. */
  if (doc.forma) {
    var nums = (usar ? novos : atual).map(function (i, x) { return NHPrecos.numItem(i, x); }), cit = doc.forma.fixos.slice();
    doc.forma.campos.forEach(function (c) { cit = cit.concat(c.itens); });
    if (nums.length && cit.some(function (n) { return nums.indexOf(n) < 0; })) {
      doc.forma.conferir = true; doc.forma.motivo = [doc.forma.motivo, 'a numeração dos itens não bate com a lista'].filter(Boolean).join('; ');
      doc.travado = !!NHPrecos.forma(Object.assign({}, d, doc), _nhProcDe(eK)).travado;
    }
  }
  if (!usar && !atual.length) { if (doc.forma) await _nhGravarItensTR(eK, doc); return aviso; }
  if (d.travado && !doc.travado && !doc.extraidoMs) doc.extraidoMs = Date.now();
  await _nhGravarItensTR(eK, doc);
  return aviso;
}
async function _anGuardarViab(eK, an, dados, hoje) {
  var v = an.viabilidade; if (!v || typeof v.nota !== 'number') return;
  var reg = { nota: Math.max(0, Math.min(10, v.nota)), risco: v.risco || 'medio', motivo: v.motivo || '', capag: dados && dados.capag || null, criadoEm: Date.now(), automatica: true, completa: true,
    relatorio: String(v.justificativa || '').slice(0, 20000), contexto: _nhViabContexto(dados), contrato: _nhContratoLimpo(v.contrato), tr: _nhTrParaViab(an, hoje) };
  await fbSave('analise_viabilidade', eK, reg); ANALISES_VIAB[eK] = reg;
}
async function _anGuardar(chave, emp, an, cru, extra, texto, completo, dados, eco) {
  var hoje = new Date().toLocaleDateString('pt-BR'), av = [], eK = _anChaveEdital(chave);
  var tenta = async function (nome, fn) { try { var r = await fn(); if (r) av.push(r); } catch (e) { console.error('[análise] ' + nome, e); av.push(nome + ' não foi salvo (' + (e.message || e) + ').'); } };
  var reg = Object.assign({ analise: cru, empresa: emp, data: hoje, criadoEm: Date.now(), por: (auth.currentUser && (auth.currentUser.email || auth.currentUser.phoneNumber)) || '' }, extra);
  await tenta('A análise', async function () { if (JSON.stringify(reg).length > 900000) throw new Error('grande demais'); await fbSave('analise_edital', chave, reg); });
  if (emp) await tenta('A pendência', async function () { var p = _nhPendDaAnalise(cru, emp, hoje); await fbSave('pendencias', chave, p); PENDENCIAS[chave] = p; });
  if (eK) {
    _anEstado(chave, 'Conferindo a lista de itens…');
    await tenta('A viabilidade do cliente', function () { return _anGuardarViab(eK, an, dados, hoje); });
    await tenta('A planilha de itens', function () { return _anGuardarItens(eK, an, texto, completo, eco); });
  }
  reg.avisos = av; return reg;
}

/* ── 7. Rodar ──────────────────────────────────────────────────────── */
var _anNaFila = {};
function _anEstado(chave, msg, fila) {
  if (msg) _anRodando[chave] = msg; else delete _anRodando[chave];
  if (msg && (fila || (fila === undefined && _anNaFila[chave] === msg))) _anNaFila[chave] = msg; else delete _anNaFila[chave];
  if (_anaCtx && _anaCtx.chave === chave && msg) { var o = document.getElementById('nh-ana-and'); if (o) o.innerHTML = '<div class="spin" style="width:18px;height:18px"></div><span>' + esc0(msg) + (_anNaFila[chave] ? '<br><button type="button" class="btn" style="margin-top:8px" onclick="nhAnaAgora(\'' + esc0(chave) + '\')">Preciso agora (preço cheio)</button>' : '') + '</span>'; }
  _anPintarChips(chave);
}
window.addEventListener('beforeunload', function (e) { if (Object.keys(_anRodando).some(function (k) { return !_anNaFila[k]; })) { e.preventDefault(); e.returnValue = ''; } });
async function _anExecutar(chave, emp, arqs, avulsa, impressaoAntes, soRetomar) {
  if (_anRodando[chave]) throw new Error('a análise deste processo já está rodando');
  _anEstado(chave, 'Abrindo os arquivos…');
  try {
    var lidos = await _anLer(arqs, function (m) { _anEstado(chave, m); });
    if (impressaoAntes && impressaoAntes === lidos.impressao && !confirm('Os arquivos são os mesmos da análise guardada. Fazer de novo gasta IA outra vez. Continuar?')) return null;
    var f = emp ? await _hbFontes(emp) : null, eK = avulsa ? '' : _anChaveEdital(chave), dados = eK ? _nhContextoViabilidade(eK.slice(2)) : null;
    if (dados) { dados.contrato = { historico: _nhHistoricoContratos(eK.slice(2)) }; }
    _anEstado(chave, 'O Claude está lendo o edital (2 a 4 minutos). Pode fechar esta janela, mas não o sistema.');
    /* Sessão hoje ou amanhã não espera na fila. */
    var dSes = _hjData((_anLinhas(chave)[0] || { r: [] }).r[1]), nSes = dSes ? _hjDias(dSes) : 9, guarda = avulsa ? 'avulsa-' + lidos.impressao : chave;
    var eco = nSes >= 0 && nSes <= 1 ? null : { chave: chave, guarda: guarda, marca: lidos.impressao + '|' + (emp || ''), nomes: arqs.map(function (a) { return a.nome; }).slice(0, 40), soRetomar: !!soRetomar };
    var faseDe = function (f2) { return eco && Object.assign({}, eco, { fase: f2 }); };
    var hoje = new Date().toLocaleDateString('pt-BR'), lin = (_anLinhas(chave)[0] || { r: [] }).r, ramos = NHConf.ramos(String(lin[4] || ''), lidos.texto);
    var r = await _anChamar(lidos.partes.concat([{ text: _nhPromptAnaliseEdital(hoje, _anAtestados(f), dados, lidos.imagens > 0, ramos) }]), faseDe('ed'));
    _anEstado(chave, 'Segunda leitura: procurando exigência esquecida…');
    var rv = await _anConferirHab(r.an, lidos.texto, ramos, lidos.enxuto, faseDe('hab')); r.uso.usd = Math.round((r.uso.usd + (rv.usd || 0)) * 100) / 100;
    r.an.ramo = ramos.map(function (x) { return x.nome; }).join(' e ');
    var ses = lin[1], cru = _anCruzar(r.an, f, ses);
    var extra = { arquivos: lidos.lidos.map(function (x) { return x.nome; }).slice(0, 40), naoLidos: lidos.fora.slice(0, 30), dispensados: lidos.dispensados.slice(0, 12), impressao: lidos.impressao, uso: r.uso };
    if (avulsa) { var cf = _anMelhorLista([{ de: 'análise', itens: _anItensLimpos(r.an.itens) }], { T: NHConf.preparar(lidos.texto), completo: lidos.completo, declarados: +r.an.itens_total || 0, total: _anTopo(r.an.valor_estimado) }); _anLoteFim(guarda); return Object.assign({ analise: cru, empresa: emp, data: hoje, avulsa: true, avisos: [], conferencia: cf && NHConf.paraDoc(cf) }, extra); }
    _anEstado(chave, 'Guardando no processo e no Viabilidade…');
    var reg = await _anGuardar(chave, emp, r.an, cru, extra, lidos.texto, lidos.completo, dados, eco);
    _anLoteFim(guarda);
    return reg;
  } finally { delete _anPressa[chave]; _anEstado(chave, ''); }
}
async function nhRodarAnaliseCard() {
  var ctx = _anaCtx; if (!ctx) return;
  var arqs = _anaArqs.filter(function (a) { return a.usar; });
  if (!arqs.length) return toast('Escolha ao menos um arquivo do edital', 'err');
  var out = document.getElementById('nh-ana-result'), setup = document.getElementById('nh-ana-setup');
  setup.style.display = 'none'; out.innerHTML = '<div id="nh-ana-and" class="an-and"></div>';
  try {
    var reg = await _anExecutar(ctx.chave, ctx.emp, arqs, ctx.avulsa, ctx.reg && ctx.reg.impressao);
    if (_anaCtx === ctx) { if (!reg) { if (ctx.reg) _anMostrar(ctx.reg, ctx.reg._de); else setup.style.display = ''; return; } ctx.reg = reg; _anMostrar(reg); }
    if (reg && !ctx.avulsa) { try { renderTbl(CUR); } catch (_e) { /* sem tabela */ } if (_anaCtx !== ctx) toast('✓ Análise pronta: ' + (ctx.titulo || 'processo #' + ctx.chave.slice(2)), 'ok'); }
  } catch (e) {
    console.error('análise do edital', e);
    if (_anaCtx === ctx) { setup.style.display = ''; out.innerHTML = '<div class="an-erro"><b>A análise não saiu.</b> ' + esc0(e.message || e) + '</div>'; } else toast('A análise não saiu: ' + (e.message || e), 'err');
  }
}

/* ── 8. Sozinho, quando o edital entra ─────────────────────────────── */
var _anFila = [], _anFilaAnda = false, _anSemArq = {};
function _anDescartado(l) { var p = String(l[10] || '').toUpperCase().trim(), v = String(l[11] || '').toUpperCase().trim(), d = _hjData(l[1]); return p === 'NÃO' || p === 'NAO' || v === 'NEGATIVO' || (d && _hjDias(d) < 0); }
async function _anGuardada(chave) {
  var chs = _fpChavesDe(chave);
  for (var i = 0; i < chs.length; i++) { var d = await db.collection('analise_edital').doc(String(chs[i])).get(); var r = d.exists && d.data()._arr; if (r && r.analise) { r._de = chs[i]; return r; } }
  return null;
}
/* O mesmo edital já lido para outra empresa: aproveita a leitura. Só vai
   o que é do EDITAL; nada da outra empresa (nem resposta, nem atestado). */
function _anMesmo(l, r) { var t = propNorm(l[3] || ''); return !!((l._pncp && r._pncp === l._pncp) || (t.length > 15 && propNorm(r[3] || '') === t && String(r[1]) === String(l[1]) && String(r[6]) === String(l[6]))); }
async function _anReaproveitar(id) {
  var l = _nhLinhaEdital('e-' + id);
  var irm = (ALL.editais || []).filter(function (r) { return r !== l && ANALISES_VIAB['e-' + r[0]] && ANALISES_VIAB['e-' + r[0]].completa && _anMesmo(l, r); }).slice(0, 3);
  for (var i = 0; i < irm.length; i++) {
    var kO = 'e-' + irm[i][0], d = await db.collection('analise_edital').doc(kO).get(), reg = d.exists && d.data()._arr;
    if (!reg || !reg.analise || !reg.analise.viabilidade || !reg.analise.precificacao || reg.analise._cortada) continue;
    var an = JSON.parse(JSON.stringify(reg.analise)), emp = String(l[2] || '').trim(), k = 'e-' + id, o = ITENS_TR[kO] || {};
    an.habilitacao = (an.habilitacao || []).map(function (h) { delete h.no_dossie; delete h.situacao; if (h.tipo === 'atestado') { h.atestado_atende = 'conferir'; h.acao = 'Comparar o atestado da empresa com o exigido.'; } return h; });
    var de = String(irm[i][2] || '').trim(); if (de.length > 3) an = JSON.parse(JSON.stringify(an).split(de).join('a empresa'));
    var dados = _nhContextoViabilidade(id), hoje = new Date().toLocaleDateString('pt-BR');
    var cru = _anCruzar(an, emp ? await _hbFontes(emp) : null, l[1]);
    await fbSave('analise_edital', k, { analise: cru, empresa: emp, data: hoje, criadoEm: Date.now(), por: 'aproveitada', arquivos: reg.arquivos || [], naoLidos: reg.naoLidos || [], impressao: reg.impressao || '' });
    if (emp) { PENDENCIAS[k] = _nhPendDaAnalise(cru, emp, hoje); await fbSave('pendencias', k, PENDENCIAS[k]); }
    await _anGuardarViab(k, an, dados, hoje);
    if ((o.itens || []).length && !((ITENS_TR[k] || {}).itens || []).length) {
      var c = { empresa: emp.replace(/\s+/g, ' ').toUpperCase(), itens: o.itens, natureza: o.natureza || '', colunas: o.colunas || [], extraidoEm: new Date().toLocaleString('pt-BR'), extraidoMs: Date.now(), extraidoPor: 'aproveitada' };
      if (o.conferencia) c.conferencia = o.conferencia; if (o.forma) c.forma = o.forma; if (o.formaNH) c.formaNH = o.formaNH; if (o.modo) c.modo = o.modo;
      c.travado = !!NHPrecos.forma(c, _nhProcDe(k)).travado;
      await _nhGravarItensTR(k, c);
    }
    return true;
  }
  return false;
}
function nhFilaEdital(ids) {
  (ids || []).forEach(function (id) { id = String(id || '').trim(); if (id && _anFila.indexOf(id) < 0 && !(ANALISES_VIAB['e-' + id] || {}).completa) _anFila.push(id); });
  if (!_anFilaAnda) _anAndarFila();
}
var _anCuida = [];
async function _anAndarFila() {
  _anFilaAnda = true;
  var fim = { ok: 0, reuso: 0, itens: 0, erro: '' }, un = [];
  /* Na fila econômica quase tudo é espera: cinco andam juntas. */
  for (var q = 0; q < 5; q++) un.push(_anOperario(fim));
  await Promise.all(un);
  _anFilaAnda = false;
  if (_anFila.length) _anAndarFila();
  _anFilaFim(fim);
}
async function _anOperario(fim) {
  while (_anFila.length) {
    var id = _anFila.shift(), k = 'e-' + id, l = _nhLinhaEdital(k), soItens = true;
    if (!l) continue;
    _anCuida.push(id);
    try {
      /* O mesmo edital, de outra empresa, já está sendo lido: espera e aproveita. */
      for (;;) { var ant = _anCuida.slice(0, _anCuida.indexOf(id)).some(function (o) { var lo = _nhLinhaEdital('e-' + o); return lo && _anMesmo(l, lo); }); if (!ant) break; await new Promise(function (ok) { setTimeout(ok, 10000); }); }
      if (await _anReaproveitar(id)) { fim.reuso++; soItens = false; }
      else if (!_anDescartado(l) && !(await _anGuardada(k))) {
        var fo = await _anFontes(k), arqs = fo.arqs.filter(function (a) { return a.usar; });
        if (!arqs.length) _anSemArq[id] = 1;
        else if (await _anContar(null, true)) {
          toast('🤖 Analisando o edital: ' + String(l[3] || '#' + id).slice(0, 60), 'info');
          var reg = await _anExecutar(k, String(l[2] || '').trim(), arqs, false, '');
          fim.ok++; soItens = !((ITENS_TR[k] || {}).itens || []).length && !(reg.avisos || []).length; fim.ult = k;
        } else fim.limite = true;
      }
    } catch (e) { fim.erro = e.message || String(e); console.error('análise automática #' + id, e); }
    _anCuida.splice(_anCuida.indexOf(id), 1);
    if (soItens) { fim.itens++; try { nhFilaItensTR([id]); } catch (_e) { /* leitura rápida do TR é só reserva */ } }
    try { if (CUR === 'editais') renderTbl('editais'); } catch (_e2) { /* outra aba */ }
  }
}
function _anFilaFim(fim) {
  var v = fim.ult && ANALISES_VIAB[fim.ult];
  if (fim.ok === 1 && v) toast('✓ Edital analisado: nota ' + v.nota.toFixed(1).replace('.', ',') + '. Já está no Viabilidade do cliente.', 'ok');
  else if (fim.ok) toast('✓ ' + fim.ok + ' editais analisados', 'ok');
  if (fim.reuso) toast('✓ ' + fim.reuso + ' edital(is) aproveitou a leitura já feita para outra empresa, sem gastar IA', 'ok');
  if (fim.limite) toast('O limite de análises automáticas de hoje acabou. As demais ficam a um clique no card.', 'info');
  if (fim.erro) toast('Uma análise automática não saiu: ' + fim.erro + '. Dá para rodar pelo card.', 'err');
}
/* Edital que entrou sem arquivo: quando a pasta for colada, roda sozinho. */
if (typeof fbSave === 'function') {
  var _anFbSave = fbSave;
  fbSave = async function (col, id, arr) {
    var r = await _anFbSave.apply(this, arguments);
    try { if (col === FB_COLS.editais && Array.isArray(arr) && _anSemArq[String(arr[0])] && (nhExtrairFolderId(arr[14]) || nhExtrairFolderId(arr[13]))) { delete _anSemArq[String(arr[0])]; setTimeout(function () { nhFilaEdital([arr[0]]); }, 4000); } } catch (_e) { /* não atrapalha o salvamento */ }
    return r;
  };
}
if (typeof loadAll === 'function') {
  var _anLoadAll = loadAll;
  loadAll = async function () {
    await _anLoadAll.apply(this, arguments);
    (ALL.editais || []).forEach(function (l) { var d = _hjData(l[1]); if (!ANALISES_VIAB['e-' + l[0]] && d && _hjDias(d) >= 0 && !_anDescartado(l) && !l._pncp && !nhExtrairFolderId(l[14]) && !nhExtrairFolderId(l[13])) _anSemArq[String(l[0])] = 1; });
    clearTimeout(window._anPendT); window._anPendT = setTimeout(_anAtualizarPendencias, 15000);
    if (!window._anRetomou) { window._anRetomou = 1; setTimeout(_anRetomar, 9000); }
  };
}

/* ── 9. A janela ───────────────────────────────────────────────────── */
function _nhAnaSub() {
  var c = _anaCtx || {}, el = document.getElementById('nh-ana-sub'); if (!el) return;
  el.textContent = [c.avulsa ? 'Edital avulso' : 'processo #' + String(c.chave || '').replace(/^[ae]-/, ''), c.emp || 'sem empresa', c.titulo].filter(Boolean).join(' · ');
}
function nhAnaliseAvulsa() { nhAbrirAnaliseCard('avulsa-' + Date.now(), '', '', true); }
function nhAbrirAnaliseCard(chave, emp, titulo, avulsa) {
  var ctx = _anaCtx = { chave: chave, emp: emp || '', titulo: titulo || '', avulsa: !!avulsa }; _anaArqs = [];
  var m = document.getElementById('nh-ana-modal');
  if (!m) {
    m = document.createElement('div'); m.id = 'nh-ana-modal';
    m.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:9000;align-items:center;justify-content:center;padding:16px';
    m.innerHTML = '<div class="an-cx"><div class="an-cab"><b>Análise do edital</b><span id="nh-ana-sub"></span>' +
      '<button class="btn btn-ghost" id="nh-ana-denovo" onclick="_anAbrirSetup()">Analisar de novo</button><button class="btn btn-ghost" onclick="nhImprimirAnaliseCard()">Imprimir</button>' +
      '<button class="an-x" aria-label="Fechar" onclick="document.getElementById(\'nh-ana-modal\').style.display=\'none\'">✕</button></div>' +
      '<div class="an-corpo"><div id="nh-ana-setup"></div><div id="nh-ana-result"></div></div></div>';
    document.body.appendChild(m);
    m.addEventListener('click', function (ev) { if (ev.target === m) m.style.display = 'none'; });
  }
  _nhAnaSub(); m.style.display = 'flex';
  var out = document.getElementById('nh-ana-result'), setup = document.getElementById('nh-ana-setup');
  setup.style.display = 'none'; document.getElementById('nh-ana-denovo').style.display = 'none';
  if (_anRodando[chave]) { out.innerHTML = '<div id="nh-ana-and" class="an-and"></div>'; _anEstado(chave, _anRodando[chave]); return; }
  if (avulsa) { out.innerHTML = ''; _anAbrirSetup(); return; }
  out.innerHTML = '<div class="an-and"><div class="spin" style="width:18px;height:18px"></div><span>Abrindo…</span></div>';
  nhCarregarAnaliseEdital(chave).then(function (reg) {
    if (_anaCtx !== ctx) return;
    if (reg) { ctx.reg = reg; _anMostrar(reg, reg._de); return; }
    var v = ANALISES_VIAB[_anChaveEdital(chave)];
    out.innerHTML = v && typeof v.nota === 'number' ? '<div class="fm-box"><b>Nota rápida já feita: ' + v.nota.toFixed(1).replace('.', ',') + '</b> ' + esc0(v.motivo || '') + '<div>Ela não leu o edital. A análise completa abaixo troca por uma nota com base no documento.</div></div>' : '';
    _anAbrirSetup();
  }).catch(function (e) { if (_anaCtx === ctx) { out.innerHTML = '<div class="an-erro">Não consegui abrir a análise guardada: ' + esc0(e.message || e) + '</div>'; _anAbrirSetup(); } });
}
async function nhCarregarAnaliseEdital(chave) { return _anGuardada(chave); }

/* Mostra a análise com a documentação de HOJE, e acerta a pendência. */
async function _anMostrar(reg, de) {
  var ctx = _anaCtx, out = document.getElementById('nh-ana-result'), an = reg.analise, emp = ctx.emp || reg.empresa || '';
  document.getElementById('nh-ana-setup').style.display = 'none';
  var b = document.getElementById('nh-ana-denovo'); b.style.display = ''; b.textContent = 'Analisar de novo';
  var pinta = function (a) {
    var k = _anChaveEdital(ctx.chave);
    out.innerHTML = ((reg.avisos || []).length ? '<div class="an-erro">' + reg.avisos.map(esc0).join('<br>') + '</div>' : '') +
      (an._cortada ? '<div class="an-erro">A resposta da IA veio cortada no fim: confira se não falta nada em itens e execução.</div>' : '') +
      ((reg.naoLidos || []).length ? '<div class="an-erro"><b>Não foram lidos:</b> ' + esc0(reg.naoLidos.join('; ')) + '</div>' : '') + ((reg.dispensados || []).length ? '<div class="an-meta">Preparatórios que não servem de fonte, deixados de fora: ' + esc0(reg.dispensados.join('; ')) + '</div>' : '') +
      nhRenderAnaliseEdital(a, { data: reg.data, arquivos: reg.arquivos, semEmpresa: !emp, viab: an.viabilidade || (k && ANALISES_VIAB[k]) || null, forma: k && (ITENS_TR[k] || {}).itens ? _itForma(k) : null, uso: reg.uso, chaveItens: k, aproveitada: reg.por === 'aproveitada' });
  };
  if (!emp) return pinta(_anCruzar(an, null));
  pinta(an);
  try {
    var ses = (_anLinhas(ctx.chave)[0] || { r: [] }).r[1], cru = _anCruzar(an, await _hbFontes(emp), ses);
    if (_anaCtx !== ctx) return;
    pinta(cru);
    var k = de || ctx.chave, p = PENDENCIAS[k], q = _nhPendDaAnalise(cru, emp, reg.data);
    var nomes = function (x) { return (x.faltantes || []).concat(x.vencidos || []).map(function (o) { return o.doc; }).sort().join('|'); };
    if (!ctx.avulsa && p && !p.resolvidoEm && nomes(p) !== nomes(q)) { PENDENCIAS[k] = q; await fbSave('pendencias', k, q); try { renderTbl(CUR); } catch (_e) { /* sem tabela */ } }
  } catch (e) { console.warn('[análise] conferência', e); }
}
async function _anAbrirSetup() {
  var ctx = _anaCtx, s = document.getElementById('nh-ana-setup'), emps = (EMPRESAS || []).map(function (x) { return String(x.nome || ''); }).filter(Boolean);
  if (ctx.emp && emps.indexOf(ctx.emp) < 0) emps.unshift(ctx.emp);
  s.style.display = '';
  s.innerHTML = '<div class="an-setup"><label>Conferir a habilitação com a documentação de<select id="nh-ana-emp" onchange="_anaCtx.emp=this.value;_nhAnaSub();if(_anaCtx.reg)_anMostrar(_anaCtx.reg)"><option value="">nenhuma, só ler o edital</option>' +
    emps.map(function (n) { return '<option value="' + esc0(n).replace(/"/g, '&quot;') + '"' + (n === ctx.emp ? ' selected' : '') + '>' + esc0(n) + '</option>'; }).join('') + '</select></label>' +
    '<div id="nh-ana-files"></div><div class="an-bts"><button class="btn btn-nh" id="nh-ana-rodar" onclick="nhRodarAnaliseCard()">Analisar o edital</button>' +
    '<label class="btn btn-ghost">+ Anexar arquivo<input type="file" accept=".pdf,.docx,.xlsx,.xls,.zip,.txt,.csv,image/*" multiple style="display:none" onchange="nhAnaAddFiles(this)"></label>' +
    (ctx.reg ? '<button class="btn btn-ghost" onclick="_anMostrar(_anaCtx.reg,_anaCtx.reg._de)">Cancelar</button>' : '') + '</div><div id="nh-ana-uso"></div></div>';
  _anPintarUso();
  if (ctx.avulsa || _anaArqs.length) return _anPintarArqs();
  var box = document.getElementById('nh-ana-files'); box.innerHTML = '<div class="an-and"><div class="spin" style="width:16px;height:16px"></div><span>Procurando os arquivos do edital…</span></div>';
  var f = { arqs: [], aviso: '' }; try { f = await _anFontes(ctx.chave); } catch (e) { f.aviso = e.message; }
  if (_anaCtx !== ctx) return;
  _anaArqs = f.arqs.concat(_anaArqs); _anPintarArqs(f.aviso);
}
function _anPintarArqs(aviso) {
  var box = document.getElementById('nh-ana-files'); if (!box) return;
  var tam = function (b) { return b ? ' <small>' + (b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.round(b / 1024) + ' KB') + '</small>' : ''; };
  box.innerHTML = (aviso ? '<div class="an-aviso">' + esc0(aviso.charAt(0).toUpperCase() + aviso.slice(1)) + '. <a href="#" onclick="abrirConfigDrive();return false">Configurar o Drive</a></div>' : '') +
    (_anaArqs.length ? '<div class="an-tit">Arquivos que a IA vai ler</div>' + _anaArqs.map(function (a, i) {
      return '<label class="an-arq"><input type="checkbox"' + (a.usar ? ' checked' : '') + ' onchange="_anaArqs[' + i + '].usar=this.checked"><span>' + esc0(a.nome) + tam(a.tam) + (a.seu ? ' <em>documento da empresa, não precisa</em>' : '') + '</span></label>';
    }).join('') : '<div class="an-aviso">Nenhum arquivo do edital neste processo. Anexe o PDF ou cole a pasta do Drive no card.</div>');
}
function nhAnaAddFiles(input) {
  Promise.all(Array.prototype.slice.call(input.files || []).map(async function (f) { return _anNovoArq({ nome: f.name, tam: f.size, buf: await f.arrayBuffer(), de: 'manual' }); }))
    .then(function (l) { _anaArqs = _anaArqs.concat(l); _anPintarArqs(); });
  input.value = '';
}
function nhImprimirAnaliseCard() {
  var out = document.getElementById('nh-ana-result'); if (!out || !out.querySelector('.ae')) return toast('Rode a análise primeiro', 'err');
  var c = _anaCtx || {}; _nhJanelaImpressao('Análise do edital', 'Empresa: <b>' + esc0(c.emp || '') + '</b> · ' + esc0(document.getElementById('nh-ana-sub').textContent), out.innerHTML);
}

/* ── 10. O botão no card ───────────────────────────────────────────── */
function _anChip(k, irmao) {
  if (_anRodando[k]) return { e: 'espera', t: 'Analisando…', title: _anRodando[k] };
  var eK = /^e-/.test(k) ? k : '', v = ANALISES_VIAB[eK], p = PENDENCIAS[k], f = v && (v.completa || v.tr || (v.contexto && v.contexto.editalAnalisado));
  if (!eK && irmao) { v = ANALISES_VIAB[irmao]; f = v && (v.completa || v.tr); p = p || PENDENCIAS[irmao]; }
  var nota = v && typeof v.nota === 'number' ? ' · ' + v.nota.toFixed(1).replace('.', ',') : '';
  if (f || p) return { e: v && v.risco === 'alto' ? 'mov' : 'feito', t: 'Análise' + nota, title: (v && v.motivo ? v.motivo + ' ' : '') + 'Clique para ver a análise do edital.' };
  return { e: '', t: 'Analisar edital', title: 'Uma leitura só: viabilidade, habilitação, como se disputa e itens' + (nota ? '. Já existe uma nota rápida' + nota : '') };
}
function _anPintarChips(k) {
  document.querySelectorAll('[data-ana-chave="' + k + '"]').forEach(function (b) { var c = _anChip(k, b.getAttribute('data-irmao')); b.setAttribute('data-e', c.e); b.title = c.title; var t = b.querySelector('span'); if (t) t.textContent = c.t; });
}
