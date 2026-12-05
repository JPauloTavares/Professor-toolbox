# Adaptador de atividades

Protótipo: a professora cola uma atividade, descreve o perfil do aluno (TEA, TDAH, dislexia...) sem dizer o nome
e recebe uma versão adaptada pronta para imprimir, com notas explicando cada adaptação.

- `public/` — a página (HTML estático) e `prompt.js` (prompt e formato da resposta, usados pela página e pelo servidor)
- `functions/api/adaptar.js` — Cloudflare Pages Function que chama a IA pelo OpenRouter; a chave nunca vai para o navegador

## Publicar na Cloudflare Pages (grátis)

1. Crie uma conta em https://dash.cloudflare.com e vá em **Workers & Pages → Create → Pages → Connect to Git**.
2. Escolha este repositório. Configuração do build:
   - Framework preset: **None**
   - Build command: *(vazio)*
   - Build output directory: `public`
3. Em **Settings → Variables and Secrets** (ambiente Production), adicione:
   - `OPENROUTER_API_KEY` — tipo **Secret**. Crie uma chave só para este site em https://openrouter.ai/settings/keys
     e defina um **limite de crédito** nela, para o gasto nunca passar do que você quer.
   - `MODELO` — opcional. Id do modelo no OpenRouter (padrão: `anthropic/claude-haiku-4.5`).
     Copie o id exato da página do modelo em https://openrouter.ai/models
   - `MODELOS_RESERVA` — opcional. Até 2 ids separados por vírgula, usados se o principal falhar.
   - `CODIGO_ACESSO` — opcional, mas recomendado no piloto: só quem tiver o código consegue gerar adaptações.
4. Faça um novo deploy (Deployments → Retry deployment) para as variáveis valerem.
   Trocar o modelo depois é só mudar `MODELO` e fazer um novo deploy, sem mexer no código.

Cada `git push` na branch principal publica automaticamente.

## Rodar localmente

```bash
npm install
printf 'OPENROUTER_API_KEY=sk-or-...\nCODIGO_ACESSO=teste\n' > .dev.vars   # não vai para o git
npm run dev   # http://localhost:8788
```

## Custos e privacidade

- Uma adaptação usa por volta de 2 a 4 mil tokens no total. O custo depende do modelo escolhido:
  veja o preço por milhão de tokens na página do modelo no OpenRouter e o gasto real em https://openrouter.ai/activity
- O log da função (Cloudflare → Deployments → Functions → Logs) mostra o modelo usado e os tokens de cada pedido.
- O texto da atividade vai para o provedor do modelo e não é guardado pelo site. Oriente a não colocar nome de aluno.
