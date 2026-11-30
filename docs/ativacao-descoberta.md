# APIs gratuitas e ativação da descoberta

Esta é a configuração escolhida em 25/11/2026 para não pedir cartão nem permitir cobrança automática. Não ative planos pagos ou opções *pay as you go*. A implantação no Firebase foi interrompida: [Cloud Functions exige Blaze](https://firebase.google.com/docs/functions/faq-and-troubleshooting), e [Blaze exige uma conta de faturamento](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans). A função `discovery`, as credenciais Tavily/Telegram e o webhook foram configurados no Supabase Free em 28/11/2026.

## 1. Tavily: busca na rede

1. Abra [Tavily](https://app.tavily.com/) e crie uma conta no plano **Researcher / Free**. A [tabela de preços](https://www.tavily.com/pricing) informa 1.000 créditos por mês sem cartão. A [política de limites](https://help.tavily.com/articles/8298987937-billing-credits-usage-limits) diz que o plano gratuito interrompe as chamadas ao acabar a cota, sem cobrança, desde que você não habilite *pay as you go*.
2. No painel da Tavily, crie uma API key e guarde-a no seu gerenciador de senhas. Cadastre-a como segredo `TAVILY_API_KEY` da função Supabase. Não cole a chave na conversa, no frontend ou no Git.
3. O código usa a [Search API](https://docs.tavily.com/documentation/api-reference/endpoint/search) em modo `basic` (um crédito), até dez resultados por busca, sem resposta de IA nem texto integral. Filtra sites `gov.br`, `edu.br` e bancas selecionadas e só armazena URL e título na fila. A Tavily [permite uso comercial no plano gratuito](https://help.tavily.com/articles/5880393096-permitted-use-customer-applications) e [armazenamento de metadados de resultados](https://help.tavily.com/articles/1612400809-storing-caching-retaining-output). Isso não concede direitos sobre as provas dos sites encontrados.

## 2. Telegram: materiais encaminhados ao bot

1. Abra [@BotFather](https://t.me/BotFather) no Telegram, envie `/newbot` e siga as instruções para criar nome e usuário. O [Bot API](https://core.telegram.org/bots/api) não cobra por esse fluxo.
2. Guarde o token recebido no gerenciador de senhas. Cadastre-o como segredo `TELEGRAM_BOT_TOKEN` da função Supabase. Um segundo segredo aleatório de até 256 caracteres, com letras, números, `_` ou `-`, será usado em `TELEGRAM_WEBHOOK_SECRET`. Não coloque nenhum deles no frontend ou no Git.
3. Depois que o backend gratuito estiver implantado, conecte o webhook no painel de fontes. Envie `/id` em conversa privada com o bot; ele responde seu ID numérico. Autorize esse ID no backend. Para grupos, obtenha autorização dos administradores, adicione o bot e configure o ID do chat. O [modo de privacidade](https://core.telegram.org/bots/features#privacy-mode) limita o que bots veem em grupos.
4. O bot só guarda links oficiais e metadados de PDFs para revisão; não copia histórico de grupos nem publica questões automaticamente. O administrador pode pesquisar o texto, nome do arquivo, link ou ID do chat entre as mensagens já recebidas pelo bot. Não há busca geral em todo o Telegram.

## 3. Agendamento diário gratuito

1. O job `concurseiro-daily-discovery` foi criado no [Supabase Cron](https://supabase.com/docs/guides/cron) com `pg_cron` e `pg_net`. Ele chama a Edge Function todos os dias às 11:00 UTC, 08:00 em São Paulo, usando uma chave guardada no Supabase Vault. A execução de teste com a preferência ativa retornou HTTP 200 e dez links para análise.
2. Os cinco temas ativos são **Professor de Informática**, **Profissional de Apoio**, **Escrevente do TJ**, **Matemática e Português** e **Informática**. A função processa **um tema por dia em rodízio** e ignora chamadas repetidas no mesmo dia. Com a preferência desativada ou sem temas, o job não consome créditos Tavily. Com a preferência ativa, usa aproximadamente 30 créditos Tavily por mês. O administrador pode editar ou desligar esses temas no painel.

## 4. IA para organizar questões e ajudar alunos

As chaves Gemini, Groq e OpenRouter foram cadastradas em [Edge Function Secrets](https://supabase.com/dashboard/project/vgykwicsfguwlxztmiqp/settings/functions). Uma chamada curta ao modelo `gemini-3.5-flash-lite` respondeu HTTP 200. O [nível gratuito do Gemini](https://aistudio.google.com/docs/pricing) possui cotas e pode variar. O novo acervo e estudo inteligente tentam automaticamente Groq e OpenRouter Free após falha ou cota da Gemini. A presença das chaves foi conferida; a primeira importação real ainda precisa validar as respostas dos outros dois provedores. Não use modelos pagos nem compartilhe as chaves no chat.

## 5. Backend sem cartão

O site mantém Firebase Auth e funções antigas já publicadas. A descoberta, o bot, o novo acervo e o estudo inteligente usam o projeto Supabase Free `vgykwicsfguwlxztmiqp`. As migrações, Edge Functions, chaves Tavily/Telegram, webhook, ID do administrador e busca diária foram configurados. Um link enviado pelo administrador ao bot foi registrado, e a busca de teste encontrou dez links para análise. [Cloud Functions exige Blaze](https://firebase.google.com/docs/functions/faq-and-troubleshooting); nenhuma nova Function será implantada no Firebase sob a exigência de zero cartão. O assistente de IA dos simulados antigos ainda usa sua Function Firebase existente.

### Ativar o projeto Supabase

1. A migração `supabase/migrations/20261125000000_discovery.sql` já foi aplicada. Ela cria a fila de fontes, caixa de entrada do Telegram, preferências, registro de execuções e limite diário. Todas as tabelas têm RLS ativo e nenhuma política pública.
2. Em [Edge Function Secrets](https://supabase.com/dashboard/project/vgykwicsfguwlxztmiqp/settings/functions), `TAVILY_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `DISCOVERY_CRON_KEY` e `TELEGRAM_ALLOWED_USER_IDS` já estão cadastrados. `TELEGRAM_ALLOWED_CHAT_IDS` é opcional, para grupos autorizados. Os segredos `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são [fornecidos automaticamente pelo Supabase](https://supabase.com/docs/guides/functions/secrets). Não use chave secreta no navegador.
3. A função `discovery` já foi publicada. Para republicar, use `supabase functions deploy discovery --project-ref vgykwicsfguwlxztmiqp --use-api --no-verify-jwt`. A configuração `verify_jwt = false` em `supabase/config.toml` é necessária porque o site envia tokens Firebase; a função verifica assinatura, projeto e permissão de administrador antes de acessar o banco.
4. O recebimento do link pelo bot e a busca diária já foram confirmados. Entre como administrador no site, abra **Fontes para análise** para revisar os dez candidatos de teste, mudar os temas ou desativar a pesquisa diária. A busca manual também está na mesma tela.

O frontend chama `https://vgykwicsfguwlxztmiqp.supabase.co/functions/v1/discovery` por padrão. Se mudar de projeto, ajuste `VITE_DISCOVERY_ENDPOINT` no ambiente de build. O endereço público do projeto não é uma credencial. A chave Tavily e o token Telegram ficam somente nos segredos da Edge Function.

Antes de publicar provas ou questões para venda, confirme a licença da fonte original, o gabarito e a transcrição. Resultados da Tavily são pistas para análise, não autorização de republicação.

## Assistente automático de acervo

O Supabase Cron chama `ingest` a cada 15 minutos. A rotina procura PDFs HTTPS de órgãos ou bancas na fila, baixa um caderno de prova, extrai o texto e processa até quatro questões por chamada. Os dados ficam em `catalog_papers` e `catalog_questions` como **rascunhos privados**. Gemini, Groq e OpenRouter são tentados nessa ordem de preferência; quando todas as chaves configuradas atingem a cota, o ciclo para. Também para após dez provas completas ou quando termina a fila elegível.

No painel do administrador, abra **Fontes → Assistente automático**. Ali é possível acompanhar lotes, pausar, tentar novamente, descartar e processar um bloco imediatamente. A próxima rodada só é liberada depois de publicar a prova e pelo menos uma questão de cada lote pronto, sem questões ainda em rascunho, ou de descartar o lote. `ingest_control` e `ingest_jobs` têm RLS sem acesso público; ações administrativas verificam a assinatura e o direito de administrador no token Firebase. O agendamento usa o segredo do Supabase Vault, fora do navegador.

A IA transcreve e classifica questões, mas **não cria gabarito nem justificativa sem fonte verificável**. Alternativas, imagens, metadados e direitos precisam de revisão. Questões com avisos, sem gabarito ou sem justificativa não passam pela validação de publicação. A rotina não publica nada sozinha. PDFs digitalizados como imagem, sem texto selecionável, entram como falha para análise manual.
