/* ═══ COMO SE DISPUTA E COMO SE PRECIFICA — 17/12/2026 ═══════════════════
   Pedido do dono: "a IA lesse o edital ou TR, entendesse a forma de
   disputar e criasse os campos para colocar os preços da forma correta, e
   não nada engessado". Nasceu de um pregão de passagens aéreas disputado
   por percentual, em que a planilha pedia valor mínimo em R$.

   Este arquivo é a MESMA conta nos três lugares (Gestão, Viabilidade e
   Central de Lances). Antes ela era copiada em cada tela.

   ── O que a IA grava em itens_edital/<e-id>.forma ──────────────────────
   {criterio, titulo, explicacao, por, trecho, pagina, conferir, motivo,
    fixos:['2'],                 itens que não entram na disputa
    campos:[{id, rotulo, un:'R$'|'%'|'num'|'texto', papel:'lance'|'info',
             melhor:'menor'|'maior'|'', negativo, base, sobreEstimado,
             ajuda, itens:['1','3']   vazio = todos}]}
   `formaNH` é a versão conferida/ajustada pela equipe: sempre vence a IA.

   ── Onde fica a resposta ───────────────────────────────────────────────
   · campo 'valor' (R$ por unidade, vence o menor) → resposta.valores[ix],
     o lugar de sempre, que o robô de lances lê;
   · qualquer outro campo → resposta.campos[ix][idDoCampo].
   ⚠️ Percentual NUNCA vai para resposta.valores: o robô leria 5% como
   R$ 5,00. É a trava mais importante deste arquivo.
   ═══════════════════════════════════════════════════════════════════════ */
