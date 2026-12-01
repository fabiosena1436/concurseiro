# Concurseiro

Aplicação web em português do Brasil para consultar provas anteriores de concursos, resolver questões revisadas e acompanhar a prática. O produto também gera exercícios e simulados autorais com IA. Questões do acervo têm uma prova de origem e passam por curadoria. Questões geradas têm origem identificada como IA e podem conter erros.

O frontend é uma SPA em React, TypeScript, Vite e Material UI. O Firebase fornece identidade, perfil, suporte e o simulador legado. O Supabase guarda o acervo atual, os PDFs, os treinos do acervo, o estudo inteligente e a fila de importação. O mesmo UID do Firebase identifica o candidato nos dois backends.

## Jornadas de estudo

| Jornada | O que o candidato faz | Onde fica o resultado |
| --- | --- | --- |
| **Questões e provas do acervo** | Consulta metadados, PDFs, gabaritos disponíveis e questões publicadas sem login. No detalhe da questão pode revelar a correção. Com login, monta um treino de 1 a 50 questões e pode pedir até 20 dicas de IA por dia. | Edge `catalog` e Postgres `catalog_attempts`. O treino guarda uma cópia das questões usadas e é corrigido no servidor. O histórico fica em `/treinos`. |
| **Concurseiro Inteligente** | Em `/estudo-inteligente/gerar`, informa concurso, disciplina e, opcionalmente, assunto e trecho do edital. Gera de 1 a 40 questões. O Modo Aprendizado corrige à medida que a pessoa confirma respostas. O Modo Prova salva a seleção automaticamente, mostra a correção na entrega e tem prazo de seis minutos por questão registrado no servidor. | Edge `study` e Postgres `study_sessions`, `study_profiles`, `study_stats` e `study_usage`. A geração tem cota própria de três para contas sem desbloqueio. |
| **Simulado autoral legado** | Em `/criar-simulado`, gera 10 questões por matéria ou edital. O cronômetro de 60 minutos e o progresso durante a resolução ficam no navegador. A entrega chama uma Cloud Function para calcular a nota. | Firebase Functions e Firestore `exams` e `results`. A cota de três gerações para contas sem desbloqueio é a do legado. O histórico fica em `/dashboard`. |

O acervo é a entrada pública principal. As listagens públicas são paginadas em lotes de 20. A rota `/provas` oferece busca por título e filtros provenientes de todas as provas publicadas. Os filtros aplicados ficam na URL. A busca usa o primeiro termo válido e considera até oito palavras distintas do início do título. O estudo inteligente tem restrição para conteúdo jurídico na geração. Consulte os limites no código antes de prometer suporte a uma disciplina ou formato. [Filtros](supabase/functions/_shared/catalogCore.mjs) · [Lista de provas](src/pages/PaperBrowser.tsx) · [Geração de estudo](supabase/functions/study/index.ts)

## Mapa de rotas

O roteador define o componente ativo e as guardas de navegação. Parta dele para localizar a tela, pois existem implementações antigas e componentes de detalhe com nomes semelhantes aos das listagens. [Roteador](src/routes/index.tsx)

Ao entrar para usar um recurso protegido ou iniciar um treino por questões filtradas, o login mantém o destino interno e os filtros. A ação original fica disponível após o retorno. Se a conta foi criada e o perfil falhou, o cadastro permite salvar os dados do perfil na sessão existente. [Guarda de navegação](src/components/common/ProtectedRoute.tsx) · [Login](src/pages/Login.tsx) · [Cadastro](src/pages/Signup.tsx)

