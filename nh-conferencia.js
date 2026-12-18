/* ═══ CONFERÊNCIA DO QUE A IA LEU — 18/12/2026 ═══════════════════════════
   Pedido: "a IA tem que ser muito eficaz na documentação e nos itens do TR,
   para não ter erro do nosso lado nem do lado do cliente".

   Prompt bom diminui o erro, mas não prova nada. Aqui é conta, sem IA:
   · cada item é procurado no texto do edital (a quantidade e o preço têm de
     estar na mesma linha da tabela);
   · a lista é comparada com a que o órgão publicou no PNCP;
   · quando duas fontes discordam, vence a que o texto do edital confirma.
     Se nenhuma for confirmada, o sistema não escolhe: pede para conferir.

   Nasceu de editais reais: um trazia o estudo prévio com um preço e o TR com
   outro; outro tinha preço por mês num contrato de 60 meses, sem avisar.
   Arquivo sem tela e sem banco, para poder ser testado sozinho.
   ═══════════════════════════════════════════════════════════════════════ */
(function (raiz) {
  'use strict';
  function norm(x) { return String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function soLetras(x) { return norm(x).replace(/[^a-z0-9%]+/g, ''); }
  function numero(s) {
    if (s.indexOf(',') >= 0) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return parseFloat(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
  }
  function br(v) { return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 4 }); }
  function rs(v) { return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }); }
  function igual(a, b) { return Math.abs(a - b) <= Math.max(0.00005, Math.abs(b) * 0.00001); }
  function ch(v) { return String(Math.round(v * 10000)); }

  /** Prepara o texto uma vez só: números com posição e páginas para busca. */
  function preparar(texto) {
    texto = String(texto || '');
    var re = /\d{1,3}(?:\.\d{3})+(?:,\d{1,4})?|\d+(?:,\d{1,4})?/g, m, nums = [], mapa = {}, linha = 0, p = 0;
    while ((m = re.exec(texto))) {
      while (p < m.index) if (texto.charCodeAt(p++) === 10) linha++;
      var v = numero(m[0]); if (!isFinite(v)) continue;
      var k = ch(v); (mapa[k] = mapa[k] || []).push(nums.length);
      nums.push({ v: v, p: m.index, dec: m[0].indexOf(',') >= 0, l: linha });
    }
    var pags = texto.split(/\n(?=\[pág\. \d)/).map(function (t) { var a = t.match(/^\s*\[pág\. (\d+)\]/); return { n: a ? a[1] : '', t: soLetras(a ? t.slice(a[0].length) : t) }; });
    return { texto: texto, nums: nums, mapa: mapa, pags: pags, vazio: texto.length < 400 };
  }

  /** Quantidade e preço estão juntos no edital? 'par', 'preco' ou ''. */
  function prova(T, q, u) {
    if (!T || T.vazio || !(u > 0)) return '';
    var us = (T.mapa[ch(u)] || []).filter(function (i) { return T.nums[i].dec || u >= 1000; });
    if (!us.length) return '';
    if (!(q > 0)) return 'preco';
    for (var a = 0; a < us.length; a++) for (var d = 1; d <= 4; d++) {
      var x = T.nums[us[a] - d], y = T.nums[us[a] + d], o = T.nums[us[a]];
      if (x && o.p - x.p < 90 && igual(x.v, q)) return 'par';
      if (d <= 2 && y && y.p - o.p < 40 && igual(y.v, q)) return 'par';
    }
    return 'preco';
  }
  /** Só a quantidade, para edital sem preço: perto do começo da descrição. */
  function provaQtd(T, q, desc) {
    if (!T || T.vazio || !(q > 0)) return false;
    var ini = norm(desc).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join('[^a-z0-9]+');
    if (ini.length < 5) return false;
    var t = T.min || (T.min = norm(T.texto)), re = new RegExp(ini, 'g'), m, n = 0;
    var fs = (T.mapa[ch(q)] || []);
    while ((m = re.exec(t)) && n++ < 40) if (fs.some(function (i) { var d = T.nums[i].p - m.index; return d > -80 && d < 1600; })) return true;
    return false;
  }

  /** Quantas linhas "quantidade × unitário = total" existem no texto. */
  function contas(T) {
    if (!T || T.vazio) return 0;
    var ult = -1, n = 0, N = T.nums;
    for (var a = 0; a < N.length; a++) {
      var q = N[a]; if (!(q.v > 0) || q.l === ult) continue;
      var achou = false;
      for (var b = a + 1; b < a + 4 && b < N.length && !achou; b++) for (var c = b + 1; c < b + 3 && c < N.length; c++) {
        var u = N[b], t = N[c]; if (t.p - q.p > 160 || !u.dec || !t.dec || !(u.v > 0) || q.v === 1) continue;
        if (Math.abs(q.v * u.v - t.v) <= Math.max(0.011, q.v * 0.0051)) { achou = true; break; }
      }
      if (achou) { n++; ult = q.l; }
    }
    return n;
  }

  /** A frase que a IA citou existe? Devolve {ok, pag} (pag = a página certa). */
  function frase(T, trecho) {
    var t = soLetras(trecho); if (!T || T.vazio || t.length < 18) return { ok: false, pag: '' };
    var P = T.pags, i, n;
    for (i = 0; i < P.length; i++) if (P[i].t.indexOf(t) >= 0) return { ok: true, pag: P[i].n };
    for (i = 0; i + 1 < P.length; i++) if ((P[i].t.slice(-t.length) + P[i + 1].t.slice(0, t.length)).indexOf(t) >= 0) return { ok: true, pag: P[i].n };
    /* Palavra trocada ou tabela no meio: 3 de cada 4 pedaços, na mesma página. */
    var ped = []; for (i = 0; i + 14 <= t.length; i += 14) ped.push(t.substr(i, 14));
    if (ped.length < 2) return { ok: false, pag: '' };
    for (i = 0; i < P.length; i++) { n = ped.filter(function (x) { return P[i].t.indexOf(x) >= 0; }).length; if (n / ped.length >= 0.75) return { ok: true, pag: P[i].n }; }
    return { ok: false, pag: '' };
  }

  var VAZIAS = { para: 1, com: 1, tipo: 1, por: 1, dos: 1, das: 1, que: 1, uma: 1, unidade: 1 };
  function palavras(d) { var o = {}; norm(d).replace(/[^a-z0-9]+/g, ' ').split(' ').forEach(function (w) { if (w.length > 2 && !VAZIAS[w]) o[w.slice(0, 7)] = 1; }); return Object.keys(o).slice(0, 25); }
  function parecido(a, b) { var A = palavras(a), B = palavras(b); if (!A.length || !B.length) return 0; return A.filter(function (w) { return B.indexOf(w) >= 0; }).length / Math.min(A.length, B.length); }

  /** Liga cada item da lista ao do PNCP. Devolve [índice do PNCP ou -1]. */
  function casar(l, pn) {
    var usado = {}, out = [];
    l.forEach(function (it, i) {
      var mel = -1, nota = 0;
      pn.forEach(function (p, j) {
        if (usado[j]) return;
        var s = parecido(it.desc, p.desc) * 3 + (String(p.n) === String(it.n) ? 1.2 : 0) + (i === j && l.length === pn.length ? 0.6 : 0) +
          (it.qtd > 0 && igual(it.qtd, p.qtd) ? 0.8 : 0) + (it.vunit > 0 && igual(it.vunit, p.vunit) ? 1.2 : 0);
        if (s > nota) { nota = s; mel = j; }
      });
      if (nota < 1.7) mel = -1; else usado[mel] = 1;
      out.push(mel);
    });
    return out;
  }

  var MESES = [6, 12, 18, 20, 24, 30, 36, 48, 60, 120];
  function rotulo(i, x) { return 'Item ' + (i.n != null && i.n !== '' ? i.n : x + 1); }
  function lista(a, n) { return a.slice(0, n).join(', ') + (a.length > n ? ' e mais ' + (a.length - n) : ''); }

  /** Confere uma lista de itens.
   *  o: {T, completo, pncp:[{n,desc,unid,qtd,vunit,total}], total (R$ do edital), declarados}
   *  Devolve {itens, st:'ok'|'conferir'|'trava', resumo, motivos, notas, linhas, pontos} */
  /* O PNCP às vezes publica só o total de cada lote. Procura, em qualquer
     ordem, o trecho seguido de linhas que soma cada total. Tudo encaixou: a
     tabela está provada. Só um lote não encaixou: o erro está nas linhas que
     sobraram. {ok, sobra:[linhas], lote, soma} */
  function porLote(l, pn) {
    var nada = { ok: false, sobra: [] };
    if (!pn.length || pn.length >= l.length) return nada;
    var v = l.map(function (i) { return Math.round((i.qtd || 0) * (i.vunit || 0) * 100) / 100; }), uso = {}, falta = [];
    pn.forEach(function (p) {
      var alvo = p.total || p.qtd * p.vunit, achou = false;
      if (!(alvo > 0)) { falta.push(p); return; }
      for (var a = 0; a < v.length && !achou; a++) for (var b = a, s = 0; b < v.length && !uso[b] && v[b] > 0; b++) {
        s += v[b];
        if (Math.abs(s - alvo) <= 0.05 + (b - a + 1) * 0.01) { for (var c = a; c <= b; c++) uso[c] = 1; achou = true; break; }
        if (s > alvo + 1) break;
      }
      if (!achou) falta.push(p);
    });
    var sobra = l.map(function (_x, k) { return k; }).filter(function (k) { return !uso[k]; });
    if (!falta.length && !sobra.length) return { ok: true, sobra: [] };
    if (pn.length > 2 && falta.length === 1 && falta[0].total > 0 && sobra.length && sobra.length < l.length * 0.5) return { ok: false, sobra: sobra, lote: falta[0], soma: sobra.reduce(function (s, k) { return s + v[k]; }, 0) };
    return nada;
  }
  function conferir(bruta, o) {
    o = o || {};
    var T = o.T, pn = (o.pncp || []).slice(), motivos = [], notas = [], linhas = {}, graves = 0, prov = 0, noTx = 0, vistos = {}, dup = 0;
    var temTexto = !!(T && !T.vazio);
    /* A mesma tabela lida duas vezes (edital e TR). */
    var l = (bruta || []).filter(function (i) { var k = [i.n, soLetras(i.desc).slice(0, 60), i.qtd, i.vunit].join('|'); if (vistos[k]) { dup++; return false; } vistos[k] = 1; return true; }).map(function (i) { return Object.assign({}, i); });
    if (dup) notas.push(dup + (dup > 1 ? ' linhas repetidas foram tiradas' : ' linha repetida foi tirada'));
    if (!l.length) return { itens: [], st: 'trava', resumo: 'sem itens', motivos: ['nenhum item lido'], notas: [], linhas: {}, pontos: 0 };
    var marca = function (x, t, g) { linhas[x] = linhas[x] ? linhas[x] + '; ' + t : t; if (g) graves++; };

    /* Numeração com buraco: item perdido no meio da tabela. */
    var ns = l.map(function (i) { return /^\d+$/.test(String(i.n)) ? +i.n : 0; }), max = Math.max.apply(null, ns), falt = [];
    if (ns.every(function (n) { return n > 0; }) && Math.min.apply(null, ns) === 1 && max <= l.length * 1.6 + 2) for (var n = 1; n <= max; n++) if (ns.indexOf(n) < 0) falt.push(n);

    var lotes = pn.length && pn.every(function (p) { return /^\W*(lote|grupo)\b/i.test(p.desc || ''); }) && pn.length < l.length;
    var lot = porLote(l, pn), somaLote = lot.ok, usaPn = pn.length && !lotes && !somaLote && pn.length >= l.length * 0.5, liga = usaPn ? casar(l, pn) : [], corr = 0, semPar = [], meses = {};
    var unico = l.length === 1 && pn.length === 1;
    if (unico) liga = [0];

    l.forEach(function (i, x) {
      var p = liga.length && liga[x] >= 0 ? pn[liga[x]] : null, pa = prova(T, i.qtd, i.vunit), ok = pa === 'par' || somaLote;
      if (p) {
        var dq = p.qtd > 0 && !igual(i.qtd, p.qtd), du = p.vunit > 0 && !igual(i.vunit, p.vunit) && Math.abs(i.vunit - p.vunit) > 0.0051;
        if (!dq && !du) ok = true;
        else {
          var pp = prova(T, p.qtd, p.vunit), dif = [dq ? 'quantidade ' + br(i.qtd) + ' na leitura e ' + br(p.qtd) + ' no PNCP' : '', du ? 'valor ' + rs(i.vunit) + ' na leitura e ' + rs(p.vunit) + ' no PNCP' : ''].filter(Boolean).join(', ');
          var vaziaIA = (dq && !(i.qtd > 0) || !dq) && (du && !(i.vunit > 0) || !du);
          if (vaziaIA || (pp === 'par' && !ok)) { if (dq) i.qtd = p.qtd; if (du) i.vunit = p.vunit; corr++; ok = true; }
          else if (ok && pp !== 'par') notas.push(rotulo(i, x) + ': ' + dif + '. Ficou o do edital');
          else { ok = false; marca(x, dif + ': veja no edital qual vale', true); }
        }
        /* Preço por mês num contrato de vários meses. */
        var tot = p.total > 0 && i.qtd > 0 && i.vunit > 0 ? p.total / (i.qtd * i.vunit) : 0, mm = MESES.filter(function (z) { return Math.abs(tot - z) < 0.01; })[0];
        if (mm && !/m[eê]s|mensal|di[aá]ria/i.test(i.unid)) { meses[mm] = (meses[mm] || 0) + 1; i.meses = mm; }
      } else if (usaPn) semPar.push(x);
      if (!ok && !p) {
        if (!(i.qtd > 0)) marca(x, 'sem quantidade', true);
        else if (i.vunit > 0 && temTexto && o.completo) marca(x, pa === 'preco' ? 'o valor existe no edital, mas não ao lado desta quantidade' : 'este valor não foi achado no texto do edital', pa !== 'preco');
        else if (!(i.vunit > 0) && temTexto && provaQtd(T, i.qtd, i.desc)) ok = true;
      }
      if (ok) { prov++; if (prova(T, i.qtd, i.vunit) === 'par' || (!(i.vunit > 0) && provaQtd(T, i.qtd, i.desc))) noTx++; }
    });
    if (corr) notas.push(corr + (corr > 1 ? ' itens tiveram' : ' item teve') + ' quantidade ou valor acertado pelo PNCP');
    Object.keys(meses).forEach(function (k) { notas.push('o valor é por mês, e o contrato é de ' + k + ' meses (' + meses[k] + (meses[k] > 1 ? ' itens' : ' item') + ')'); });

    /* Quantidade de itens. */
    var faltaPn = usaPn ? pn.filter(function (_p, j) { return liga.indexOf(j) < 0; }) : [], nc = temTexto ? contas(T) : 0, trava = false;
    if (usaPn && pn.length > l.length) { trava = true; motivos.push('o PNCP tem ' + pn.length + ' itens e a lista tem ' + l.length + '. Falta: ' + lista(faltaPn.map(function (p) { return String(p.desc).slice(0, 45); }), 3)); }
    else if (falt.length && !(usaPn && pn.length === l.length)) { trava = true; motivos.push((falt.length > 1 ? 'a numeração pula os itens ' : 'a numeração pula o item ') + lista(falt, 8)); }
    else if (o.declarados > l.length * 1.05) { trava = true; motivos.push('o edital tem ' + o.declarados + ' itens e a lista tem ' + l.length); }
    else if (l.length <= 2 && nc >= 5 && !(pn.length === l.length && !/^\W*(lote|grupo)\b/i.test(pn[0].desc || ''))) { trava = true; motivos.push('a tabela parece ter ' + nc + ' linhas e a lista tem ' + l.length + ': pode ser um lote lido como item único'); }
    if (semPar.length && semPar.length <= l.length * 0.5) semPar.forEach(function (x) { if (!linhas[x] && prova(T, l[x].qtd, l[x].vunit) !== 'par') marca(x, 'não achei este item no PNCP', false); });

    if (lot.lote) {
      var dl = Math.round((lot.soma - lot.lote.total) * 100) / 100;
      motivos.push('um lote não fecha: as linhas marcadas somam ' + rs(Math.round(lot.soma * 100) / 100) + ' e o PNCP publicou ' + rs(lot.lote.total));
      lot.sobra.forEach(function (k) {
        var tt = Math.round(l[k].qtd * l[k].vunit * 100) / 100, q = (tt - dl) / l[k].vunit;
        marca(k, dl > 0 && q > 0 && Math.abs(q - Math.round(q)) < 0.001 && Math.abs(q / l[k].qtd - 0.5) < 0.001 ? 'a conta do edital não fecha aqui: o total do lote considera ' + br(Math.round(q)) + ', metade desta quantidade' : 'faz parte do lote que não fecha com o PNCP', false);
      });
    }

    /* Soma × total do edital. */
    var soma = l.reduce(function (s, i) { return s + (i.qtd || 0) * (i.vunit || 0) * (i.meses || 1); }, 0), fecha = false;
    /* Prova é bater em centavos; perto disso não acusa, mas também não prova. */
    var tPn = pn.reduce(function (s, p) { return s + (p.total || 0); }, 0), total = o.total > 0 ? o.total : tPn, folga = 0.05 + l.length * 0.01;
    if (total > 0 && soma > 0) {
      var r = total / soma, perto = Math.abs(r - 1) < 0.005;
      fecha = Math.abs(total - soma) <= folga || tPn > 0 && Math.abs(tPn - soma) <= folga;
      var mt = MESES.filter(function (z) { return Math.abs(total - soma * z) <= folga * z; })[0];
      if (!fecha && mt) { fecha = true; notas.push('os valores são por mês: a soma × ' + mt + ' dá o total do edital'); l.forEach(function (i) { if (!/m[eê]s|mensal|di[aá]ria/i.test(i.unid)) i.meses = mt; }); }
      if (!fecha && !lot.lote && (!perto || tPn > 0 && prov === l.length && Math.abs(r - 1) > 0.0005) && (prov < l.length || tPn > 0 && Math.abs(total - tPn) <= folga)) motivos.push('a soma dos itens dá ' + rs(Math.round(soma * 100) / 100) + ' e ' + (o.total > 0 ? 'o edital fala em ' : 'o PNCP publicou ') + rs(total));
    }
    l.forEach(function (i) { if (i.meses) i.unid = (String(i.unid || 'un').slice(0, 13) + '/mês'); });
    if (graves) { motivos.unshift(graves + (graves > 1 ? ' itens com diferença que o edital não resolveu' : ' item com diferença que o edital não resolveu')); if (graves > Math.max(0, l.length * 0.02) && !fecha) trava = true; }
    var st = trava ? 'trava' : motivos.length || Object.keys(linhas).length ? 'conferir' : 'ok';
    /* Sem nenhuma segunda fonte ninguém pode dizer que está conferido. */
    var fontes = [usaPn || unico ? 'PNCP' : '', somaLote ? 'o total de cada lote no PNCP' : '', noTx >= l.length * 0.5 ? 'texto do edital' : '', fecha ? 'soma total' : ''].filter(Boolean);
    if (st === 'ok' && (!fontes.length || prov < l.length * 0.9 && !fecha)) { st = 'conferir'; motivos.push(temTexto ? 'só ' + prov + ' de ' + l.length + ' itens foram achados no texto' : 'não havia outra fonte para comparar'); }
    var ref = Math.max(usaPn ? pn.length : 0, o.declarados || 0, l.length);
    return {
      itens: l, st: st, resumo: st === 'ok' ? l.length + (l.length > 1 ? ' itens conferidos' : ' item conferido') + ' com ' + fontes.join(' e ') : prov + ' de ' + l.length + ' itens confirmados',
      motivos: motivos.slice(0, 5), notas: notas.slice(0, 8), linhas: linhas, provados: prov, fontes: fontes,
      pontos: l.length / ref * 100 + prov / l.length * 40 - (trava ? 30 : 0) - Object.keys(linhas).length / l.length * 20
    };
  }

  /* ── Os ramos das empresas da NH ─────────────────────────────────────
     Pedido: "ajusta conforme o ramo das minhas empresas". Quem decide o
     ramo é o OBJETO do edital, não o nome da empresa: assim empresa nova
     já entra atendida. `doc` e `preco` viram orientação para a IA procurar;
     nada daqui é dado como exigência sem estar escrito no edital. */
  var APARELHO = 'medic[oa]|hospital|saude|odonto|laborator|biomed|clinic|tomograf|mamograf|ressonancia|raio[ -]?x|radiolog|radiograf|ultrass?om|ultrassonograf|ecograf|endoscop|laparoscop|video ?cirurg|torre de video|arco cirurgic|monitor(es)? (multi|de sinais)|ventilador|respirador|anestesi|desfibrilador|cardiovers|autoclave|foco cirurg|mesa cirurg|bisturi|eletrocirurg|bomba (de )?infus|incubadora|berco aquecido|fototerapia|hemodialise|osmose|termodesinfec|lavadora ultrass|cama|maca|oximetr|eletrocardiogr|microscop|centrifuga|dosimetr|concentrador|cpap|bipap|endoscopi|scanner intraoral|imagem|hemodinam|craniotom|uroanalise|contraste|cirurgic|\\becg\\b|equipamentos d[oe] l|magnamed|siemens|philips|drager|\\bge\\b|\\bemh\\b';
  var RAMOS = [
    { id: 'eng_clinica', nome: 'Engenharia clínica e manutenção de equipamentos médico-hospitalares', re: new RegExp('engenharia (clinica|hospitalar|biomedica)|dosimetr|protecao radiologica|controle de qualidade[^.]{0,60}radiolog|(manut|calibr|conserto|reparo|recupera)[^]{0,220}(' + APARELHO + ')'),
      doc: 'registro da empresa e do engenheiro no CREA; responsável técnico (engenheiro clínico, biomédico, eletricista ou mecânico) e como provar o vínculo; CAT e ART; atestado de engenharia clínica com número ou tipo de equipamentos, leitos ou hospitais; certificados de calibração rastreáveis (RBC/Inmetro) dos analisadores e padrões; treinamento ou autorização de fabricante; CNEN quando há raio-x; licença sanitária; visita técnica',
      preco: 'peças e acessórios: estão no preço, têm teto ou são reembolsadas (item de valor fixo não entra na disputa)? Equipe residente, jornada e plantão; quantos equipamentos; calibração e teste de segurança elétrica por ano; equipamento reserva; prazo de atendimento; preço por mês, por equipamento ou por hora técnica' },
    { id: 'locacao_hosp', nome: 'Locação de equipamentos médico-hospitalares', re: new RegExp('(locacao|aluguel|comodato)[^]{0,200}(' + APARELHO + '|equipamentos? para atender)'),
      doc: 'registro ou cadastro do equipamento na ANVISA; AFE da empresa na ANVISA; licença sanitária; catálogo, ficha técnica ou manual do modelo ofertado; CREA e responsável técnico pela manutenção; atestado de locação com tipo e quantidade de equipamentos',
      preco: 'valor por mês ou pelo contrato todo, e quantos meses; manutenção, peças, acessórios e insumos por conta de quem; equipamento reserva e prazo de troca; entrega, instalação e treinamento; equipamento novo ou ano mínimo; marca e modelo na proposta' },
    { id: 'gases', nome: 'Gases medicinais', re: /gas(es)? medicina|oxigenio|ar comprimido medicinal|vacuo clinico|oxido nitroso|usina (concentradora|geradora|de oxigenio)|cilindros?/,
      doc: 'AFE da ANVISA para gases medicinais (fabricar, envasar ou distribuir: confira a atividade exigida); licença sanitária; responsável técnico (CRF, CRQ ou CREA, conforme o edital); registro ou notificação do gás; licença ambiental e cadastro no IBAMA; corpo de bombeiros; transporte de produtos perigosos (ANTT, motorista habilitado); laudo de pureza; teste hidrostático dos cilindros; contrato com a envasadora, se a empresa só distribui',
      preco: 'a unidade é o ponto que mais derruba proposta: m³, kg, recarga ou cilindro, e de qual capacidade (1, 3, 7 ou 10 m³); cilindros em comodato e quantos; frequência e locais de entrega; urgência 24 h; rede, central e usina reserva inclusas ou não; locação de usina é preço por mês' },
    { id: 'lavanderia', nome: 'Lavanderia hospitalar', re: /lavanderia|higienizacao (de )?(roupas|enxova)|processamento de (roupas|enxova)|enxova(l|is) hospitalar/,
      doc: 'licença sanitária da lavanderia; licença ambiental (efluentes); corpo de bombeiros; responsável técnico; licença sanitária dos veículos; atestado de lavanderia hospitalar em kg por mês; barreira sanitária entre área suja e limpa; produtos com registro na ANVISA; visita ou vistoria às instalações; distância máxima da unidade',
      preco: 'kg de roupa SUJA ou LIMPA (muda o preço); kg por mês e por ano; enxoval próprio, alugado ou em comodato e quantas mudas; reposição por evasão; coletas por dia, inclusive fim de semana; mão de obra dentro do hospital; rastreamento por chip; balanças, carrinhos e hampers' },
    { id: 'esterilizacao', nome: 'Esterilização e CME', re: /esteriliza[cç]|central de material|\bcme\b|oxido de etileno|reprocessamento de (materia|artigo|produto)/,
      doc: 'licença sanitária e AFE da ANVISA para a atividade; responsável técnico (enfermagem ou farmácia) com registro no conselho; qualificação e validação dos equipamentos; indicadores biológicos e químicos; CREA quando há manutenção de autoclave; atestado de esterilização com volume',
      preco: 'preço por ciclo, por caixa, por pacote, por litro de câmara ou por mês; insumos e indicadores inclusos; coleta e entrega; prazo de devolução; equipe no local; equipamento reserva' },
    { id: 'climatizacao', nome: 'Climatização e refrigeração', re: /ar(es)?[ -]condicionado|climatiza|refrigera|\bpmoc\b|\bhvac\b|\bchillers?\b|\bvrf\b|camaras? fria|splits?\b|controle de temperatura|temperatura e umidade/,
      doc: 'registro no CREA ou no CFT/CRT; engenheiro mecânico ou técnico em refrigeração como responsável técnico e o vínculo; CAT e ART; PMOC (Lei 13.589/2018); atestado com quantidade de aparelhos, BTU ou TR; NR-10 e NR-35 da equipe; cadastro no IBAMA; visita técnica',
      preco: 'peças e gás refrigerante inclusos, com teto ou por desconto sobre tabela (aí o lance é em %); preço por aparelho, por visita, por BTU ou por mês; quantas visitas por ano; instalação e desinstalação com tubulação por metro; trabalho em altura; análise da qualidade do ar' },
    { id: 'projetos', nome: 'Projetos, fiscalização e consultoria de engenharia e arquitetura', re: /(elabora|desenvolv|contrata)[^.]{0,120}projetos? (basic|executiv|arquitet|de arquitet|de engenh|eletric|estrutur|complement|hidro)|fiscaliza[cç]ao de obra|supervis[aã]o de obra|gerenciamento de obra|servicos? (tecnicos? )?(especializados? )?de (engenharia consultiva|arquitetura)|projetos? (tecnic|cadastr)|levantamento (cadastr|topograf)|estudos tecnicos|assessoria tecnica[^.]{0,60}(obras|engenharia)|engenharia de seguranca|medicina do trabalho|empresa[^.]{0,60}em (engenharia|arquitetura)|laudos? tecnic|ltcat|ppci|spda|avaliacao de imove/,
      doc: 'registro da empresa e de cada profissional no CREA ou CAU; equipe técnica mínima por disciplina e como provar o vínculo; CAT por parcela de maior relevância, com a quantidade mínima (m², kVA, km); atestado operacional; ART ou RRT; certificação em BIM; proposta técnica, quando o julgamento é técnica e preço',
      preco: 'preço global, por m², por prancha ou por hora técnica; desconto sobre SINAPI/SICRO/SEINFRA; BDI e encargos na planilha; em obra e serviço de engenharia, proposta abaixo de 75% do orçado é inexequível e abaixo de 85% pede garantia extra (Lei 14.133, art. 59); levantamento de campo, sondagem, viagens e aprovação em órgãos' },
    { id: 'informatica', nome: 'Equipamentos e serviços de informática', re: /informatica|microcomputador|computador|notebook|impressora|\bservidor(es)? de (rede|dados)|monitor(es)? de video|\bsoftware|licencas? de uso|outsourcing de impressao|videomonitoramento|\bcftv\b/,
      doc: 'catálogo ou ficha técnica do modelo ofertado, com part number; declaração ou carta do fabricante (garantia, revenda autorizada); certificações exigidas (Anatel, Inmetro, EPEAT, Energy Star, TPM, Windows); atestado de fornecimento com quantidade; balanço e índices; amostra ou prova de conceito',
      preco: 'configuração mínima item a item (processador, memória, SSD, tela) e o que é superior aceito; garantia on-site e por quantos meses; licença inclusa; frete e prazo de entrega em cada local; equipamento novo e em linha de fabricação; cota de ME/EPP' },
    { id: 'viagens', nome: 'Agência de viagens e passagens', re: /passage(m|ns)|agencia(mento)? de viage|hospedage/,
      doc: 'Cadastur; registro IATA ou declaração de companhia aérea ou consolidadora; sistema de autoagendamento; garantia de proposta ou de contrato; atestado de emissão de passagens com volume',
      preco: 'o lance quase nunca é o valor da passagem: é taxa por bilhete, desconto em % ou taxa negativa, e a passagem em si é só repassada; confira se aceita taxa zero ou negativa e o prazo de reembolso' }
  ];
  /** Ramos do edital, do mais citado para o menos (no máximo 2). */
  function ramos(objeto, texto) {
    var o = norm(objeto).replace(/\s+/g, ' '), t = norm(String(texto || '').slice(0, 9000)).replace(/\s+/g, ' ');
    var l = RAMOS.map(function (r) { return { r: r, n: (r.re.test(o) ? 10 : 0) + Math.min(4, (t.match(new RegExp(r.re.source, 'g')) || []).length) }; }).filter(function (x) { return x.n >= 10 || (o.length < 25 && x.n >= 2); });
    var pos = function (x) { var p = o.search(x.r.re); return p < 0 ? 1e6 : p; };
    return l.sort(function (a, b) { return (b.n >= 10) - (a.n >= 10) || pos(a) - pos(b) || b.n - a.n; }).slice(0, 2).map(function (x) { return x.r; });
  }

  /* Exigências que, quando aparecem no texto e não estão na análise, a
     segunda leitura tem de explicar. */
  var PISTAS = [
    ['Registro no CREA', /\bcrea\b/], ['Registro no CAU', /\bcau\b/], ['Registro no CFT/CRT', /\bcft\b|tecnicos industriais/], ['Registro no CRA', /\bcra\b|conselho regional de administracao/], ['Registro no CRQ', /\bcrq\b|conselho regional de quimica/], ['Registro no CRF', /conselho regional de farmacia|\bcrf[ -\/][a-z]{2}\b/], ['Registro no COREN', /\bcoren\b/],
    ['AFE da ANVISA', /\bafe\b|autorizacao de funcionamento[^.]{0,90}(anvisa|vigilancia sanitaria)/, /\bafe\b|autorizacao de funcionamento|anvisa/], ['Registro do produto na ANVISA', /registro (do produto |dos produtos |do equipamento )?(na|no|junto a|perante a|da) ?(anvisa|ministerio da saude)/], ['Licença sanitária', /licenca sanitaria|alvara sanitario|licenca (de funcionamento )?d[ae] vigilancia/, /sanitari|vigilancia/], ['Licença ambiental', /licenca ambiental|licenca de operacao/], ['Cadastro no IBAMA', /\bibama\b/], ['Corpo de bombeiros', /corpo de bombeiros|\bavcb\b/], ['Alvará de funcionamento', /alvara de (localizacao|funcionamento)/],
    ['CAT (acervo técnico)', /acervo tecnico/, /acervo|\bcat\b/], ['Responsável técnico e vínculo', /responsavel tecnico|vinculo (profissional|empregaticio)/, /responsave(l|is) tecnic|responsabilidade tecnica|vinculo/], ['Equipe técnica mínima', /equipe tecnica minima|quadro tecnico/, /equipe|quadro|profissiona/], ['Visita técnica', /visita tecnica|vistoria (previa|tecnica)|declaracao de vistoria/], ['Amostra, catálogo ou ficha técnica', /\bamostras?\b|\bcatalogos?\b|ficha tecnica|\bfolders?\b|prospecto/],
    ['Garantia de proposta', /garantia (de|da) proposta/], ['Capital social ou patrimônio líquido mínimo', /(capital social|patrimonio liquido) minimo|patrimonio liquido (de |nao inferior|igual ou superior|correspondente)/, /capital|patrimonio liquido/], ['Índices contábeis', /liquidez (geral|corrente)|solvencia geral/, /indices?|liquidez/], ['Balanço patrimonial', /balanco patrimonial/, /balanco|demonstrac/], ['Certidão de falência', /falencia/],
    ['Certidão simplificada da Junta', /certidao simplificada/], ['Consulta de idoneidade (TCU, CEIS, CNEP)', /\bceis\b|\bcnep\b|inidone/], ['CNES', /\bcnes\b/], ['CNEN', /\bcnen\b|radioprotecao/], ['ANTT', /\bantt\b/], ['Cadastur', /cadastur/], ['Certificado de calibração', /certificados? de calibracao|\brbc\b/], ['Autorização ou treinamento do fabricante', /(carta|declaracao|autorizacao|treinamento|certificado)[^.\n]{0,40}(do |de |pelo )fabricante/], ['Certificação ISO ou ABNT', /\biso ?\d{4}|certificacao iso/], ['Planilha de custos e convenção coletiva', /convencao coletiva|planilha de custos e formacao/], ['PMOC', /\bpmoc\b/], ['Licença dos veículos ou produtos perigosos', /produtos perigosos|licenca (sanitaria )?dos veiculos/]
  ];
  /** O que o texto cita e a análise não explica. [{nome, pags:['3','9']}] */
  function pistas(T, an) {
    if (!T || T.vazio) return [];
    var j = norm(['habilitacao', 'participacao', 'disputa', 'garantias', 'execucao', 'prazos', 'riscos'].map(function (k) { return (an && an[k] || []).map(function (h) { return [h.doc, h.exigencia, h.nome, h.detalhe, h.titulo, h.explicacao, h.descricao].join(' '); }).join('\n'); }).join('\n')).replace(/[ \t]+/g, ' ');
    var ps = T.texto.split(/\n(?=\[pág\. \d)/).map(function (t) { var a = t.match(/^\s*\[pág\. (\d+)\]/); return { n: a ? a[1] : '', t: norm(t).replace(/\s+/g, ' ') }; });
    return PISTAS.filter(function (p) { return !(p[2] || p[1]).test(j); }).map(function (p) { return { nome: p[0], pags: ps.filter(function (x) { return p[1].test(x.t); }).map(function (x) { return x.n; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, 5) }; }).filter(function (x) { return x.pags.length; });
  }

  /** O que vai para o banco, junto da lista. */
  function paraDoc(c) { return { st: c.st, trava: c.st === 'trava', ok: false, resumo: c.resumo, motivos: c.motivos, notas: c.notas, linhas: c.linhas, em: Date.now() }; }

  raiz.NHConf = { preparar: preparar, prova: prova, provaQtd: provaQtd, contas: contas, frase: frase, casar: casar, parecido: parecido, conferir: conferir, paraDoc: paraDoc, ramos: ramos, pistas: pistas };
  if (typeof module !== 'undefined' && module.exports) module.exports = raiz.NHConf;
})(typeof window !== 'undefined' ? window : globalThis);
