# Concurseiro Inteligente — integração sem cartão

O módulo usa Firebase Auth para identificar candidatos e Supabase Edge/Postgres para guardar sessões, gabaritos, perfis e o novo acervo. As telas de provas, questões revisadas e treinos continuam na plataforma. Não há uma segunda autenticação. Os dados antigos no Firestore não são apagados pela migração; se houver provas ou questões ali, ainda precisam de importação para o novo acervo.

## Estado desta entrega

| Recurso | Integração no código | Serviço online necessário |
| --- | --- | --- |
| Cadastro de provas, PDFs, questões, importação e treinos | Telas existentes ligadas à nova função `catalog` | Migração do catálogo e Edge Function `catalog` |
| Busca de fontes e caixa do Telegram | Aba **Fontes** do painel administrativo chama `discovery` | Recebimento de link confirmado; busca diária das 08:00 ativa com cinco temas e execução de teste concluída |
| Aprendizado, Modo Prova e painel adaptativo | Novas rotas e chamada à Edge Function `study` | Publicação do frontend e teste com usuário real |

As cinco migrações e as Edge Functions `discovery`, `study` e `catalog` foram aplicadas no projeto Supabase `concurseiro` em 28/11/2026. O frontend foi publicado; o recebimento de link pelo bot foi validado com a conta administrativa. Ainda faltam testes de ponta a ponta do estudo e da publicação de provas com contas reais. A migração não altera nem remove coleções Firebase existentes.

## Instalação

1. As migrações SQL `20261125000000_discovery.sql`, `20261128000000_study.sql`, `20261128000001_catalog.sql`, `20261128000002_telegram_search.sql` e `20261128000003_discovery_cron.sql` já foram aplicadas no projeto Supabase `vgykwicsfguwlxztmiqp`.
2. Os segredos `GEMINI_API_KEY`, `GEMINI_MODEL` e `STUDY_AI_PROVIDER` foram cadastrados no projeto Supabase por autorização do proprietário, sem incluir o valor no Git. `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são fornecidos pelo Supabase ao servidor. Nunca coloque essas chaves no frontend.
3. As funções `discovery`, `study` e `catalog` foram publicadas com `--no-verify-jwt`, pois verificam tokens Firebase via chaves públicas do Google. Para republicar: `supabase functions deploy discovery study catalog --project-ref vgykwicsfguwlxztmiqp --use-api --no-verify-jwt`.
4. Configure Tavily e Telegram conforme [ativacao-descoberta.md](ativacao-descoberta.md), conecte o webhook pelo painel administrativo e teste a busca manual.
5. Publique o frontend com as variáveis públicas da `.env.example`. `VITE_STUDY_ENDPOINT`, `VITE_DISCOVERY_ENDPOINT` e `VITE_CATALOG_ENDPOINT` apontam para as três Edge Functions.

A migração habilita RLS e retira privilégios diretos de `anon` e `authenticated` nas tabelas de estudo. Apenas a Edge Function com `service_role` acessa os dados após verificar o token Firebase. A Function devolve ao Modo Prova somente enunciado e alternativas até a finalização; a nota e o perfil são calculados por funções SQL transacionais. O Modo Aprendizado revela a correção só da questão confirmada.

## Dados

- `study_sessions`: configuração, questões, respostas, marcações, prazo e nota de cada sessão.
- `study_profiles`: histórico por concurso, cargo, disciplina e assunto; últimas 20 respostas, domínio e próxima revisão.
- `study_stats`: totais do candidato para o dashboard.
- `study_usage`: limite separado de três gerações inteligentes por conta. Contas com `isUnlocked` no perfil Firebase são reconhecidas por leitura autenticada; o contador antigo de simulados não é alterado.

O painel mostra totais, aproveitamento por disciplina, sessões recentes e um atalho para revisar o assunto mais fraco. A geração considera assuntos fracos e enunciados recentes se o candidato permitir o uso do histórico. O domínio consolidado exige pelo menos cinco respostas recentes e confirmação em duas sessões; as faixas seguem 50/70/85/95.

## Limites conhecidos

- Questões de direito ou legislação são bloqueadas até existir verificação de fontes oficiais. Nenhum texto jurídico gerado por IA é apresentado como validado.
- No modo Aprendizado com dificuldade Progressiva, a próxima questão é escolhida de um conjunto pré-gerado de níveis básico, intermediário e avançado de acordo com o acerto ou erro. A comparação semântica de enunciados e o professor virtual ainda não estão implementados. Somente o administrador pode inserir materiais no acervo.
- A importação direta do PDF extrai texto selecionável no navegador. PDFs apenas digitalizados exigem OCR externo antes da importação. A IA sugere rascunhos e metadados, mas não define o gabarito nem publica conteúdo.
- Questões publicadas no acervo têm gabarito público na consulta de detalhes; por isso o Modo Prova usa questões autorais geradas no backend privado.
- A busca manual de fontes e o webhook do Telegram estão publicados. O ID do administrador foi autorizado e o recebimento de um link foi validado. A caixa de entrada só registra links e PDFs enviados por IDs autorizados. A busca diária está ativa com cinco temas; a execução de teste retornou dez links para análise. O bot e a busca não publicam provas nem questões automaticamente.

## Verificação

Localmente: `npm run type-check`, `npm run lint`, `npm run build`, `npm --prefix functions test`, `deno check` nas três Edge Functions e os testes SQL de estudo/catálogo. O acesso público ao catálogo retornou HTTP 200; a alteração administrativa sem token retornou 403; estudo sem login retornou 401. Antes de disponibilizar o frontend, teste com uma conta administrativa e uma comum: publicação de PDF e questão, cota, retomada, prazo, entrega duplicada, isolamento por usuário, gabarito e buscas/Telegram. Esta documentação não substitui esses testes de integração.