| Acesso | Rotas | Componentes ativos |
| --- | --- | --- |
| Público | `/`, `/about` | [Home](src/pages/Home.tsx) e [About](src/pages/About.tsx) |
| Público | `/provas`, `/provas/:id` | [PaperBrowser](src/pages/PaperBrowser.tsx) para a lista e [PaperDetails](src/pages/PaperCatalog.tsx) para o detalhe |
| Público | `/questoes`, `/questoes/:id` | [QuestionBrowser](src/pages/QuestionBrowser.tsx) para a lista e [BankQuestionDetails](src/pages/QuestionCatalog.tsx) para o detalhe |
| Público | `/login`, `/signup` | [Login](src/pages/Login.tsx) e [Signup](src/pages/Signup.tsx) |
| Com login | `/treinos`, `/treinos/:id` | [BankHistory e BankTraining](src/pages/QuestionCatalog.tsx) |
| Com login | `/estudo-inteligente`, `/estudo-inteligente/gerar`, `/estudo-inteligente/sessao/:id` | [StudyHub](src/pages/StudyHub.tsx) para a entrada e [IntelligentStudy](src/pages/IntelligentStudy.tsx) para geração e sessão |
| Com login | `/criar-simulado`, `/simulado/:id`, `/resultados/:id` | [ExamCreator](src/pages/ExamCreator.tsx), [Exam](src/pages/Exam.tsx) e [Results](src/pages/Results.tsx) |
| Com login | `/dashboard`, `/suporte` | [Dashboard](src/pages/Dashboard.tsx) e [Support](src/pages/Support.tsx) |
| Administrador | `/admin`, `/admin/acervo` | [AdminDashboard](src/pages/AdminDashboard.tsx) para usuários, suporte e provedor do legado. [AdminCatalog](src/pages/AdminCatalog.tsx) para provas, questões, taxonomia, fontes e importação. |

## Arquitetura e contratos

| Área | Ponto de entrada | Fonte dos dados |
| --- | --- | --- |
| Aplicação web | [main.tsx](src/main.tsx), [App.tsx](src/App.tsx), [rotas](src/routes/index.tsx) e [navegação](src/components/layout/Header.tsx) | Tipos de interface em [src/types](src/types). O Vite gera `dist/` e a Vercel encaminha URLs da SPA para `index.html`. [Configuração Vercel](vercel.json) |
| Identidade, perfil e suporte | [Firebase SDK](src/services/firebase.ts), [useAuth](src/hooks/useAuth.ts) e [firestoreService](src/services/firestoreService.ts) | Firebase Auth e Firestore `users` e `messages`. Regras de perfil, suporte, resultados e exames em [firestore.rules](firestore.rules). |
| Simulado e operação legados | [aiService](src/services/aiService.ts), [aiAdminService](src/services/aiAdminService.ts), [adminService](src/services/adminService.ts) e [Firebase Functions](functions/src/index.ts) | Firestore `exams`, `results`, `users` e `systemSettings/ai`. O provedor ativo e o limite de geração do legado são tratados nesse backend. |
| Acervo e treino revisado | [catalogService](src/services/catalogService.ts), [tipos](src/types/catalog.ts), [Edge catalog](supabase/functions/catalog/index.ts) e [regras do catálogo](supabase/functions/_shared/catalogCore.mjs) | Postgres `catalog_*`, com o bucket privado `catalog-pdfs` para provas e gabaritos. A publicação gera revisão de questão. A entrega do treino usa a RPC `save_catalog_attempt`. [Migração](supabase/migrations/20261128000001_catalog.sql) |
| Estudo inteligente | [studyService](src/services/studyService.ts), [tipos](src/types/study.ts), [Edge study](supabase/functions/study/index.ts) e [regras de estudo](supabase/functions/_shared/studyCore.mjs) | Postgres `study_*`. Usa o UID do Firebase e consulta `users.isUnlocked` para aplicar a cota. As RPCs SQL tratam resposta, marcação e entrega. [Migração](supabase/migrations/20261128000000_study.sql) |
| Fontes, Telegram e ingestão | [SourceDiscovery](src/pages/SourceDiscovery.tsx), [AutonomousIngest](src/pages/AutonomousIngest.tsx), [Edge discovery](supabase/functions/discovery/index.ts) e [Edge ingest](supabase/functions/ingest/index.ts) | Postgres `source_candidates`, `telegram_inbox`, `discovery_*` e `ingest_*`. A ingestão também grava rascunhos no catálogo e PDFs no bucket privado. [Migrações](supabase/migrations) |

