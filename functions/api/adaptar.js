// Cloudflare Pages Function: POST /api/adaptar
// Recebe os campos do formulário, monta o prompt no servidor e chama um modelo pelo OpenRouter.
// Variáveis de ambiente (configure no painel da Cloudflare, nunca no código):
//   OPENROUTER_API_KEY (obrigatória, tipo "Secret")
//   MODELO             (opcional: id do modelo no OpenRouter, ex. "anthropic/claude-haiku-4.5")
//   MODELOS_RESERVA    (opcional: ids separados por vírgula, usados se o principal falhar)
//   CODIGO_ACESSO      (opcional: se definida, só quem souber o código consegue usar)
//   ZDR                (opcional: "0" desliga a exigência de provedor sem retenção de dados;
//                       modelos ":free" rodam sempre em "modo teste", sem essa garantia)
// Privacidade: nada do conteúdo (atividade ou resposta) é registrado em log, só métricas.
import { buildPrompt, checar, limparCampos, mascarar, SCHEMA } from "../../public/prompt.js";
import { barrar, chamarIA, escolherModelos, json } from "../_comum.js";

// Alguns modelos cercam o JSON com texto ou ```; pega só o objeto.
function extrairJSON(texto) {
  const a = texto.indexOf("{");
  const b = texto.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("resposta sem JSON");
  return JSON.parse(texto.slice(a, b + 1));
}

const valido = (v) =>
  v && typeof v === "object" && Array.isArray(v.questoes) && v.questoes.length > 0 &&
  v.questoes.every((q) => q && typeof q.enunciado === "string");

export async function onRequestPost({ request, env }) {
  const barrado = barrar(request, env);
  if (barrado) return barrado;

  let campos;
  try {
    campos = limparCampos(await request.json());
  } catch {
    return json({ erro: "pedido_invalido" }, 400);
  }
  if (!campos.atividade || !campos.avalia) return json({ erro: "campos_faltando" }, 400);

  // A9: mascara CPF, e-mail, telefone e "nome: ..." antes de enviar ao modelo.
  const m1 = mascarar(campos.atividade);
  const m2 = mascarar(campos.interesses);
  campos.atividade = m1.texto;
  campos.interesses = m2.texto;
  const mascarados = m1.mascarados + m2.mascarados;

  const { modelos, modoTeste } = escolherModelos(env);
  // Modelos grátis tendem a entrar em repetição com o formato estrito; neles o esquema vai no texto.
  const formato = modoTeste
    ? { response_format: { type: "json_object" }, max_tokens: 10000 }
    : { response_format: { type: "json_schema", json_schema: { name: "atividade_adaptada", strict: true, schema: SCHEMA } }, max_tokens: 16000 };
  const prompt = buildPrompt(campos) +
    (modoTeste ? `\n\nO JSON deve seguir exatamente este JSON Schema (todos os campos são obrigatórios):\n${JSON.stringify(SCHEMA)}` : "");

  const { erro, corpo, texto } = await chamarIA(env, {
    modelos, modoTeste, ...formato,
    messages: [{ role: "user", content: prompt }],
  });
  if (erro) return erro;

  try {
    const v = extrairJSON(texto);
    if (!valido(v)) throw new Error("formato inesperado");
    const alertas = checar(campos, v);
    console.log(`modelo=${corpo.model} tokens=${corpo.usage?.total_tokens ?? "?"} alertas=${alertas.map((a) => a.cod).join(",") || "-"}`);
    return json({ ...v, _alertas: alertas, _modo: modoTeste ? "teste" : "privado", _mascarados: mascarados });
  } catch (error) {
    console.error(`Resposta inválida de ${corpo?.model}:`, error.message);
    return json({ erro: "falha_ia" }, 502);
  }
}
