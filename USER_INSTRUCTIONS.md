# Configuração segura da IA

O Concurseiro chama os provedores de IA somente no backend. Configure `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY` e `OPENROUTER_API_KEY` no ambiente do backend escolhido, conforme [README.md](README.md). Nunca use uma variável `VITE_` para chaves de IA: variáveis `VITE_` são incorporadas ao JavaScript enviado ao navegador.

Para o desenvolvimento local, copie `.env.example` para `.env` e preencha apenas a configuração pública do Firebase. Mantenha tokens do Telegram, Tavily, chaves de IA e credenciais de serviço fora do repositório.
