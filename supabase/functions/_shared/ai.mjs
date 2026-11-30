const env = name => Deno.env.get(name) || '';
const names = ['gemini', 'groq', 'openrouter'];
const keyNames = {gemini: 'GEMINI_API_KEY', groq: 'GROQ_API_KEY', openrouter: 'OPENROUTER_API_KEY'};
export const configuredProviders = () => names.filter(provider => {
  const key = env(keyNames[provider]);
  return key && key !== 'disabled';
});
export const providerConfig = () => {
  const requested = env('STUDY_AI_PROVIDER') || 'gemini';
  const provider = configuredProviders().sort((a, b) => Number(b === requested) - Number(a === requested))[0];
  if (!provider) throw new Error('Nenhuma chave de IA foi configurada no servidor.');
  return {provider, key: env(keyNames[provider])};
};
export async function aiJsonWithFallback(prompt, call = aiJson, validate = () => true) {
  const preferred = env('STUDY_AI_PROVIDER') || 'gemini';
  const providers = configuredProviders().sort((a, b) => Number(b === preferred) - Number(a === preferred));
  if (!providers.length) throw Object.assign(new Error('Nenhuma chave de IA foi configurada no servidor.'), {status: 503});
  const failures = [];
  let quotaFailures = 0;
  for (const provider of providers) {
    try {
      const data = await call(provider, env(keyNames[provider]), prompt);
      if (!validate(data)) throw Object.assign(new Error('Formato JSON inesperado.'), {status: 502});
      return {data, provider};
    }
    catch (error) {
      const status = Number(error?.status) || 503;
      if (status === 429 || status === 402) quotaFailures++;
      failures.push(`${provider}: ${status === 429 ? 'cota atingida' : `falha ${status}`}`);
      console.warn(`AI provider ${provider} failed with status ${status}`);
    }
  }
  throw Object.assign(new Error(`As IAs configuradas não responderam (${failures.join('; ')}). Tente novamente mais tarde.`), {status: 503, publicMessage: true, quotaExhausted: quotaFailures === providers.length});
}
export async function aiJson(provider, key, prompt) {
  let response;
  if (provider === 'gemini') {
    const model = env('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({contents: [{role: 'user', parts: [{text: prompt}]}], generationConfig: {responseMimeType: 'application/json'}}), signal: AbortSignal.timeout(30000)});
  } else {
    const url = provider === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
    response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...(provider === 'openrouter' ? {'HTTP-Referer': 'https://concurseiro-beryl.vercel.app', 'X-Title': 'Concurseiro Inteligente'} : {})}, body: JSON.stringify({model: provider === 'groq' ? 'openai/gpt-oss-120b' : 'openrouter/free', messages: [{role: 'system', content: 'Responda somente JSON válido.'}, {role: 'user', content: prompt}], max_completion_tokens: 4096, ...(provider === 'groq' ? {response_format: {type: 'json_object'}} : {})}), signal: AbortSignal.timeout(30000)});
  }
  if (!response.ok) throw Object.assign(new Error(response.status === 429 ? 'A cota gratuita da IA foi atingida.' : 'A IA está indisponível no momento.'), {status: response.status});
  const body = await response.json();
  const raw = provider === 'gemini' ? body?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') : body?.choices?.[0]?.message?.content;
  if (typeof raw !== 'string' || !raw.trim()) throw Object.assign(new Error('A IA retornou uma resposta vazia.'), {status: 502});
  try {return JSON.parse(raw);} catch {throw Object.assign(new Error('A IA retornou JSON inválido.'), {status: 502});}
}
