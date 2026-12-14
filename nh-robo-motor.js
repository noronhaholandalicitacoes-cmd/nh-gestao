/* ═══ NH ROBÔ DE LANCES — MOTOR DE DECISÃO — 06/12/2026 ═══════════════════
   Função pura: recebe a situação de UM item na sala e a configuração da
   Central, e devolve o que o robô faria agora. Não lê tela, não envia
   nada — quem chama decide (hoje: o simulador da Central e o modo sombra).

   Pregão de MENOR PREÇO, valores UNITÁRIOS. Regras que nunca se quebram:
     · nunca abaixo do piso (o valor mínimo do cliente);
     · nunca igual ou acima do próprio último lance;
     · cobrir alguém = ficar pelo menos 1 intervalo mínimo abaixo dele;
     · arredondamento sempre PARA BAIXO, mas, se isso furar o piso, o piso
       é arredondado PARA CIMA (o robô nunca dá um centavo abaixo do piso).

   Estratégias (ideias da Effecti, Licitei e do manual do Compras.gov):
     primeiro    — brigar pelo 1º lugar;
     posicao     — chegar numa colocação (ex.: 2º) sem queimar margem;
     top3        — aberto-fechado: garantir vaga entre os 3 que vão à fase
                   fechada, empurrando o 4º para fora;
     classificar — aberto-fechado: ficar até X% do 1º (padrão 10%), que é
                   o que leva à fase fechada.
   Opções:
     limite      — sem chance de chegar ao alvo, deixa registrado o valor
                   mínimo (se o 1º cair na habilitação, a empresa está bem
                   colocada);
     inicio      — em que fase o robô começa: aberta | aleatoria | prorrogacao;
     entrarSeg   — na fase aberta/prorrogação, só dá lance nos últimos N s
                   (cada lance nos 2 min finais prorroga a disputa);
     fechada     — minimo | margem | manter;  fechadaQuando: inicio | final
                   (+ fechadaSeg: quantos segundos antes do fim);
     casas       — 2 ou 4 casas decimais;
     latMs       — tempo de resposta do portal: o robô antecipa o lance
                   (2 × latência + 1 s) para não chegar depois do fim.
   ════════════════════════════════════════════════════════════════════════ */