As quatro Edge Functions recebem chamadas da SPA em JSON por `POST`, com `{"data":{"action":"…"}}` no corpo e o token Firebase em `Authorization: Bearer …` quando a ação exige autenticação. O sucesso usa `{"data":…}` e o erro usa `{"error":{"message":"…"}}`. Há contratos próprios para leitura de PDF, webhook e Cron. O `verify_jwt` do gateway está desativado porque a verificação pertinente acontece nos handlers. [Clientes Edge](src/services/catalogService.ts) · [Configuração Supabase](supabase/config.toml)

As guardas React orientam a navegação. A autorização vem dos handlers, das regras Firestore e dos privilégios no Postgres. A claim `admin: true` protege o acervo e o painel. Algumas operações Firebase também têm verificação de `ADMIN_EMAILS`. `grantAdminAccess` concede a claim a endereços autorizados e o token precisa ser renovado para refletir a alteração. A geração reserva `generationCount` no servidor e a alteração de `isUnlocked` é administrativa. [Regras](firestore.rules) · [Concessão e operações Firebase](functions/src/index.ts)

Há exportações Firebase antigas de catálogo, PDFs, Telegram e descoberta. Para localizar a integração usada hoje pelo navegador, confirme a URL e o serviço importado pela rota. [Exportações Firebase](functions/src/index.ts) · [Cliente do acervo atual](src/services/catalogService.ts)

## Curadoria e publicação

1. **Receber a fonte.** A aba Fontes aceita até 100 registros tabulados por lote, busca via Tavily e consulta a caixa de entrada do bot. A caixa lista mensagens recebidas pelo bot e seus metadados. A ingestão automática tenta buscar PDFs elegíveis e gera rascunhos que ficam na fila de revisão. [Painel de fontes](src/pages/SourceDiscovery.tsx) · [Descoberta](supabase/functions/discovery/index.ts)
2. **Importar o conteúdo.** A aba Importar PDF com IA extrai texto no navegador. A extração manual aceita PDF de até 20 MB e 250 páginas com camada de texto. Para um documento digitalizado, reconheça o texto por OCR em um fluxo apropriado e cole o resultado na aba Questões. O importador manual reaproveita rascunhos de blocos de texto já registrados. [Extração PDF](src/services/pdfText.ts) · [Separação de blocos](src/services/paperText.ts) · [Importação](supabase/functions/catalog/index.ts)
3. **Revisar prova e questões.** Confira a origem, o texto base, o enunciado, as alternativas, o gabarito final, a classificação e a justificativa. A IA auxilia na transcrição e na formulação de justificativas. A decisão editorial é do administrador. Material com imagem, fórmula ou tabela incompleta fica em revisão. [Revisão por prova](src/pages/PaperReview.tsx) · [Gabaritos de referência](src/services/verifiedAnswerKeys.ts)
4. **Publicar.** A prova exige metadados, PDF válido e confirmação do direito de disponibilizar o arquivo. A questão exige prova publicada, resposta confirmada, classificação, justificativa e ausência de avisos pendentes. Os PDFs são acessados pela API, que autoriza a leitura e fornece URL temporária. [Validação e PDF](supabase/functions/catalog/index.ts)

Na **Central do acervo → Revisar provas**, abra a prova e selecione **Revisar** em qualquer rascunho. A estação lista o que falta em cada questão. **Salvar rascunho** guarda o progresso. **Aprovar** abre a conferência final de uma questão. Para aprovar várias, selecione as prontas e confirme o lote. A publicação da prova, quando necessária, e das questões selecionadas é transacional. Se outro administrador tiver editado um item, recarregue a revisão para conferir a versão atual. [Estação de revisão](src/pages/PaperReview.tsx) · [Migração editorial](supabase/migrations/20261201000000_catalog_editorial.sql)

A taxonomia padroniza grafias de bancas, concursos, órgãos, tipos, cargos, escolaridade, matérias e assuntos. A busca automática está declarada no SQL para 11:00 UTC, 08:00 em São Paulo. A ingestão tem agendamento declarado a cada 15 minutos. São as configurações versionadas. Para saber se os jobs e webhooks estão ativos, verifique o ambiente correspondente. [Cron de descoberta](supabase/migrations/20261128000003_discovery_cron.sql) · [Cron de ingestão](supabase/migrations/20261128000007_autonomous_ingest.sql)

