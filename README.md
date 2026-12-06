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
   - `ZDR` — opcional. Com modelo pago, o site exige provedor sem retenção de dados (`zdr: true`). Use `0` só para desligar essa exigência. Modelos `:free` rodam sempre em "modo teste", com aviso na tela.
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

## Como a adaptação funciona (v2)

Baseado no relatório de pesquisa "Adaptação de atividades inclusivas":

- **Formulário por barreiras.** O diagnóstico é só um atalho na tela e não vai para a IA. "O que a atividade avalia" é obrigatório.
- **Preserva a habilidade.** Cada questão original vira uma adaptada (`origem`), classificada como acomodação, modificação (só se prevista no PEI) ou enriquecimento.
- **Catálogo fechado de estratégias.** As etiquetas de evidência ficam em `public/prompt.js` (`CATALOGO`), não são escritas pelo modelo.
- **Checagens automáticas A1–A16** (`checar` em `public/prompt.js`). A tela mostra no máximo 3 alertas, como perguntas. A16 remove mitos (fonte para dislexia, papel colorido, "cansaço visual").
- **Mascaramento** de CPF, e-mail, telefone e "nome: ..." antes do envio (A9).
- **Leitura de foto ou print** (`/api/transcrever`): a imagem é reduzida no navegador, a IA transcreve e a professora confere o texto antes de adaptar. Usa `MODELO_VISAO` (opcional) ou `MODELO`; o modelo precisa aceitar imagens.
- **Saída em 3 partes:** folha do aluno, folha da professora e registro de aplicação.

## Relatórios descritivos (`/relatorios.html`)

Fases 1 e 2 do módulo de relatórios individuais (educação infantil e anos iniciais):

- **Turmas, alunos e anotações** ficam só no navegador (IndexedDB), nunca no servidor. A professora anota observações curtas por criança e por campo de experiência da BNCC (infantil) ou componente (anos iniciais); a tela mostra quais áreas ainda estão sem anotação.
- **Estrelas por competência:** cada turma tem competências por campo/área (uma geral por área, mais as que a professora criar). A cada período ela marca de 1 a 4 estrelas por criança (Iniciando, Em desenvolvimento, Faz com apoio ocasional, Faz com autonomia) e vê o resumo da turma. Etapas: educação infantil, anos iniciais, anos finais e ensino médio (áreas do conhecimento da BNCC + projeto de vida).
- **Backup** em arquivo JSON, com senha opcional (PBKDF2 + AES-GCM no navegador), e lembrete após 30 dias sem backup.
- **Meu estilo** (`/api/estilo`): a professora envia um relatório antigo (.docx, .pdf, .txt, texto colado ou foto). O navegador troca nomes por `[CRIANÇA]` (nomes cadastrados + palavras com cara de nome, que ela confere), ela confirma, e a IA devolve um guia de estilo editável (tom, pessoa verbal, estrutura, expressões típicas, um trecho curto). O relatório-modelo não é guardado; linguagem de falta ou comparação não entra no estilo.
- **Relatório** (`/api/relatorio`, fase 3): escolhe turma, período, criança, público (escola ou família), estilo e intervalo de datas. O quadro de estrelas pode ser alterado ali mesmo. O navegador troca o nome da criança por `[CRIANÇA]` e os de outros alunos por `[COLEGA]` antes de enviar; a IA escreve parágrafos ligados às anotações de origem (`fontes`). Checagens (`checarRelatorio` em `public/relatorios-comum.js`) rodam no servidor e a cada edição: linguagem de falta, rótulos, diagnóstico, comparação, número de estrelas no texto, parágrafo sem fonte, cópia do trecho-modelo e áreas sem registro. O rascunho fica salvo no aparelho; se as estrelas mudarem depois de gerar, a tela avisa. Exporta para impressão/PDF e copia com formatação para Word/Google Docs, com o quadro de estrelas opcional.
- **Apelidos:** cada aluno pode ter apelidos (ex.: Aninha). Nome completo, partes do nome e apelidos são trocados por `[CRIANÇA]`/`[COLEGA]` antes de qualquer envio, e também entram na anonimização do relatório-modelo.
- **Compartilhar estilo:** "Exportar" baixa um arquivo `.json` só com o guia de estilo (sem turmas, nomes ou anotações). "Importar" abre o guia para revisão antes de salvar, troca nomes cadastrados por `[CRIANÇA]` e aponta palavras com cara de nome no trecho de exemplo.
