# Adaptador de atividades

Protótipo: a professora cola uma atividade, descreve o perfil do aluno (TEA, TDAH, dislexia...) sem dizer o nome
e recebe uma versão adaptada pronta para imprimir, com notas explicando cada adaptação.

- `public/` — a página (HTML estático) e `prompt.js` (prompt e formato da resposta, usados pela página e pelo servidor)
- `functions/api/adaptar.js` — Cloudflare Pages Function que chama a IA pelo OpenRouter; a chave nunca vai para o navegador

## Publicar na Cloudflare Pages (grátis)

O projeto `professor-toolbox` já existe na Cloudflare e o deploy é feito pelo GitHub Actions
(`.github/workflows/deploy.yml`) a cada push na `main`, ou manualmente em Actions → Run workflow.

Configuração única:

1. **GitHub** → Settings → Secrets and variables → Actions → New repository secret:
   `CLOUDFLARE_API_TOKEN` com um token da Cloudflare com *Account → Cloudflare Pages → Edit*.
2. **Cloudflare** → Workers & Pages → professor-toolbox → Settings → Variables and Secrets (Production):
   - `OPENROUTER_API_KEY` — tipo **Secret**. Crie uma chave só para este site em https://openrouter.ai/settings/keys
     com **limite de crédito**.
   - `CODIGO_ACESSO` — já cadastrado; troque quando quiser.
   - `MODELO` — opcional. Id do modelo no OpenRouter (padrão: `anthropic/claude-haiku-4.5`), copiado de https://openrouter.ai/models
   - `MODELOS_RESERVA` — opcional. Até 2 ids separados por vírgula, usados se o principal falhar.
3. Depois de mudar variáveis, rode o workflow de novo (Actions → Deploy no Cloudflare Pages → Run workflow).

Site: https://professor-toolbox.pages.dev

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
