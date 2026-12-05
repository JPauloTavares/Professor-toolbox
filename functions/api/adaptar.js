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

const MODELO_PADRAO = "anthropic/claude-haiku-4.5";

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

// Alguns modelos ignoram o formato pedido e cercam o JSON com texto ou ```; pega só o objeto.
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
  if (!env.OPENROUTER_API_KEY) return json({ erro: "servidor_sem_chave" }, 500);
  if (env.CODIGO_ACESSO && request.headers.get("x-codigo-acesso") !== env.CODIGO_ACESSO) {
    return json({ erro: "codigo_invalido" }, 401);
  }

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

  const principal = (env.MODELO || MODELO_PADRAO).trim();
  const reserva = (env.MODELOS_RESERVA || "").split(",").map((s) => s.trim()).filter(Boolean);
  const modelos = [principal, ...reserva].slice(0, 3);
  // Modelos grátis em geral guardam ou usam os dados: ficam como "modo teste".
  const modoTeste = env.ZDR === "0" || modelos.some((id) => id.endsWith(":free"));

  let r;
  try {
    r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        "content-type": "application/json",
        "x-title": "Adaptador de atividades",
      },
      body: JSON.stringify({
        // "models" faz o OpenRouter tentar o próximo da lista se um falhar.
        models: modelos,
        max_tokens: 16000,
        // Modelos com raciocínio gastam o orçamento pensando; a tarefa não precisa de muito.
        reasoning: { effort: "low", exclude: true },
        temperature: 0.2,
        ...(modoTeste ? {} : { provider: { zdr: true, data_collection: "deny" } }),
        response_format: {
          type: "json_schema",
          json_schema: { name: "atividade_adaptada", strict: true, schema: SCHEMA },
        },
        messages: [{ role: "user", content: buildPrompt(campos) }],
      }),
    });
  } catch (error) {
    console.error("Falha de rede ao chamar o OpenRouter:", error);
    return json({ erro: "falha_ia" }, 502);
  }

  const corpo = await r.json().catch(() => null);
  if (!r.ok) {
    console.error(`OpenRouter ${r.status}:`, JSON.stringify(corpo?.error ?? corpo));
    if (r.status === 401) return json({ erro: "servidor_sem_chave" }, 500);
    if (r.status === 402) return json({ erro: "sem_creditos" }, 502);
    if (r.status === 429) return json({ erro: "limite" }, 429);
    if (r.status === 404 && !modoTeste) return json({ erro: "sem_provedor_privado" }, 502);
    return json({ erro: "falha_ia" }, 502);
  }

  const escolha = corpo?.choices?.[0];
  if (escolha?.finish_reason === "length") {
    const u = corpo?.usage ?? {};
    console.error(`modelo=${corpo?.model} cortado: saida=${u.completion_tokens} raciocinio=${u.completion_tokens_details?.reasoning_tokens ?? 0}`);
    return json({ erro: "resposta_longa", modelo: corpo?.model, tokens_saida: u.completion_tokens, tokens_raciocinio: u.completion_tokens_details?.reasoning_tokens ?? 0 }, 502);
  }
  try {
    const v = extrairJSON(String(escolha?.message?.content ?? ""));
    if (!valido(v)) throw new Error("formato inesperado");
    const alertas = checar(campos, v);
    console.log(`modelo=${corpo.model} tokens=${corpo.usage?.total_tokens ?? "?"} alertas=${alertas.map((a) => a.cod).join(",") || "-"}`);
    return json({ ...v, _alertas: alertas, _modo: modoTeste ? "teste" : "privado", _mascarados: mascarados });
  } catch (error) {
    console.error(`Resposta inválida de ${corpo?.model}:`, error.message);
    return json({ erro: "falha_ia" }, 502);
  }
}
