// Cloudflare Pages Function: POST /api/estilo
// Recebe um relatório-modelo JÁ anonimizado no navegador e devolve um guia de estilo
// (tom, estrutura, expressões típicas...). O modelo não é guardado em lugar nenhum.
import { LIMITE_MODELO, promptEstilo, SCHEMA_GUIA } from "../../public/relatorios-comum.js";
import { mascarar } from "../../public/prompt.js";
import { barrar, chamarIA, escolherModelos, json } from "../_comum.js";

export async function onRequestPost({ request, env }) {
  const barrado = barrar(request, env);
  if (barrado) return barrado;

  let pedido;
  try {
    pedido = await request.json();
  } catch {
    return json({ erro: "pedido_invalido" }, 400);
  }
  const texto = mascarar(String(pedido?.texto ?? "").trim().slice(0, LIMITE_MODELO)).texto;
  if (texto.length < 200) return json({ erro: "modelo_curto" }, 400);

  const { modelos, modoTeste } = escolherModelos(env);
  const prompt = promptEstilo({ texto, etapa: pedido.etapa, publico: pedido.publico });
  const { erro, corpo, texto: saida } = await chamarIA(env, {
    modelos, modoTeste, max_tokens: 3000,
    ...(modoTeste
      ? { response_format: { type: "json_object" } }
      : { response_format: { type: "json_schema", json_schema: { name: "guia_estilo", strict: true, schema: SCHEMA_GUIA } } }),
    messages: [{ role: "user", content: prompt + (modoTeste ? `\n\nResponda só com JSON neste esquema:\n${JSON.stringify(SCHEMA_GUIA)}` : "") }],
  });
  if (erro) return erro;

  try {
    const a = saida.indexOf("{"), b = saida.lastIndexOf("}");
    const g = JSON.parse(saida.slice(a, b + 1));
    if (typeof g.tom !== "string") throw new Error("sem tom");
    const lista = (v) => (Array.isArray(v) ? v.map(String).slice(0, 10) : []);
    const guia = {
      tom: String(g.tom ?? ""), pessoa_verbal: String(g.pessoa_verbal ?? ""), extensao: String(g.extensao ?? ""),
      estrutura: String(g.estrutura ?? ""), abertura: String(g.abertura ?? ""), fechamento: String(g.fechamento ?? ""),
      expressoes_tipicas: lista(g.expressoes_tipicas), trecho_exemplo: String(g.trecho_exemplo ?? ""), ajustes: lista(g.ajustes),
    };
    console.log(`estilo modelo=${corpo.model} tokens=${corpo.usage?.total_tokens ?? "?"}`);
    return json({ guia, _modo: modoTeste ? "teste" : "privado" });
  } catch (e) {
    console.error(`Guia inválido de ${corpo?.model}:`, e.message);
    return json({ erro: "falha_ia" }, 502);
  }
}
