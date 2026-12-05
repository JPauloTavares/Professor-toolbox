// Utilidades compartilhadas pelas funções em functions/api (arquivos com "_" não viram rota).
export const MODELO_PADRAO = "anthropic/claude-haiku-4.5";

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

// Devolve uma Response de erro, ou null se o pedido pode seguir.
export function barrar(request, env) {
  if (!env.OPENROUTER_API_KEY) return json({ erro: "servidor_sem_chave" }, 500);
  if (env.CODIGO_ACESSO && request.headers.get("x-codigo-acesso") !== env.CODIGO_ACESSO) {
    return json({ erro: "codigo_invalido" }, 401);
  }
  return null;
}

export function escolherModelos(env, principalVar = "MODELO") {
  const principal = (env[principalVar] || env.MODELO || MODELO_PADRAO).trim();
  const reserva = (env.MODELOS_RESERVA || "").split(",").map((s) => s.trim()).filter(Boolean);
  const modelos = [principal, ...reserva].slice(0, 3);
  // Modelos grátis em geral guardam ou usam os dados: ficam como "modo teste".
  const modoTeste = env.ZDR === "0" || modelos.some((id) => id.endsWith(":free"));
  return { modelos, modoTeste };
}

// Chama o OpenRouter. Devolve { corpo } ou { erro: Response }.
export async function chamarIA(env, { modelos, modoTeste, ...corpoPedido }) {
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
        // Modelos com raciocínio gastam o orçamento pensando; estas tarefas não precisam.
        reasoning: { enabled: false },
        temperature: 0.2,
        ...(modoTeste ? {} : { provider: { zdr: true, data_collection: "deny" } }),
        ...corpoPedido,
      }),
    });
  } catch (error) {
    console.error("Falha de rede ao chamar o OpenRouter:", error);
    return { erro: json({ erro: "falha_ia" }, 502) };
  }
  const corpo = await r.json().catch(() => null);
  if (!r.ok) {
    console.error(`OpenRouter ${r.status}:`, JSON.stringify(corpo?.error ?? corpo));
    if (r.status === 401) return { erro: json({ erro: "servidor_sem_chave" }, 500) };
    if (r.status === 402) return { erro: json({ erro: "sem_creditos" }, 502) };
    if (r.status === 429) return { erro: json({ erro: "limite" }, 429) };
    if (r.status === 404 && !modoTeste) return { erro: json({ erro: "sem_provedor_privado" }, 502) };
    return { erro: json({ erro: "falha_ia" }, 502) };
  }
  const escolha = corpo?.choices?.[0];
  if (escolha?.finish_reason === "length") {
    const u = corpo?.usage ?? {};
    console.error(`modelo=${corpo?.model} cortado: saida=${u.completion_tokens}`);
    return { erro: json({ erro: "resposta_longa", modelo: corpo?.model }, 502) };
  }
  return { corpo, texto: String(escolha?.message?.content ?? "") };
}