## Desenvolvimento local

Use **Node.js 22.13 ou superior na linha 22** para acompanhar o runtime das Cloud Functions e os requisitos do Vite e do PDF.js nos locks. O frontend e as Cloud Functions têm dependências separadas. [Lock do frontend](package-lock.json) · [Lock das Functions](functions/package-lock.json) · [Runtime Firebase](firebase.json)

```bash
npm ci
npm --prefix functions ci
```

Crie `.env` na raiz a partir de [`.env.example`](.env.example). Preencha a configuração pública do app Firebase de teste. Para as Edge Functions, informe explicitamente as quatro URLs do ambiente ou dos mocks.

| Variáveis de frontend | Uso |
| --- | --- |
| `VITE_API_KEY`, `VITE_AUTH_DOMAIN`, `VITE_PROJECT_ID`, `VITE_STORAGE_BUCKET`, `VITE_MESSAGING_SENDER_ID`, `VITE_APP_ID` | O SDK Firebase exige as seis para inicializar a aplicação. [Inicialização](src/services/firebase.ts) |
| `VITE_CATALOG_ENDPOINT`, `VITE_STUDY_ENDPOINT`, `VITE_DISCOVERY_ENDPOINT`, `VITE_INGEST_ENDPOINT` | URLs completas das quatro Edge Functions. Inclua `VITE_INGEST_ENDPOINT` manualmente, pois ela é lida pelo cliente e está ausente do arquivo de exemplo. [Catálogo, descoberta e ingestão](src/services/catalogService.ts) · [Estudo](src/services/studyService.ts) |

```bash
npm run dev
```

Abra a URL impressa pelo Vite. Esse comando inicia a SPA. Os exemplos e valores de reserva das Edge Functions apontam para o projeto hospedado. Algumas chamadas Firebase e a audiência dos tokens nas Edge Functions também estão fixadas no código. Antes de clicar em gerar, salvar, importar ou publicar, confirme o destino efetivo de cada chamada. Use mocks para os fluxos de interface ou prepare um ambiente de integração dedicado com a configuração de autenticação correspondente. [Autenticação do frontend](src/hooks/useAuth.ts) · [Chamadas Firebase](src/services/aiService.ts) · [Validação de identidade na Edge](supabase/functions/catalog/index.ts)

