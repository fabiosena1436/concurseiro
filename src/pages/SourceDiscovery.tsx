import {useEffect, useState} from 'react';
import {Alert, Box, Button, Card, CardContent, Checkbox, Chip, FormControlLabel, Link, Stack, Tab, Tabs, TextField, Typography} from '@mui/material';
import {configureTelegramWebhook, getDiscoverySettings, getTelegramWebhookStatus, importSourceCandidates, listSourceCandidates, listTelegramInbox, reviewSourceCandidate, runDiscoverySearch, saveDiscoverySettings, searchTelegramInbox} from '../services/catalogService';
import type {TelegramWebhookStatus} from '../services/catalogService';
import type {DiscoverySettings, Paper, SourceCandidate, TelegramInboxItem} from '../types/catalog';
import {AutonomousIngest} from './AutonomousIngest';

type CandidateInput = Pick<SourceCandidate, 'title' | 'year' | 'banca' | 'orgao' | 'cargo' | 'url'>;

function parseRows(raw: string): CandidateInput[] {
  const lines = raw.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length > 100) throw new Error('Importe no máximo 100 linhas por lote.');
  return lines.map((line, index) => {
    const [title, yearText, banca, orgao, cargo, url] = line.split('\t').map(value => value.trim());
    const year = Number(yearText);
    if (!title || !banca || !url || !Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 1) throw new Error(`Linha ${index + 1}: informe título, ano, banca e URL.`);
    return {title, year, banca, orgao: orgao || '', cargo: cargo || '', url};
  });
}

