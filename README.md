# Adaptador de atividades

Protótipo: a professora cola uma atividade, descreve o perfil do aluno (TEA, TDAH, dislexia...) sem dizer o nome
e recebe uma versão adaptada pronta para imprimir, com notas explicando cada adaptação.

- `public/` — a página (HTML estático) e `prompt.js` (prompt e formato da resposta, usados pela página e pelo servidor)
- `functions/api/adaptar.js` — Cloudflare Pages Function que chama a API do Claude; a chave nunca vai para o navegador

## Publicar na Cloudflare Pages (grátis)

1. Crie uma conta em https://dash.cloudflare.com e vá em **Workers & Pages → Create → Pages → Connect to Git**.
2. Escolha este repositório. Configuração do build:
   - Framework preset: **None**
   - Build command: *(vazio)*
   - Build output directory: `public`
3. Em **Settings → Variables and Secrets** (ambiente Production), adicione:
   - `ANTHROPIC_API_KEY` — tipo **Secret** (crie em https://console.anthropic.com → API Keys)
   - `CODIGO_ACESSO` — opcional, mas recomendado no piloto: só quem tiver o código consegue gerar adaptações
4. Faça um novo deploy (Deployments → Retry deployment) para as variáveis valerem.
5. Na Anthropic Console, defina um **limite de gasto mensal** (Settings → Limits) para não ter surpresa.

Cada `git push` na branch principal publica automaticamente.

## Rodar localmente

```bash
npm install
printf 'ANTHROPIC_API_KEY=sk-ant-...\nCODIGO_ACESSO=teste\n' > .dev.vars   # não vai para o git
npm run dev   # http://localhost:8788
```

## Custos e privacidade

- Modelo: `claude-opus-5-5` com esforço baixo. Uma adaptação típica usa poucos milhares de tokens,
  algo na casa de alguns centavos de dólar. Confira o uso real na Console antes de abrir para muita gente.
- O texto da atividade vai para a API da Anthropic e não é guardado pelo site. Oriente a não colocar nome de aluno.
