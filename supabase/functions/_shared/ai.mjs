const env = name => Deno.env.get(name) || '';
export const providerConfig = () => {
  const requested = env('STUDY_AI_PROVIDER') || 'gemini';
  const provider = ['gemini', 'groq', 'openrouter'].includes(requested) ? requested : 'gemini';
  const key = provider === 'groq' ? env('GROQ_API_KEY') : provider === 'openrouter' ? env('OPENROUTER_API_KEY') : env('GEMINI_API_KEY');
  if (!key || key === 'disabled') throw new Error('O provedor de IA não está disponível.');
  return {provider, key};
};
export async function aiJson(provider, key, prompt) {
  let response;
  if (provider === 'gemini') {
    const model = env('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({contents: [{role: 'user', parts: [{text: prompt}]}], generationConfig: {responseMimeType: 'application/json'}}), signal: AbortSignal.timeout(30000)});
  } else {
    const url = provider === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
    response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`, ...(provider === 'openrouter' ? {'HTTP-Referer': 'https://concurseiro-beryl.vercel.app', 'X-Title': 'Concurseiro Inteligente'} : {})}, body: JSON.stringify({model: provider === 'groq' ? 'openai/gpt-oss-120b' : 'openrouter/free', messages: [{role: 'system', content: 'Responda somente JSON válido.'}, {role: 'user', content: prompt}], max_completion_tokens: 4096, ...(provider === 'groq' ? {response_format: {type: 'json_object'}} : {})}), signal: AbortSignal.timeout(30000)});
  }
  if (!response.ok) throw Object.assign(new Error(response.status === 429 ? 'A cota gratuita da IA foi atingida.' : 'A IA está indisponível no momento.'), {status: response.status === 429 ? 429 : 503});
  const body = await response.json();
  const raw = provider === 'gemini' ? body?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') : body?.choices?.[0]?.message?.content;
  if (typeof raw !== 'string' || !raw.trim()) throw Object.assign(new Error('A IA retornou uma resposta vazia.'), {status: 502});
  try {return JSON.parse(raw);} catch {throw Object.assign(new Error('A IA retornou JSON inválido.'), {status: 502});}
}
