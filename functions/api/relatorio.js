// Cloudflare Pages Function: POST /api/relatorio
// Gera o rascunho do relatório descritivo a partir de anotações e estrelas já anonimizadas
// no navegador ([CRIANÇA], [COLEGA]). Nada é guardado no servidor.
import { checarRelatorio, ETAPAS, promptRelatorio, SCHEMA_RELATORIO } from "../../public/relatorios-comum.js";
import { mascarar } from "../../public/prompt.js";
import { barrar, chamarIA, escolherModelos, json } from "../_comum.js";

const txt = (v, n) => String(v ?? "").slice(0, n);

function limpar(p) {
  const areas = (Array.isArray(p.areas) ? p.areas : []).slice(0, 12).map((a, i) => ({
    id: txt(a.id, 30) || `a${i}`,
    nome: txt(a.nome, 120),
    anotacoes: (Array.isArray(a.anotacoes) ? a.anotacoes : []).slice(0, 40).map((x) => ({
      id: txt(x.id, 12), data: txt(x.data, 10), texto: mascarar(txt(x.texto, 600)).texto,
    })),
    estrelas: (Array.isArray(a.estrelas) ? a.estrelas : []).slice(0, 20).map((e) => ({
      id: txt(e.id, 12), nome: txt(e.nome, 120), rotulo: txt(e.rotulo, 60),
    })),
  }));
  const g = p.guia && typeof p.guia === "object" ? p.guia : null;
  const guia = g ? Object.fromEntries(["tom", "pessoa_verbal", "extensao", "estrutura", "abertura", "fechamento", "trecho_exemplo"].map((k) => [k, txt(g[k], 600)])) : null;
  if (guia) guia.expressoes_tipicas = (Array.isArray(g.expressoes_tipicas) ? g.expressoes_tipicas : []).slice(0, 12).map((s) => txt(s, 100));
  return {
    etapa: ETAPAS[p.etapa] || "educação básica",
    publico: p.publico === "familia" ? "familia" : "escola",
    pronome: ["ela", "ele"].includes(p.pronome) ? p.pronome : "neutro",
    periodo: txt(p.periodo, 40),
    areas, guia,
  };
}

export async function onRequestPost({ request, env }) {
  const barrado = barrar(request, env);
  if (barrado) return barrado;
  let d;
  try {
    d = limpar(await request.json());
  } catch {
    return json({ erro: "pedido_invalido" }, 400);
  }
  if (!d.areas.some((a) => a.anotacoes.length || a.estrelas.length)) return json({ erro: "sem_registros" }, 400);

  const { modelos, modoTeste } = escolherModelos(env);
  // Modelos grátis às vezes devolvem JSON quebrado ou falham de forma passageira: tenta 2 vezes.
  let ultimo = json({ erro: "falha_ia" }, 502);
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    const { erro, corpo, texto } = await chamarIA(env, {
      modelos, modoTeste, max_tokens: 6000,
      ...(modoTeste
        ? { response_format: { type: "json_object" } }
        : { response_format: { type: "json_schema", json_schema: { name: "relatorio", strict: true, schema: SCHEMA_RELATORIO } } }),
      messages: [{ role: "user", content: promptRelatorio(d) + (modoTeste ? `\n\nResponda só com JSON neste esquema:\n${JSON.stringify(SCHEMA_RELATORIO)}` : "") }],
    });
    if (erro) {
      // Erros de configuração, créditos ou limite não melhoram tentando de novo.
      if (erro.status !== 502) return erro;
      ultimo = erro;
      continue;
    }
    try {
      const a = texto.indexOf("{"), b = texto.lastIndexOf("}");
      const r = JSON.parse(texto.slice(a, b + 1));
      const par = (p) => ({ texto: String(p?.texto ?? ""), fontes: Array.isArray(p?.fontes) ? p.fontes.map(String) : [] });
      const rel = {
        abertura: par(r.abertura), fechamento: par(r.fechamento),
        secoes: (Array.isArray(r.secoes) ? r.secoes : []).map((s) => ({ area: String(s.area ?? ""), titulo: String(s.titulo ?? ""), paragrafos: (Array.isArray(s.paragrafos) ? s.paragrafos : []).map(par) })),
        alertas: Array.isArray(r.alertas) ? r.alertas.map(String).slice(0, 8) : [],
      };
      // Não deixa passar seção de área sem nenhum registro (o modelo às vezes escreve "não há registros").
      const vazias = new Set(d.areas.filter((x) => !x.anotacoes.length && !x.estrelas.length).flatMap((x) => [x.id, x.nome]));
      rel.secoes = rel.secoes.filter((s) => !vazias.has(s.area) && !vazias.has(s.titulo));
      if (!rel.secoes.length) throw new Error("sem seções");
      const checagens = checarRelatorio(rel, d);
      console.log(`relatorio modelo=${corpo.model} tentativa=${tentativa} tokens=${corpo.usage?.total_tokens ?? "?"} alertas=${checagens.length}`);
      return json({ ...rel, _modo: modoTeste ? "teste" : "privado" });
    } catch (e) {
      console.error(`Relatório inválido de ${corpo?.model} (tentativa ${tentativa}):`, e.message);
    }
  }
  return ultimo;
}
