# Concurseiro Inteligente — integração sem cartão

O novo módulo usa Firebase Auth para identificar candidatos e Supabase Edge/Postgres para guardar sessões, gabaritos e perfis privados. As provas, questões revisadas e treinos anteriores continuam no Firebase e usam as telas e serviços existentes. Não há uma segunda autenticação.

## Estado desta entrega

| Recurso | Integração no código | Serviço online necessário |
| --- | --- | --- |
| Cadastro de provas, PDFs, questões, importação e treinos | Telas e API do catálogo Firebase preservadas | `catalogApi` e `catalogPdf` existentes devem estar publicados |
| Busca de fontes e caixa do Telegram | Aba **Fontes** do painel administrativo chama `discovery` | Migração de descoberta, segredos, Edge Function e webhook |
| Aprendizado, Modo Prova e painel adaptativo | Novas rotas e chamada à Edge Function `study` | Migração de estudo, segredo de IA e Edge Function |

O código e as migrações foram validados localmente. Sem publicar os serviços no projeto Supabase e testar com uma conta real, as funções novas ainda não estão disponíveis no site online. A migração de estudo não altera nem remove coleções Firebase existentes.

## Instalação

1. Execute as migrações SQL `20261125000000_discovery.sql` e `20261128000000_study.sql` no projeto Supabase `vgykwicsfguwlxztmiqp`.
2. Configure os segredos da Edge Function `study`: `GEMINI_API_KEY` e `GEMINI_MODEL`; opcionalmente `STUDY_AI_PROVIDER` (`gemini`, `groq` ou `openrouter`) e a chave correspondente. `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` devem estar disponíveis somente no ambiente servidor. Nunca coloque essas chaves no frontend.
3. Publique as funções `discovery` e `study` com `supabase functions deploy discovery --use-api` e `supabase functions deploy study --use-api`. A verificação JWT padrão está desativada em `supabase/config.toml` porque as funções verificam tokens Firebase via chaves públicas do Google.
4. Configure Tavily e Telegram conforme [ativacao-descoberta.md](ativacao-descoberta.md), conecte o webhook pelo painel administrativo e teste a busca manual.
5. Publique o frontend com as variáveis públicas da `.env.example`. `VITE_STUDY_ENDPOINT` e `VITE_DISCOVERY_ENDPOINT` apontam para as duas Edge Functions.

A migração habilita RLS e retira privilégios diretos de `anon` e `authenticated` nas tabelas de estudo. Apenas a Edge Function com `service_role` acessa os dados após verificar o token Firebase. A Function devolve ao Modo Prova somente enunciado e alternativas até a finalização; a nota e o perfil são calculados por funções SQL transacionais. O Modo Aprendizado revela a correção só da questão confirmada.

## Dados

- `study_sessions`: configuração, questões, respostas, marcações, prazo e nota de cada sessão.
- `study_profiles`: histórico por concurso, cargo, disciplina e assunto; últimas 20 respostas, domínio e próxima revisão.
- `study_stats`: totais do candidato para o dashboard.
- `study_usage`: limite separado de três gerações inteligentes por conta. Contas com `isUnlocked` no perfil Firebase são reconhecidas por leitura autenticada; o contador antigo de simulados não é alterado.

O painel mostra totais, aproveitamento por disciplina, sessões recentes e um atalho para revisar o assunto mais fraco. A geração considera assuntos fracos e enunciados recentes se o candidato permitir o uso do histórico. O domínio consolidado exige pelo menos cinco respostas recentes e confirmação em duas sessões; as faixas seguem 50/70/85/95.

## Limites conhecidos

- Questões de direito ou legislação são bloqueadas até existir verificação de fontes oficiais. Nenhum texto jurídico gerado por IA é apresentado como validado.
- O ajuste de dificuldade durante uma mesma sessão, a comparação semântica de enunciados, o professor virtual e a leitura de apostilas do candidato ainda não estão implementados.
- Questões publicadas no acervo Firebase possuem gabarito público; por isso o Modo Prova usa questões autorais geradas no backend privado.
- A descoberta de fontes e o Telegram só funcionam online depois da migração, dos segredos, da publicação da Edge Function e da configuração do webhook. O bot não publica provas nem questões automaticamente.

## Verificação

Localmente: `npm run type-check`, `npm run lint`, `npm run build`, `npm --prefix functions test` e `node --experimental-strip-types --check supabase/functions/study/index.ts`. Antes da disponibilização, teste as duas Edge Functions publicadas com duas contas, cota, retomada, prazo, entrega duplicada, isolamento por usuário, gabarito e buscas/Telegram. Esta documentação não substitui esses testes de integração.
