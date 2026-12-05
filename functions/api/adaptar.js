// Cloudflare Pages Function: POST /api/adaptar
// Recebe os campos do formulário, monta o prompt no servidor e chama a API do Claude.
// Variáveis de ambiente (configure no painel da Cloudflare, nunca no código):
//   ANTHROPIC_API_KEY  (obrigatória, marque como "Secret")
//   CODIGO_ACESSO      (opcional: se definida, só quem souber o código consegue usar)
import Anthropic from "@anthropic-ai/sdk";
import { buildPrompt, limparCampos, SCHEMA } from "../../public/prompt.js";

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return json({ erro: "servidor_sem_chave" }, 500);
  if (env.CODIGO_ACESSO && request.headers.get("x-codigo-acesso") !== env.CODIGO_ACESSO) {
    return json({ erro: "codigo_invalido" }, 401);
  }

  let campos;
  try {
    campos = limparCampos(await request.json());
  } catch {
    return json({ erro: "pedido_invalido" }, 400);
  }
  if (!campos.atividade || !campos.perfis.length) return json({ erro: "campos_faltando" }, 400);

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: buildPrompt(campos) }],
    });

    if (response.stop_reason === "refusal") return json({ erro: "recusado" }, 422);
    if (response.stop_reason === "max_tokens") return json({ erro: "resposta_longa" }, 502);

    const texto = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    return json(JSON.parse(texto));
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json({ erro: "limite" }, 429);
    if (error instanceof Anthropic.AuthenticationError) return json({ erro: "servidor_sem_chave" }, 500);
    if (error instanceof Anthropic.APIError) {
      console.error(`Claude API ${error.status}:`, error.message);
      return json({ erro: "falha_ia" }, 502);
    }
    console.error("Erro inesperado:", error);
    return json({ erro: "falha_ia" }, 502);
  }
}