(function (raiz) {
  'use strict';

  function num(v) { v = Number(v); return isFinite(v) ? v : NaN; }
  function fator(casas) { return casas === 4 ? 1e4 : 100; }
  /* Evita 0,1+0,2: trabalha em unidades inteiras da última casa. */
  function baixo(v, casas) { var f = fator(casas); return Math.floor(v * f + 1e-7) / f; }
  function cima(v, casas) { var f = fator(casas); return Math.ceil(v * f - 1e-7) / f; }

  function passo(ref, cfg) {
    var d = num(cfg.dec);
    if (!(d > 0)) return NaN;
    return cfg.decTipo === 'valor' ? d : ref * d / 100;
  }
  /* Segundos de antecedência por causa do portal lento. */
  function folgaLat(latMs) {
    var l = num(latMs);
    return l > 0 ? Math.ceil(2 * l / 1000) + 1 : 1;
  }
  function fmt(v, casas) {
    return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas === 4 ? 4 : 2, maximumFractionDigits: casas === 4 ? 4 : 2 });
  }

  /**
   * estado: { fase, melhor, meu, posicao, outros:[valores dos OUTROS, qualquer ordem],
   *           restanteSeg, latMs }
   *   fase: 'aguardando' | 'aberta' | 'aleatoria' | 'prorrogacao' | 'fechada' | 'encerrada'
   * cfg: configuração da Central (estrategia, posicaoAlvo, pctPrimeiro, dec, decTipo,
   *      entrarSeg, inicio, fechada, fechadaQuando, fechadaSeg, margem, limite, casas)
   * piso: valor mínimo unitário do item.
   * Devolve { acao: 'lance'|'esperar'|'nada'|'parar', valor?, motivo }.
   */
  function decidir(estado, cfg, piso) {
    estado = estado || {}; cfg = cfg || {};
    var casas = Number(cfg.casas) === 4 ? 4 : 2;
    var P = num(piso);
    var fase = String(estado.fase || '');
    var meu = num(estado.meu), melhor = num(estado.melhor);
    var temMeu = meu > 0;
    var res = function (acao, motivo, valor) { var r = { acao: acao, motivo: motivo }; if (valor != null) r.valor = valor; return r; };

    if (!(P > 0)) return res('nada', 'Item sem valor mínimo: o robô não disputa.');
    if (!(num(cfg.dec) > 0)) return res('nada', 'Sem intervalo mínimo entre lances (está no edital).');
    if (fase === 'encerrada') return res('parar', 'Disputa encerrada para este item.');
    if (estado.desclassificado) return res('parar', 'Proposta desclassificada neste item.');
    if (fase === 'desempate') return res('nada', 'Desempate (ME/EPP ou valor): lance único — decisão da pessoa, não do robô.');
    if (estado.podeEnviar === false) return res('nada', 'O portal não está aceitando lance desta empresa neste item agora.');
    if (fase === 'aguardando' || !fase) return res('esperar', 'O item ainda não abriu para lances.');

    var pisoOk = cima(P, casas);                        // o menor valor que o robô aceita dar
    var folga = folgaLat(estado.latMs);
    var rest = num(estado.restanteSeg);

    /* Ajusta e confere um valor candidato. */
    function candidato(v, porque) {
      v = baixo(v, casas);
      if (v < pisoOk) v = pisoOk;
      if (temMeu && v >= meu) return null;              // não melhora o próprio lance
      return res('lance', porque, v);
    }
    function semChance(porque) {
      if (cfg.limite && (!temMeu || meu > pisoOk)) {
        return res('lance', porque + ' Sem chance de chegar lá: deixa registrado o valor mínimo (' + fmt(pisoOk, casas) + ').', pisoOk);
      }
      return res('nada', porque + ' O piso (' + fmt(pisoOk, casas) + ') não permite ir além.');
    }

    /* ── Fase fechada (aberto-fechado): lance único e sigiloso ── */
    if (fase === 'fechada') {
      if (cfg.fechada === 'manter') return res('nada', 'Fase fechada: configurado para manter o último lance.');
      if (cfg.fechadaQuando === 'final' && rest >= 0) {
        var ant = Math.max(0, num(cfg.fechadaSeg) || 0) + folga;
        if (rest > ant) return res('esperar', 'Fase fechada: envia ' + ant + ' s antes do fim (faltam ' + Math.round(rest) + ' s).');
      }
      var alvoF = cfg.fechada === 'margem' ? P * (1 + (num(cfg.margem) || 0) / 100) : P;
      var c = candidato(alvoF, cfg.fechada === 'margem' ? 'Fase fechada: mínimo + ' + (num(cfg.margem) || 0) + '%.' : 'Fase fechada: valor mínimo.');
      return c || res('nada', 'Fase fechada: o último lance já está no valor configurado.');
    }

    /* ── Em que fase o robô começa ── */
    var ordem = { aberta: 1, aleatoria: 2, prorrogacao: 3 };
    var ini = ordem[cfg.inicio] || 1, agora = ordem[fase] || 1;
    if (agora < ini) return res('esperar', 'Configurado para começar na fase ' + (cfg.inicio === 'prorrogacao' ? 'de prorrogação' : 'aleatória') + '.');

    /* ── Hora de entrar (aberta/prorrogação; na aleatória o fim é surpresa) ── */
    if (fase !== 'aleatoria' && rest >= 0) {
      var janela = (num(cfg.entrarSeg) > 0 ? num(cfg.entrarSeg) : 60) + folga;
      if (rest > janela) return res('esperar', 'Entra nos últimos ' + janela + ' s (faltam ' + Math.round(rest) + ' s).');
    }

    if (!(melhor > 0)) return candidato(P, 'Ninguém deu lance ainda.') || res('nada', 'Sem melhoria possível.');

    var outros = (estado.outros || []).map(num).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; });
    var est = cfg.estrategia || 'primeiro';

    if (est === 'classificar') {
      var pct = num(cfg.pctPrimeiro) > 0 ? num(cfg.pctPrimeiro) : 10;
      var teto = melhor * (1 + pct / 100);
      if (temMeu && meu <= teto) return res('esperar', 'Dentro de ' + pct + '% do 1º — classificado para a fase fechada.');
      if (baixo(teto, casas) < pisoOk) return semChance('Para ficar a ' + pct + '% do 1º seria preciso ' + fmt(teto, casas) + '.');
      return candidato(teto, 'Fica a ' + pct + '% do 1º (' + fmt(melhor, casas) + ').') || res('esperar', 'Já classificado.');
    }

    var alvoPos = est === 'primeiro' ? 1 : est === 'top3' ? 3 : Math.max(1, parseInt(cfg.posicaoAlvo, 10) || 2);
    var pos = parseInt(estado.posicao, 10);
    if (pos > 0 && pos <= alvoPos) return res('esperar', 'Já está em ' + pos + 'º — alvo: ' + alvoPos + 'º.');

    /* Quem precisa ser passado: o alvo-ésimo melhor entre os OUTROS. Sem a
       lista, só sabemos o melhor — mira nele. */
    var ref = outros.length >= alvoPos ? outros[alvoPos - 1] : (alvoPos === 1 || !outros.length ? melhor : outros[outros.length - 1]);
    if (!(ref > 0)) ref = melhor;
    var v = ref - passo(ref, cfg);
    var nome = alvoPos === 1 ? 'o 1º colocado' : 'o ' + alvoPos + 'º colocado';
    if (baixo(v, casas) < pisoOk) return semChance('Cobrir ' + nome + ' (' + fmt(ref, casas) + ') exige ' + fmt(v, casas) + '.');
    return candidato(v, 'Cobre ' + nome + ' (' + fmt(ref, casas) + ') por 1 intervalo mínimo.') || res('esperar', 'O próprio lance já cobre ' + nome + '.');
  }

  /* Semáforo do tempo de resposta do portal (faixas da Effecti). */
  function semaforo(latMs) {
    var l = num(latMs);
    if (!(l > 0)) return { cor: 'cinza', texto: 'sem medida' };
    var s = (l / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' s';
    if (l < 2000) return { cor: 'verde', texto: s };
    if (l < 5000) return { cor: 'amarelo', texto: s };
    return { cor: 'vermelho', texto: s };
  }

  /* ═══ LEITOR DA SALA — 14/12/2026 ══════════════════════════════════════
     Mapeado no diagnóstico real da Dispensa 47/2026 do IBAMA-PI (14/12,
     08h–14h, 422 leituras). Recebe as respostas que a extensão copiou da
     sala (só o que a PRÓPRIA página do portal buscou) e devolve, por item,
     o estado que o decidir() entende. Não faz pedido nenhum ao portal.

     Compras.gov (comprasnet-disputa):
       /compras/<c>/itens/em-disputa | disputa-encerrada  → lista de itens
         { numero, fase, valorEstimado, variacaoMinimaEntreLances,
           tipoVariacaoMinimaEntreLances V|P, melhorValorGeral,
           melhorValorFornecedor (= o MEU), dataHoraFimContagem (Brasília),
           podeEnviarLances, desclassificado, situacaoParticipanteDisputa }
       /compras/<c>/itens/<n>/lances  → o mesmo resumo, só daquele item
       /compras/<c>/itens/<n>/lances/por-participante → melhores valores
         por fornecedor, 10 por página, do menor para o maior (sem nome).
     Tela (texto) — reserva: "Tempo restante para envio de lances",
       "Melhor valor (unitário)" / "Meu valor (unitário)".                */
  var FASES = {
    LA: 'aberta', AL: 'aleatoria', LF: 'fechada',
    AS: 'aguardando', AP: 'aguardando', F: 'aguardando', AA: 'aguardando', LS: 'aguardando', RA: 'aguardando', AF: 'aguardando',
    AM: 'desempate', DM: 'desempate', A7: 'desempate', D7: 'desempate', DF: 'desempate'
  };
  var NOME_FASE = { aguardando: 'aguardando', aberta: 'fase aberta', aleatoria: 'encerramento aleatório', fechada: 'fase fechada', desempate: 'desempate', encerrada: 'encerrada' };
  function fasePortal(cod) { cod = String(cod || ''); return FASES[cod] || (cod ? 'encerrada' : ''); }
  function valorDe(o) { if (o == null) return NaN; if (typeof o === 'number') return o; return num(o.valorInformado != null ? o.valorInformado : o.valorCalculado); }
  /* "2026-12-14T14:00:00" do portal é hora de Brasília (sem horário de verão desde 2019). */
  function horaBrasilia(s) { s = String(s || '').replace(/(\.\d{3})\d+/, '$1'); if (!s) return NaN; return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + '-03:00'); }
  function moedaBR(s) { return num(String(s || '').replace(/\./g, '').replace(',', '.')); }
  function json(cap) { try { return typeof cap.corpo === 'string' ? JSON.parse(cap.corpo) : cap.corpo; } catch (e) { return null; } }

  function lerSala(capturas, agora) {
    agora = num(agora) > 0 ? num(agora) : Date.now();
    var caps = (capturas || []).filter(function (x) { return x && x.corpo && num(x.em) > 0 && num(x.em) <= agora + 5000; })
      .slice().sort(function (a, b) { return a.em - b.em; });
    var itens = {}, ultima = 0, tela = null, listas = {};
    function item(n) { n = String(n); return itens[n] = itens[n] || { n: n }; }
    caps.forEach(function (cap) {
      var u = String(cap.url || '');
      if (cap.tipo === 'texto') { if (/fornecedor\/disputa(\?|$)/.test(u)) tela = cap; return; }
      if (!/comprasnet-disputa\/api\/v1\/compras\//.test(u)) return;
      if (cap.status && (cap.status < 200 || cap.status >= 300)) return;
      var d = json(cap); if (!d) return;
      var m = u.match(/\/itens\/(\d+)\/lances\/por-participante/);
      if (m) {
        if (!Array.isArray(d)) return;
        var vs = d.filter(function (l) { return l && !l.excluido; }).map(function (l) { return valorDe(l.valor); }).filter(function (v) { return v > 0; });
        if (vs.length) { (listas[m[1]] = listas[m[1]] || []).push({ em: cap.em, valores: vs.sort(function (a, b) { return a - b; }) }); }
        return;
      }
      if (!/\/itens\/(em-disputa|disputa-encerrada|\d+\/lances)(\?|$)/.test(u) || !Array.isArray(d)) return;
      d.forEach(function (x) {
        if (!x || x.numero == null) return;
        var it = item(x.numero);
        if (it.em && it.em > cap.em) return;
        it.em = cap.em; ultima = Math.max(ultima, cap.em);
        it.faseCod = String(x.fase || '');
        it.fase = fasePortal(x.fase);
        if (x.descricao) it.desc = String(x.descricao);
        if (x.valorEstimado != null) it.estimado = num(x.valorEstimado);
        if (x.variacaoMinimaEntreLances != null) { it.intervalo = num(x.variacaoMinimaEntreLances); it.intervaloTipo = x.tipoVariacaoMinimaEntreLances === 'P' ? 'pct' : 'valor'; }
        it.melhor = valorDe(x.melhorValorGeral);
        it.meu = valorDe(x.melhorValorFornecedor);
        it.situacao = { G: 'ganhando', E: 'empatado', P: 'perdendo' }[x.situacaoParticipanteDisputa] || '';
        it.fimEm = horaBrasilia(x.dataHoraFimContagem);
        it.podeEnviar = x.podeEnviarLances !== false;
        it.desclassificado = !!x.desclassificado;
        it.versao = x.versaoItem;
      });
    });
    /* Reserva pela tela: item único sem JSON ou JSON mais velho que a tela. */
    var tt = tela ? String(tela.corpo).replace(/\u00a0/g, ' ') : '';
    var telaTempo = tt.match(/Tempo restante para envio de lances:\s*(\d+):(\d\d):(\d\d)/);
    var telaVal = tt.match(/Melhor valor \(unit[aá]rio\)[\s\S]{0,60}?Meu valor \(unit[aá]rio\)\s*R\$\s*([\d.,]+)\s*R\$\s*([\d.,]+)/);
    var nomes = Object.keys(itens);
    if (tela && nomes.length <= 1 && (telaVal || /Fase de lances (aberta|encerrada)/.test(tt))) {
      var it1 = nomes.length ? itens[nomes[0]] : item('1');
      if (!it1.em || tela.em > it1.em) {
        if (telaVal) { it1.melhor = moedaBR(telaVal[1]); it1.meu = moedaBR(telaVal[2]); }
        if (/Fase de lances encerrada/.test(tt)) it1.fase = 'encerrada';
        else if (/Fase de lances aberta/.test(tt)) it1.fase = it1.fase && it1.fase !== 'aguardando' ? it1.fase : 'aberta';
        it1.em = tela.em; it1.fonte = 'tela';
      }
    }
    nomes = Object.keys(itens);
    nomes.forEach(function (n) {
      var it = itens[n];
      /* Tempo: o cronômetro da própria tela (o portal acerta com o relógio
         do servidor) vale mais que o relógio deste PC, se for recente. */
      var rest = it.fimEm > 0 ? (it.fimEm - agora) / 1000 : NaN;
      if (telaTempo && nomes.length === 1 && agora - tela.em < 20000) {
        rest = (+telaTempo[1]) * 3600 + (+telaTempo[2]) * 60 + (+telaTempo[3]) - (agora - tela.em) / 1000;
      }
      it.restanteSeg = isFinite(rest) ? Math.max(0, Math.round(rest)) : NaN;
      if (it.fase === 'aberta' && it.fimEm > 0 && agora > it.fimEm + 30000 && agora - it.em > 30000) it.fase = 'encerrada';
      /* Lista de melhores valores: só a 1ª página (a que começa no melhor
         lance atual) e só se tiver até 90 s. */
      var outros = [], pos = 0, posTexto = '';
      var temMeu = it.meu > 0, temMelhor = it.melhor > 0;
      if (temMeu && temMelhor && it.meu <= it.melhor) { pos = 1; posTexto = it.situacao === 'empatado' ? '1º (empatado)' : '1º'; }
      var ls = (listas[n] || []).filter(function (l) { return agora - l.em < 90000 && l.em >= (it.em || 0) - 90000 && temMelhor && Math.abs(l.valores[0] - it.melhor) < 0.005; });
      var pag1 = ls.length ? ls[ls.length - 1].valores : null;
      if (pag1) {
        outros = pag1.slice();
        if (temMeu) {
          var ix = -1; for (var i = 0; i < outros.length; i++) if (Math.abs(outros[i] - it.meu) < 0.005) { ix = i; break; }
          if (ix >= 0) { outros.splice(ix, 1); if (!pos) { pos = ix + 1; posTexto = pos + 'º'; } }
          else if (!pos && it.meu > pag1[pag1.length - 1]) posTexto = 'depois do ' + pag1.length + 'º';
        }
      } else if (temMelhor && pos !== 1) outros = [it.melhor];
      if (!pos && !posTexto && temMeu) posTexto = it.situacao === 'perdendo' ? 'atrás do 1º' : '';
      it.posicao = pos; it.posicaoTexto = posTexto; it.outros = outros;
      it.nomeFase = NOME_FASE[it.fase] || it.fase || '';
      it.idadeSeg = it.em ? Math.round((agora - it.em) / 1000) : NaN;
    });
    return { em: ultima || (tela && tela.em) || 0, itens: itens, n: nomes.length };
  }

  var api = { decidir: decidir, semaforo: semaforo, folgaLat: folgaLat, lerSala: lerSala, fasePortal: fasePortal, _baixo: baixo, _cima: cima };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.NHRoboMotor = api;
})(typeof window !== 'undefined' ? window : this);