export function SourceDiscovery({onSelect}: {onSelect: (paper: Paper) => void}) {
  const [section, setSection] = useState(0);
  const [raw, setRaw] = useState('');
  const [items, setItems] = useState<SourceCandidate[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [term, setTerm] = useState('');
  const [settings, setSettings] = useState<DiscoverySettings>({enabled: false, terms: []});
  const [topics, setTopics] = useState('');
  const [telegramItems, setTelegramItems] = useState<TelegramInboxItem[]>([]);
  const [telegramQuery, setTelegramQuery] = useState('');
  const [telegramStatus, setTelegramStatus] = useState<TelegramWebhookStatus | null>(null);

  const load = async (next?: string) => {
    const page = await listSourceCandidates(next);
    setItems(previous => next ? [...previous, ...page.items] : page.items);
    setCursor(page.nextCursor);
  };
  useEffect(() => {
    void load().catch(cause => setError(String(cause)));
    void getDiscoverySettings().then(saved => {setSettings(saved); setTopics(saved.terms.join('\n'));}).catch(cause => setError(String(cause)));
    void listTelegramInbox().then(page => setTelegramItems(page.items)).catch(cause => setError(String(cause)));
    void getTelegramWebhookStatus().then(setTelegramStatus).catch(cause => setError(String(cause)));
  }, []);
  const run = async (job: () => Promise<void>) => {
    setBusy(true); setError(''); setMessage('');
    try {await job(); await load();}
    catch (cause) {setError(cause instanceof Error ? cause.message : String(cause));}
    finally {setBusy(false);}
  };
  const refreshTelegram = async () => {
    setBusy(true); setError('');
    try {setTelegramItems((telegramQuery.trim() ? await searchTelegramInbox(telegramQuery.trim()) : await listTelegramInbox()).items);}
    catch (cause) {setError(cause instanceof Error ? cause.message : String(cause));}
    finally {setBusy(false);}
  };
  const select = (candidate: SourceCandidate) => {
    onSelect({id: crypto.randomUUID(), title: candidate.title, year: candidate.year, banca: candidate.banca, concurso: candidate.title, orgao: candidate.orgao, tipo: '', cargo: candidate.cargo, escolaridade: '', materias: [], pdfPath: '', sourceUrl: candidate.url, attribution: `Fonte: ${new URL(candidate.url).hostname}`, status: 'draft', rightsConfirmed: false});
  };

  return <Box>
    <Typography variant="h5" fontWeight={800}>Descobrir provas</Typography>
    <Typography color="text.secondary" sx={{mt: 1, mb: 3, maxWidth: 780}}>Busque fontes oficiais, examine os links encontrados e escolha o que merece entrar no acervo. Esta fila não publica conteúdo automaticamente.</Typography>
    <Tabs value={section} onChange={(_, value: number) => setSection(value)} variant="scrollable" scrollButtons="auto" sx={{borderBottom: '1px solid', borderColor: 'divider', mb: 3}}><Tab label="Busca web"/><Tab label={`Fila de revisão (${items.filter(item => item.status === 'pending').length})`}/><Tab label="Telegram"/><Tab label="Importar links"/><Tab label="Assistente automático"/></Tabs>
    {error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}{message && <Alert severity="success" sx={{mb: 2}}>{message}</Alert>}

    {section === 0 && <Stack gap={3} sx={{maxWidth: 820}}>
      <Card variant="outlined"><CardContent sx={{p: 3}}><Typography variant="h6" fontWeight={800}>Pesquisar agora</Typography><Typography color="text.secondary" sx={{my: 1.5}}>A busca usa Tavily para localizar páginas de órgãos e bancas. Cada busca básica consome um crédito gratuito.</Typography><Stack direction={{xs: 'column', sm: 'row'}} gap={1.5}><TextField label="Cargo, banca ou concurso" value={term} onChange={event => setTerm(event.target.value)} fullWidth/><Button variant="contained" disabled={busy || term.trim().length < 3} onClick={() => void run(async () => {const result = await runDiscoverySearch(term); setMessage(`${result.found} links oficiais encontrados; ${result.added} novos na fila.`); setSection(1);})}>Buscar fontes</Button></Stack></CardContent></Card>
      <Card variant="outlined"><CardContent sx={{p: 3}}><Typography variant="h6" fontWeight={800}>Busca diária automática</Typography><Typography color="text.secondary" sx={{my: 1.5}}>Escolha até cinco temas. A plataforma pesquisa um tema por dia, em rodízio, e coloca os resultados na fila.</Typography><TextField label="Temas de interesse, um por linha" value={topics} onChange={event => setTopics(event.target.value)} multiline minRows={4} fullWidth/><FormControlLabel sx={{my: 1}} control={<Checkbox checked={settings.enabled} onChange={event => setSettings({...settings, enabled: event.target.checked})}/>} label="Ativar pesquisa diária"/><Stack direction={{xs: 'column', sm: 'row'}} alignItems={{sm: 'center'}} gap={2}><Button variant="outlined" disabled={busy} onClick={() => void run(async () => {const terms = topics.split('\n').map(value => value.trim()).filter(Boolean); const saved = await saveDiscoverySettings(settings.enabled, terms); setSettings(saved); setMessage('Pesquisa automática salva.');})}>Salvar configuração</Button>{settings.lastRunAt && <Typography variant="body2" color="text.secondary">Última execução: {new Date(settings.lastRunAt).toLocaleString('pt-BR')}</Typography>}</Stack></CardContent></Card>
    </Stack>}

    {section === 1 && <Stack gap={2}><Typography variant="h6" fontWeight={800}>Links encontrados</Typography>{items.length === 0 && <Alert severity="info">Nenhuma fonte na fila. Use a busca web ou envie um link ao bot.</Alert>}{items.map(candidate => <Card key={candidate.id} variant="outlined"><CardContent sx={{p: 2.5}}><Stack direction={{xs: 'column', sm: 'row'}} justifyContent="space-between" gap={1}><Box><Typography fontWeight={800}>{candidate.title} · {candidate.year}</Typography><Typography color="text.secondary" variant="body2">{candidate.banca} · {candidate.orgao} · {candidate.cargo}</Typography></Box><Chip size="small" label={candidate.status === 'pending' ? 'Pendente' : candidate.status === 'accepted' ? 'Aceita' : 'Descartada'} color={candidate.status === 'pending' ? 'warning' : candidate.status === 'accepted' ? 'success' : 'default'} sx={{alignSelf: 'flex-start'}}/></Stack><Link href={candidate.url} target="_blank" rel="noopener noreferrer" sx={{display: 'block', mt: 1, overflowWrap: 'anywhere'}}>{candidate.url}</Link><Stack direction="row" gap={1} flexWrap="wrap" sx={{mt: 2}}><Button variant="contained" disabled={busy} onClick={() => void run(async () => {await reviewSourceCandidate(candidate.id, 'accepted'); select(candidate);})}>Analisar para cadastro</Button><Button disabled={busy} color="error" onClick={() => void run(async () => {await reviewSourceCandidate(candidate.id, 'rejected');})}>Descartar</Button>{candidate.status !== 'pending' && <Button disabled={busy} onClick={() => void run(async () => {await reviewSourceCandidate(candidate.id, 'pending');})}>Reabrir</Button>}</Stack></CardContent></Card>)}{cursor && <Button disabled={busy} onClick={() => void load(cursor).catch(cause => setError(String(cause)))}>Carregar mais</Button>}</Stack>}

    {section === 2 && <Stack gap={2} sx={{maxWidth: 900}}><Typography variant="h6" fontWeight={800}>Mensagens recebidas pelo bot</Typography><Typography color="text.secondary">O bot guarda links e informações dos PDFs enviados por usuários autorizados. Para descobrir seu ID, envie /id em uma conversa privada com o bot. Confira sempre a origem antes de cadastrar.</Typography><Stack direction="row" gap={1} flexWrap="wrap"><Button disabled={busy} variant="outlined" onClick={() => void run(async () => {await configureTelegramWebhook(); setTelegramStatus(await getTelegramWebhookStatus()); setMessage('Webhook do Telegram conectado.');})}>Conectar bot</Button><Button disabled={busy} onClick={() => void run(async () => {setTelegramStatus(await getTelegramWebhookStatus()); await refreshTelegram();})}>Verificar conexão</Button></Stack>{telegramStatus && <Alert severity={telegramStatus.connected ? 'success' : 'warning'}>{telegramStatus.connected ? 'Webhook conectado' : 'Webhook desconectado'} · {telegramStatus.pending} atualizações aguardando entrega{telegramStatus.lastError ? ` · Último erro: ${telegramStatus.lastError}` : ''}{telegramStatus.botUsername && <> · <Link href={`https://t.me/${telegramStatus.botUsername}`} target="_blank" rel="noopener noreferrer">@{telegramStatus.botUsername}</Link></>}</Alert>}<Stack direction={{xs: 'column', sm: 'row'}} gap={1}><TextField label="Pesquisar mensagens, arquivos ou links" value={telegramQuery} onChange={event => setTelegramQuery(event.target.value)} slotProps={{htmlInput: {maxLength: 100}}} fullWidth/><Button variant="contained" disabled={busy || telegramQuery.trim().length === 1} onClick={() => void refreshTelegram()}>Pesquisar</Button></Stack>{telegramItems.length === 0 && <Alert severity="info">Nenhuma mensagem encontrada.</Alert>}{telegramItems.map(item => <Card key={item.id} variant="outlined"><CardContent><Typography fontWeight={800}>{item.fileName || 'Mensagem com links'}</Typography><Typography variant="body2" color="text.secondary">{new Date(item.receivedAt).toLocaleString('pt-BR')} · Chat {item.chatId}</Typography><Typography sx={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', mt: 1}}>{item.text || 'Anexo sem legenda'}</Typography></CardContent></Card>)}</Stack>}

    {section === 3 && <Stack gap={2} sx={{maxWidth: 820}}><Typography variant="h6" fontWeight={800}>Adicionar links em lote</Typography><Typography color="text.secondary">Cole até 100 linhas copiadas de uma planilha. Separe título, ano, banca, órgão, cargo e URL HTTPS por tabulação.</Typography><TextField label="Fontes em lote" multiline minRows={7} value={raw} onChange={event => setRaw(event.target.value)} placeholder={'Analista Administrativo\t2025\tBanca Exemplo\tÓrgão Exemplo\tAnalista\thttps://exemplo.gov.br/prova.pdf'} fullWidth/><Button variant="contained" disabled={busy || !raw.trim()} onClick={() => void run(async () => {const result = await importSourceCandidates(parseRows(raw)); setMessage(`${result.added} novas fontes; ${result.existing} já cadastradas.`); setRaw(''); setSection(1);})}>Adicionar à fila</Button></Stack>}
    {section === 4 && <AutonomousIngest onSelect={onSelect}/>}
  </Box>;
}
