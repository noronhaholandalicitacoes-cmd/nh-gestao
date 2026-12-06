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

  var api = { decidir: decidir, semaforo: semaforo, folgaLat: folgaLat, _baixo: baixo, _cima: cima };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.NHRoboMotor = api;
})(typeof window !== 'undefined' ? window : this);