Para testar regras Firebase, use o Firebase Emulator Suite e Java 21 na configuração local. Para servir Edge Functions localmente, use a Supabase CLI e um runtime Docker compatível. Confira projeto, audiência, Storage e segredos antes de rodar o fluxo completo. As migrações Cron contêm destinos fixos e precisam ser revisadas antes de aplicação em outro ambiente. [Emulador Firestore](https://firebase.google.com/docs/emulator-suite/connect_firestore) · [Ambiente de Edge Functions](https://supabase.com/docs/guides/functions/development-environment)

### Configuração no servidor

| Serviço | Variáveis |
| --- | --- |
| Firebase Functions | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` e `ADMIN_EMAILS`. Para configuração local por projeto, o arquivo `functions/.env.<id-do-projeto>` é ignorado pelo Git. [Parâmetros](functions/src/index.ts) |
| IA nas Edge Functions | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` e a preferência opcional `STUDY_AI_PROVIDER`. As operações com fallback tentam provedores configurados, na ordem padrão Gemini, Groq e OpenRouter. [Integração](supabase/functions/_shared/ai.mjs) |
| Supabase | `SUPABASE_URL` e credencial de serviço do runtime. `discovery` lê `SUPABASE_SERVICE_ROLE_KEY`. `catalog`, `study` e `ingest` também reconhecem a chave padrão em `SUPABASE_SECRET_KEYS`. [Configuração](supabase/config.toml) |
| Descoberta e automação | `TAVILY_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_ALLOWED_USER_IDS`, `TELEGRAM_ALLOWED_CHAT_IDS` e `DISCOVERY_CRON_KEY`. Os agendamentos usam o segredo correspondente no Supabase Vault. [Integração](supabase/functions/discovery/index.ts) · [Agendamento](supabase/migrations/20261128000003_discovery_cron.sql) |

Mantenha credenciais de serviço, tokens de bot e chaves de IA no backend. O Vite incorpora variáveis `VITE_` no código distribuído ao navegador. O provedor do simulador legado é selecionado no painel Firebase do produto. A preferência e o fallback das Edge Functions são configurados separadamente. Planos, custos e disponibilidade dos modelos dependem das contas e devem ser verificados no ambiente de operação. [Instruções de configuração segura](USER_INSTRUCTIONS.md)

## Verificação

Execute os comandos a partir da raiz.

```bash
npm run type-check
npm run lint
npm run build
npm --prefix functions test
```

O script `npm run type-check` verifica a aplicação e a configuração do Vite pelos dois projetos TypeScript. O envio do simulado representa respostas em branco com `null`. Esse contrato foi ajustado após a auditoria de 01/12/2026. O lint cobre o frontend e a configuração do Vite. O teste de Functions inclui a compilação do backend Firebase. [Scripts](package.json) · [Validação histórica da auditoria](docs/auditoria-projeto.md#verificações-na-revisão)

As suítes de banco estão em [supabase/tests](supabase/tests). Execute-as após instalar o esquema em um banco descartável. Mudanças em Edge Functions também pedem checagem no runtime Deno e teste HTTP com a autenticação adequada. Para validar uma mudança de produto, percorra a rota inteira com o perfil correspondente e dados sintéticos. Inclua erro de rede, ausência de dados e repetição de envios quando a mudança tocar gravação.

Para publicar uma versão com novos contratos de revisão e salvamento, valide primeiro em homologação. A sequência é **migrações Supabase → Edge Functions → Cloud Functions do Firebase que forem afetadas → frontend**. Ativar a interface antes dos serviços correspondentes pode enviar uma ação que o ambiente ainda não reconhece. Confira aprovação de um rascunho sintético, leitura pública da prova, retomada do treino e entrega repetida do mesmo simulado no ambiente preparado. [Migrações](supabase/migrations) · [Edge Functions](supabase/functions) · [Firebase Functions](functions/src/index.ts)

## Antes de alterar o projeto com uma IA

1. **Identifique o fluxo e a rota ativa.** Confira qual dos três modos de estudo a solicitação menciona. Se houver nomes de arquivos semelhantes, siga o import do roteador.
2. **Siga o contrato até os dados.** Leia a tela, o serviço em `src/services`, o tipo em `src/types`, o handler e a regra ou migração que grava o estado. Nas alterações de catálogo, confira também a curadoria e a exibição pública.
3. **Confira o estado conhecido.** Consulte a auditoria para distinguir comportamento atual, falhas registradas e propostas. Preserve contratos, acesso e histórico ao corrigir uma parte do fluxo.
4. **Valide no ambiente correspondente.** Use dados fictícios, informe o que foi checado e registre o que depende de homologação. Alinhe qualquer migração ou implantação de produção com o responsável pelo projeto.

### Modelo de pedido

> Leia o README e siga a rota ativa de **[página ou fluxo]** até o serviço e o backend. Quero **[comportamento esperado]**. Antes de editar, confirme de onde vêm os dados e quais contratos e históricos precisam ser preservados. Ao terminar, mostre os arquivos alterados, os testes executados e as pendências de validação.

## Documentação complementar

- [Auditoria técnica e de produto](docs/auditoria-projeto.md) com prioridades, decisões e critérios de aceite.
- [Auditoria do frontend](docs/auditoria-frontend.md) com o inventário das rotas, interações e problemas de experiência.
- [Auditoria do backend](docs/auditoria-backend.md) com as ações das APIs, persistência, permissões e integrações.
- [Concurseiro Inteligente](docs/concurseiro-inteligente.md), [arquitetura do acervo](docs/arquitetura-acervo.md) e [ativação da descoberta](docs/ativacao-descoberta.md) registram decisões e ativações anteriores. Para mudanças, valide a situação atual pela rota, pelos handlers, pelas migrações e pelo ambiente envolvido.