(function (raiz) {
  'use strict';

  function semAc(x) { return String(x == null ? '' : x).normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function alto(x) { return semAc(x).toUpperCase().replace(/\s+/g, ' ').trim(); }
  function txt(x, n) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n || 200); }

  /* Credenciamento (Lei 14.133/2021, art. 79): sem lance, o preço é o do
     edital; o cliente só marca os itens. */
  function ehAdesao(modo, modalidade, disputa, titulo, objeto) {
    if (modo === 'adesao') return true;
    if (modo === 'preco') return false;
    var m = alto(modalidade), o = alto(objeto);
    if (/ABERTO|FECHADO|LANCE/.test(alto(disputa))) return false;
    if (m) return /CREDENCIAMENTO/.test(m) || (/INEXIG/.test(m) && /^\W*CREDENCIAMENTO/.test(o));
    return /CREDENCIAMENTO/.test(alto(titulo)) || /^\W*CREDENCIAMENTO/.test(o);
  }

  /* Objetos que quase sempre são disputados por percentual ou por oferta.
     Enquanto ninguém (IA ou equipe) disse como é, a planilha não aceita
     preço: preço no formato errado é pior do que preço nenhum. */
  var SUSPEITOS = [
    [/PASSAGE(M|NS) (AERE|TERRESTR|RODOVI|FLUVI|MARITIM)|AGENCIA(MENTO)? DE VIAGE|AGENCIAMENTO/, 'passagens e agenciamento costumam ser disputados por taxa ou desconto'],
    [/TAXA DE ADMINISTRA|TAXA ADMINISTRATIVA/, 'o objeto fala em taxa de administração'],
    [/VALE[ -]?(ALIMENTA|REFEI|COMBUST|TRANSPORT)|CART(AO|OES) (MAGNETIC|ELETRONIC|COMBUST|ALIMENTA|REFEI|CORPORATIV|BENEFIC)|AUXILIO[ -](ALIMENTA|REFEI)/, 'cartão e vale costumam ser disputados por taxa de administração'],
    [/(GERENCIAMENTO|GESTAO|ADMINISTRACAO) (INFORMATIZAD[AO] )?(D[AEO]S? )?(FROTA|ABASTECIMENTO|COMBUSTIV|MANUTENCAO|VEICUL)/, 'gestão de frota e combustível costuma ser disputada por taxa'],
    [/MAIOR (PERCENTUAL DE )?DESCONTO|PERCENTUAL (DE|MINIMO|MAXIMO|SOBRE)|DESCONTO (PERCENTUAL|SOBRE|LINEAR)|TABELA (SINAPI|SICRO|AUDATEX|CILIA|ABCFARMA|CMED|BRASINDICE|SIMPRO|FIPE|ANP|MOLICAR)/, 'o objeto fala em percentual ou tabela de referência'],
    [/MAIOR (LANCE|OFERTA)|CONCESSAO (ONEROSA|DE USO)|PERMISSAO DE USO|ALIENACAO|LEILAO|CESSAO ONEROSA|LEILOEIR|FOLHA DE PAGAMENTO/, 'pode ser disputa por maior oferta'],
    [/AGENTE DE INTEGRACAO|ADMINISTRACAO DE ESTAGI|INTERMEDIACAO|CORRETAGEM|AGENCIA DE PUBLICIDADE/, 'costuma ser disputado por taxa ou desconto']
  ];
  function suspeita(titulo, objeto) {
    var t = alto(String(titulo || '') + ' ' + String(objeto || ''));
    for (var i = 0; i < SUSPEITOS.length; i++) if (SUSPEITOS[i][0].test(t)) return SUSPEITOS[i][1];
    return '';
  }

  var CAMPO_VALOR = { id: 'valor', rotulo: 'Meu valor mínimo', un: 'R$', papel: 'lance', melhor: 'menor', negativo: false, base: '', sobreEstimado: true, ajuda: 'O menor valor por unidade que você aceita.', itens: [] };
  function padrao() {
    return { criterio: 'menor_preco', titulo: 'Menor preço', explicacao: '', por: 'item', trecho: '', pagina: '', conferir: false, motivo: '', fixos: [], campos: [Object.assign({}, CAMPO_VALOR)] };
  }

  var CRITERIOS = ['menor_preco', 'maior_desconto', 'menor_taxa', 'maior_oferta', 'tecnica_preco', 'outro'];
  var NOME_CRITERIO = { menor_preco: 'Menor preço', maior_desconto: 'Maior desconto (%)', menor_taxa: 'Menor taxa (%)', maior_oferta: 'Maior oferta', tecnica_preco: 'Técnica e preço', outro: 'Outra forma' };

  /* Modelos prontos para a equipe escolher quando for corrigir à mão. */
  var MODELOS = {
    menor_preco: { rot: 'Menor preço (R$)', campos: [CAMPO_VALOR] },
    maior_desconto: { rot: 'Maior desconto (%)', campos: [{ rotulo: 'Maior desconto que aceito dar', un: '%', papel: 'lance', melhor: 'maior', base: 'valor estimado', sobreEstimado: true, ajuda: 'Percentual máximo de desconto que a empresa aceita dar.' }] },
    menor_taxa: { rot: 'Menor taxa (%)', campos: [{ rotulo: 'Menor taxa que aceito', un: '%', papel: 'lance', melhor: 'menor', negativo: true, base: 'valor gasto no contrato', sobreEstimado: true, ajuda: 'Menor taxa de administração que a empresa aceita. Negativa é desconto.' }] },
    maior_oferta: { rot: 'Maior oferta (R$)', campos: [{ rotulo: 'Maior valor que aceito pagar', un: 'R$', papel: 'lance', melhor: 'maior', ajuda: 'O máximo que a empresa aceita pagar ao órgão.' }] }
  };

  /** Transforma o que a IA (ou o editor) mandou em algo em que se pode
   *  confiar: ids nossos, unidades conhecidas, no máximo 6 campos. */
  function limpar(b) {
    if (!b || typeof b !== 'object') return null;
    var lista = function (v) { return (Array.isArray(v) ? v : []).map(function (x) { return txt(x, 12); }).filter(Boolean).slice(0, 400); };
    var campos = (Array.isArray(b.campos) ? b.campos : []).slice(0, 6).map(function (c) {
      c = c || {};
      var u = txt(c.un != null ? c.un : c.unidade, 12).toUpperCase();
      var un = u.indexOf('%') >= 0 || /PERCENT/.test(u) ? '%' : /R\$|REAIS|REAL|MOEDA/.test(u) ? 'R$' : /TEXT/.test(u) ? 'texto' : 'num';
      var mel = /MAIOR/i.test(c.melhor) ? 'maior' : /MENOR/i.test(c.melhor) ? 'menor' : '';
      var lance = c.papel !== 'info' && un !== 'texto' && !!mel;
      return {
        rotulo: txt(c.rotulo, 70) || (un === '%' ? 'Percentual' : un === 'R$' ? 'Valor' : 'Informação'), un: un, papel: lance ? 'lance' : 'info', melhor: lance ? mel : '',
        negativo: c.negativo === true && un !== 'texto', base: txt(c.base, 160),
        sobreEstimado: (c.sobreEstimado != null ? c.sobreEstimado : c.sobre_estimado) === true, ajuda: txt(c.ajuda, 260), itens: lista(c.itens)
      };
    });
    if (!campos.some(function (c) { return c.papel === 'lance'; })) return null;
    /* O id sai da natureza do campo, não do nome que a IA deu: ler o
       edital de novo não pode fazer sumir o que o cliente já respondeu. */
    var lances = campos.filter(function (c) { return c.papel === 'lance'; }), usados = {};
    campos.forEach(function (c) {
      var id;
      if (c.papel === 'info') id = 'info' + (c.un === '%' ? 'Pct' : c.un === 'R$' ? 'Rs' : c.un === 'texto' ? 'Txt' : 'Num');
      else if (c.un === 'R$' && c.melhor === 'menor') id = lances.length === 1 ? 'valor' : 'preco';
      else if (c.un === 'R$') id = 'oferta';
      else if (c.un === '%') id = c.melhor === 'maior' ? 'desconto' : 'taxa';
      else id = 'num' + (c.melhor === 'maior' ? 'Mais' : 'Menos');
      usados[id] = (usados[id] || 0) + 1;
      c.id = id + (usados[id] > 1 ? usados[id] : '');
    });
    var cr = String(b.criterio || '');
    if (CRITERIOS.indexOf(cr) < 0) cr = 'outro';
    /* Critério e campo não podem se contradizer. */
    var l0 = lances[0];
    if (cr === 'menor_preco' && !(l0.un === 'R$' && l0.melhor === 'menor')) cr = l0.un === '%' ? (l0.melhor === 'maior' ? 'maior_desconto' : 'menor_taxa') : l0.melhor === 'maior' ? 'maior_oferta' : 'outro';
    return {
      criterio: cr, titulo: txt(b.titulo, 90) || NOME_CRITERIO[cr], explicacao: txt(b.explicacao, 600),
      por: ['item', 'lote', 'global'].indexOf(b.por) >= 0 ? b.por : 'item', trecho: txt(b.trecho, 320), pagina: txt(b.pagina != null ? b.pagina : b.pag, 12),
      certeza: ['alta', 'media', 'baixa'].indexOf(b.certeza) >= 0 ? b.certeza : 'baixa',
      conferir: b.conferir === true, motivo: txt(b.motivo, 240), fixos: lista(b.fixos != null ? b.fixos : b.itens_fixos), campos: campos
    };
  }

  /** É o caso comum: um valor em R$ por unidade, vence o menor, todos os itens? */
  function ehPadrao(F) {
    var l = (F.campos || []).filter(function (c) { return c.papel === 'lance'; });
    return F.criterio === 'menor_preco' && l.length === 1 && l[0].id === 'valor' && F.campos.length === 1 && !(F.fixos || []).length;
  }

  function soTexto(x) { return semAc(x).toLowerCase().replace(/[^a-z0-9%]+/g, ''); }
  /** O trecho que a IA citou existe mesmo no edital lido? */
  function trechoExiste(trecho, textoEdital) {
    var t = soTexto(trecho), tudo = soTexto(textoEdital);
    if (t.length < 18 || !tudo) return false;
    if (tudo.indexOf(t) >= 0) return true;
    /* Quebra de página no meio da frase: vale se 3 de cada 4 pedaços batem. */
    var n = 0, ok = 0;
    for (var i = 0; i + 16 <= t.length; i += 16) { n++; if (tudo.indexOf(t.substr(i, 16)) >= 0) ok++; }
    return n >= 2 && ok / n >= 0.75;
  }

  /** Decide se dá para abrir direto para o cliente ou se a equipe confere
   *  antes. `o`: {texto, textoCompleto, pncp:['Menor preço'], titulo, objeto} */
  function avaliar(F, o) {
    o = o || {};
    var m = [], pn = (o.pncp || []).map(alto).filter(Boolean), pad = ehPadrao(F), s = suspeita(o.titulo, o.objeto);
    var tem = function (re) { return pn.some(function (x) { return re.test(x); }); };
    if (pn.length) {
      if (tem(/DESCONTO/) && (F.criterio === 'menor_preco' || F.criterio === 'maior_oferta')) m.push('o PNCP diz "maior desconto" e a leitura do edital diz outra coisa');
      else if (tem(/MAIOR (LANCE|OFERTA)/) && F.criterio !== 'maior_oferta') m.push('o PNCP diz "maior lance" e a leitura do edital diz outra coisa');
      else if (!tem(/DESCONTO|LANCE|OFERTA|TECNICA|RETORNO|APLICA/) && (F.criterio === 'maior_desconto' || F.criterio === 'maior_oferta')) m.push('o PNCP diz "menor preço" e a leitura do edital diz ' + NOME_CRITERIO[F.criterio].toLowerCase());
    }
    var prova = !!(o.texto && trechoExiste(F.trecho, o.texto));
    if (pad) {
      /* Menor preço é a regra geral: só para quando há sinal contrário. */
      if (s && !(F.certeza === 'alta' && prova)) m.push(s);
    } else {
      if (F.certeza !== 'alta') m.push('a IA não teve certeza da forma de disputa');
      if (!prova) m.push(o.texto && o.textoCompleto !== false ? 'a frase citada pela IA não foi achada no edital' : 'não deu para conferir a frase no texto do edital');
      if (F.criterio === 'outro' || F.criterio === 'tecnica_preco') m.push('forma de disputa fora do comum');
    }
    F.conferir = m.length > 0;
    F.motivo = m.join('; ').slice(0, 240);
    return F;
  }

  function temResposta(doc) {
    var r = doc && doc.resposta; if (!r) return false;
    var v = r.valores || {}, c = r.campos || {};
    return Object.keys(v).some(function (k) { return Number(v[k]) > 0; }) || Object.keys(c).some(function (k) { return c[k] && Object.keys(c[k]).length; });
  }

  /* A lista de itens não fechou na conferência e ninguém da NH olhou ainda
     (18/12/2026). Quem já respondeu não é travado. */
  function listaPendente(doc) { var c = doc && doc.conferencia, r = doc && doc.resposta; return !!(c && c.trava && !c.ok) && !temResposta(doc) && !(r && r.marcados && Object.keys(r.marcados).length); }

  /** A forma que vale para este processo, já com a trava resolvida.
   *  proc: {modalidade, disputa, titulo, objeto} */
  function forma(doc, proc) {
    doc = doc || {}; proc = proc || {};
    if (ehAdesao(doc.modo, proc.modalidade, proc.disputa, proc.titulo, proc.objeto)) return { adesao: true, campos: [], fixos: [], travado: listaPendente(doc), listaPendente: listaPendente(doc), aConferir: false, titulo: 'Credenciamento' };
    var nh = doc.formaNH && limpar(doc.formaNH), ia = !nh && doc.forma && limpar(doc.forma), F = nh || ia || padrao();
    F.adesao = false; F.daNH = !!nh; F.daIA = !!ia; F.padrao = ehPadrao(F);
    if (nh) { F.aConferir = false; F.motivo = ''; }
    else if (ia) F.aConferir = F.conferir;
    else {
      var s = doc.modo === 'preco' ? '' : suspeita(proc.titulo, proc.objeto);
      F.aConferir = !!s; F.motivo = s;
    }
    /* Quem já respondeu continua vendo o que respondeu; a equipe é avisada. */
    F.listaPendente = listaPendente(doc);
    F.travado = (F.aConferir && !(F.padrao && temResposta(doc))) || F.listaPendente;
    /* Havia preço em R$ e a disputa é de outro jeito: avisar dos dois lados. */
    var v = (doc.resposta && doc.resposta.valores) || {};
    F.sobraramReais = !F.campos.some(function (c) { return c.id === 'valor'; }) && Object.keys(v).some(function (k) { return Number(v[k]) > 0; });
    return F;
  }

  function numItem(it, ix) { return txt(it && it.n != null && it.n !== '' ? it.n : ix + 1, 12); }
  function ehFixo(F, it, ix) { return (F.fixos || []).indexOf(numItem(it, ix)) >= 0; }
  function vale(F, c, it, ix) { return !ehFixo(F, it, ix) && (!c.itens.length || c.itens.indexOf(numItem(it, ix)) >= 0); }
  function lancesDe(F, it, ix) { return F.campos.filter(function (c) { return c.papel === 'lance' && vale(F, c, it, ix); }); }

  /** Texto digitado → número (ou null se vazio/ruim). "1.200" é mil e
   *  duzentos; "8.50" é oito e cinquenta; zero só vale em percentual. */
  function ler(v, c) {
    if (c.un === 'texto') { var t = txt(v, 160); return t || null; }
    if (typeof v === 'number') return isFinite(v) && (v >= 0 || c.negativo) ? (v === 0 && c.un !== '%' ? null : v) : null;
    var s = String(v == null ? '' : v).replace(/R\$|%/gi, '').replace(/[−–]/g, '-').replace(/\s/g, '');
    if (!s) return null;
    var neg = s.charAt(0) === '-'; s = s.replace(/^[-+]/, '');
    if (!/^[\d.,]+$/.test(s)) return null;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (c.un !== '%' && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d*\.?\d*$/.test(s) || !/\d/.test(s)) return null;
    var n = parseFloat(s); if (!isFinite(n)) return null;
    if (neg) { if (!c.negativo) return null; n = -n; }
    if (n === 0 && c.un !== '%') return null;
    return n;
  }
  function num(n, min, max) { return Number(n).toLocaleString('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max }); }
  function paraCampo(v, c) { return v == null || v === '' ? '' : c.un === 'texto' ? String(v) : num(v, c.un === 'num' ? 0 : 2, 4); }
  function fmt(v, c) { if (v == null || v === '') return '—'; return c.un === 'texto' ? String(v) : c.un === '%' ? num(v, 2, 4) + '%' : c.un === 'R$' ? 'R$ ' + num(v, 2, 4) : num(v, 0, 4); }
  function reais(v) { return 'R$ ' + num(v, 2, 2); }

  function valorDe(resp, ix, c) {
    if (!resp) return null;
    var x = c.id === 'valor' ? (resp.valores || {})[String(ix)] : ((resp.campos || {})[String(ix)] || {})[c.id];
    if (x == null || x === '') return null;
    return c.un === 'texto' ? String(x) : ler(x, c);
  }

  /** Está fora do possível? Devolve a frase, ou ''. */
  function problema(v, c) {
    if (v == null || c.un === 'texto') return '';
    if (c.un === '%' && c.melhor === 'maior' && v >= 100) return 'Desconto de 100% ou mais não existe.';
    if (c.un === '%' && Math.abs(v) > 100) return 'Percentual acima de 100%.';
    return '';
  }

  /** O que aquele número quer dizer em dinheiro — só quando incide sobre o
   *  estimado; sobre tabela ou tarifa de terceiro não há conta honesta. */
  function efeito(v, c, it) {
    if (v == null || c.un !== '%' || !c.sobreEstimado) return '';
    var est = Number(it && it.vunit) || 0, q = Number(it && it.qtd) || 0;
    if (!(est > 0)) return '';
    if (c.melhor === 'maior') { var u = est * (1 - v / 100); return 'fica ' + reais(u) + ' por ' + (it.unid || 'un') + (q > 1 ? ' · ' + reais(u * q) + ' no total' : ''); }
    var tot = est * (q || 1);
    return (v < 0 ? 'você devolve ' : 'sua receita: ') + reais(Math.abs(tot * v / 100)) + ' sobre ' + reais(tot);
  }

  /** Quantos itens já têm todos os campos de lance preenchidos. */
  function conta(F, itens, resp) {
    var n = 0, total = 0, soma = 0, algum = 0;
    (itens || []).forEach(function (it, ix) {
      var l = lancesDe(F, it, ix); if (!l.length) return;
      total++;
      var ok = l.filter(function (c) { return valorDe(resp, ix, c) !== null; }).length;
      if (ok) algum++;
      if (ok === l.length) n++;
      l.forEach(function (c) { if (c.id === 'valor') { var v = valorDe(resp, ix, c); if (v) soma += v * (Number(it.qtd) || 0); } });
    });
    return { n: n, total: total, algum: algum, soma: soma };
  }

  function rotuloCurto(F) { return F.adesao ? 'Credenciamento' : F.padrao ? 'Menor preço' : (F.titulo || NOME_CRITERIO[F.criterio]); }

  /** O robô só sabe disputar menor preço em R$, por item. */
  function roboServe(F) { var l = F.campos.filter(function (c) { return c.papel === 'lance'; }); return !F.adesao && !F.aConferir && l.length === 1 && l[0].id === 'valor'; }

  raiz.NHPrecos = {
    ehAdesao: ehAdesao, suspeita: suspeita, padrao: padrao, limpar: limpar, ehPadrao: ehPadrao, avaliar: avaliar, trechoExiste: trechoExiste,
    forma: forma, temResposta: temResposta, numItem: numItem, ehFixo: ehFixo, vale: vale, lancesDe: lancesDe, ler: ler, fmt: fmt, paraCampo: paraCampo,
    valorDe: valorDe, problema: problema, efeito: efeito, conta: conta, rotuloCurto: rotuloCurto, roboServe: roboServe,
    MODELOS: MODELOS, CRITERIOS: CRITERIOS, NOME_CRITERIO: NOME_CRITERIO
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = raiz.NHPrecos;
})(typeof window !== 'undefined' ? window : globalThis);
