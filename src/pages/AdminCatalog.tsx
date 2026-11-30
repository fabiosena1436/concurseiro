import {useEffect, useState} from 'react';
import {Alert, Box, Button, Card, CardContent, Checkbox, Container, FormControlLabel, MenuItem, Stack, Tab, Tabs, TextField, Typography} from '@mui/material';
import {adminStats, deletePaper, deleteQuestion, downloadPaperPdf, getAiProviderStatus, getTaxonomy, importDrafts, listPapers, listQuestions, savePaper, saveQuestion, saveTaxonomy, uploadPdf} from '../services/catalogService';
import type {PaperSuggestion} from '../services/catalogService';
import type {BankQuestion, Paper, Taxonomy} from '../types/catalog';
import {SourceDiscovery} from './SourceDiscovery';
import {PaperReview} from './PaperReview';
import {splitPaperText} from '../services/paperText';
import {extractPaperPdfText} from '../services/pdfText';
import {CUIDADOR_KEY_URL, verifiedAnswerForDraft} from '../services/verifiedAnswerKeys';

const newPaper = (): Paper => ({id: crypto.randomUUID(), title: '', year: new Date().getFullYear(), banca: '', concurso: '', orgao: '', tipo: '', cargo: '', escolaridade: '', materias: [], pdfPath: '', status: 'draft', rightsConfirmed: false});
const newQuestion = (paper?: Paper): BankQuestion => ({id: '', paperId: paper?.id ?? '', sourceText: '', text: '', format: 'multiple', options: ['', '', '', '', ''], correctAnswer: null, explanation: '', subject: '', topic: '', banca: paper?.banca ?? '', year: paper?.year ?? 0, concurso: paper?.concurso ?? '', tipo: paper?.tipo ?? '', orgao: paper?.orgao ?? '', cargo: paper?.cargo ?? '', escolaridade: paper?.escolaridade ?? '', adapted: false, status: 'draft', warnings: [], version: 0});
const emptyTaxonomy: Taxonomy = {bancas: [], concursos: [], orgaos: [], tipos: [], cargos: [], escolaridades: [], materias: [], assuntos: []};
const providerNames: Record<string, string> = {gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter'};
const suggested = (value: unknown, fallback: string) => typeof value === 'string' && value.trim() ? value.trim().slice(0, 160) : fallback;
function applyPaperSuggestion(paper: Paper, proposal: PaperSuggestion | null | undefined, userBanca: string): Paper {
  if (!proposal || typeof proposal !== 'object') return paper;
  const materias = Array.isArray(proposal.materias) ? proposal.materias.filter((item): item is string => typeof item === 'string' && !!item.trim()).map(item => item.trim().slice(0, 160)).slice(0, 5) : [];
  return {...paper, banca: userBanca || suggested(proposal.banca, paper.banca), concurso: suggested(proposal.concurso, paper.concurso), orgao: suggested(proposal.orgao, paper.orgao), tipo: suggested(proposal.tipo, paper.tipo), cargo: suggested(proposal.cargo, paper.cargo), escolaridade: suggested(proposal.escolaridade, paper.escolaridade), materias: materias.length ? materias : paper.materias};
}

function AdminCatalogIntro({onTab, stats}: {onTab: (tab: number) => void; stats: Awaited<ReturnType<typeof adminStats>> | null}) {
  const steps = [
    {title: 'Encontrar fontes', detail: 'Buscas e mensagens recebidas pelo bot ficam na fila de revisão.', tab: 4, action: 'Abrir fontes'},
    {title: 'Importar a prova', detail: 'O PDF vira rascunho privado. A IA ajuda a organizar as questões.', tab: 0, action: 'Importar PDF'},
    {title: 'Conferir e publicar', detail: 'Revise uma prova inteira, ajuste exceções e publique as questões prontas.', tab: 5, action: 'Revisar provas'},
  ];
  return <Box sx={{mb: 3}}><Typography variant="overline" sx={{color: 'primary.main', fontWeight: 800, letterSpacing: '.1em'}}>ÁREA DO ADMINISTRADOR</Typography><Typography variant="h4" component="h1" sx={{mt: .5, mb: 1}}>Central do acervo</Typography><Typography color="text.secondary" sx={{maxWidth: 800, mb: 2}}>Controle o caminho de cada prova, da descoberta à publicação. Apenas administradores podem cadastrar ou alterar conteúdos.</Typography>{stats && <Stack direction="row" flexWrap="wrap" gap={1} sx={{mb: 3}}><Alert severity="info" icon={false}>{stats.paperDrafts} provas em rascunho · {stats.papersPublished} publicadas</Alert><Alert severity="info" icon={false}>{stats.questionDrafts} questões em rascunho · {stats.questionsPublished} publicadas</Alert></Stack>}<Stack direction={{xs: 'column', md: 'row'}} gap={2}>{steps.map(step => <Card key={step.title} variant="outlined" sx={{flex: 1, borderColor: 'divider'}}><CardContent><Typography variant="h6" fontWeight={800}>{step.title}</Typography><Typography color="text.secondary" sx={{minHeight: 68, mt: 1}}>{step.detail}</Typography><Button onClick={() => onTab(step.tab)} sx={{px: 0}}>{step.action}</Button></CardContent></Card>)}</Stack></Box>;
}

export function AdminCatalog() {
  const [tab, setTab] = useState(0);
  const [reviewPaperId, setReviewPaperId] = useState<string | null>(null);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [paper, setPaper] = useState<Paper>(newPaper);
  const [question, setQuestion] = useState<BankQuestion>(newQuestion);
  const [pdf, setPdf] = useState<File | null>(null);
  const [answerFile, setAnswerFile] = useState<File | null>(null);
  const [raw, setRaw] = useState('');
  const [importProgress, setImportProgress] = useState('');
  const [drafts, setDrafts] = useState<BankQuestion[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [quickPdf, setQuickPdf] = useState<File | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickYear, setQuickYear] = useState(new Date().getFullYear());
  const [quickBanca, setQuickBanca] = useState('');
  const [quickPaperReady, setQuickPaperReady] = useState(false);
  const [aiProviders, setAiProviders] = useState<string[]>([]);
  const [manualEditorOpen, setManualEditorOpen] = useState(false);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof adminStats>> | null>(null);
  const [taxonomy, setTaxonomy] = useState<Taxonomy>(emptyTaxonomy);
  const [cursors, setCursors] = useState<{paperDraft: string | null; paperPublished: string | null; questionDraft: string | null; questionPublished: string | null; questionArchived: string | null}>({paperDraft: null, paperPublished: null, questionDraft: null, questionPublished: null, questionArchived: null});
  const refresh = async () => {const [draftP, publishedP, draftQ, publishedQ, archivedQ, nextStats] = await Promise.all([listPapers({}, undefined, 'draft'), listPapers(), listQuestions({}, undefined, 'draft'), listQuestions(), listQuestions({}, undefined, 'archived'), adminStats()]); setPapers([...draftP.items, ...publishedP.items]); setQuestions([...draftQ.items, ...publishedQ.items, ...archivedQ.items]); setStats(nextStats); setCursors({paperDraft: draftP.nextCursor, paperPublished: publishedP.nextCursor, questionDraft: draftQ.nextCursor, questionPublished: publishedQ.nextCursor, questionArchived: archivedQ.nextCursor});};
  const loadMore = async (kind: 'paper' | 'question', status: 'draft' | 'published' | 'archived') => {const key = kind === 'paper' ? (status === 'draft' ? 'paperDraft' : 'paperPublished') : (status === 'draft' ? 'questionDraft' : status === 'archived' ? 'questionArchived' : 'questionPublished'); const cursor = cursors[key]; if (!cursor) return; setBusy(true); try {if (kind === 'paper') {const page = await listPapers({}, cursor, status === 'draft' ? 'draft' : undefined); setPapers(prev => [...prev, ...page.items]); setCursors(prev => ({...prev, [key]: page.nextCursor}));} else {const page = await listQuestions({}, cursor, status === 'published' ? undefined : status); setQuestions(prev => [...prev, ...page.items]); setCursors(prev => ({...prev, [key]: page.nextCursor}));}} catch(e) {setError(String(e));} finally {setBusy(false);}};
  useEffect(() => {void refresh().catch(e => setError(String(e))); void getTaxonomy().then(setTaxonomy).catch(e => setError(String(e))); void getAiProviderStatus().then(result => setAiProviders(result.configured)).catch(e => setError(String(e)));}, []);
  const run = async (job: () => Promise<void>) => {setBusy(true); setError(''); setMessage(''); try {await job(); await refresh();} catch(e) {setError(e instanceof Error ? e.message : 'Operação falhou.');} finally {setBusy(false);}};
  const updatePaper = (key: keyof Paper, value: unknown) => setPaper({...paper, [key]: value});
  const updateQuestion = (key: keyof BankQuestion, value: unknown) => setQuestion({...question, [key]: value});
  const saveCurrentPaper = (status: 'draft' | 'published') => run(async () => {if (status === 'published' && [paper.banca, paper.concurso, paper.orgao, paper.tipo, paper.cargo, paper.escolaridade, ...paper.materias].some(value => value.trim().toLocaleLowerCase('pt-BR') === 'a confirmar')) throw new Error('Confirme os campos marcados como “A confirmar” antes de publicar.'); let next = {...paper, status}; if (pdf) next = {...next, pdfPath: await uploadPdf(paper.id, pdf, 'exam')}; if (answerFile) next = {...next, answerKeyPath: await uploadPdf(paper.id, answerFile, 'answer')}; await savePaper(next); setPaper(next); setPdf(null); setAnswerFile(null); setMessage('Prova salva.');});
  const saveCurrentQuestion = (status: 'draft' | 'published') => run(async () => {const next = {...question, status}; const saved = await saveQuestion(next); setQuestion({...next, id: saved.id, version: saved.version}); setMessage(status === 'published' ? 'Questão publicada.' : 'Rascunho salvo.');});
  const importText = () => run(async () => {
    const chunks = splitPaperText(raw);
    const collected: BankQuestion[] = [];
    try {
      for (let index = 0; index < chunks.length; index++) {
        setImportProgress(`Organizando bloco ${index + 1} de ${chunks.length}...`);
        const result = await importDrafts(question.paperId, chunks[index]);
        collected.push(...result.drafts);
        setDrafts([...collected]);
      }
    } finally {
      setImportProgress('');
    }
    setMessage(`${collected.length} rascunhos organizados em ${chunks.length} blocos. Confira cada um com o texto de origem.`);
  });
  const importPdf = async (existing?: Paper) => {
    if (!existing && (!quickPdf || !quickTitle.trim())) return;
    setBusy(true); setError(''); setMessage('');
    let savedPaper = !!existing;
    try {
      setImportProgress('Lendo o texto do PDF...');
      const sourcePdf = existing ? await downloadPaperPdf(existing) : quickPdf!;
      const text = await extractPaperPdfText(sourcePdf, (page, total) => setImportProgress(`Lendo página ${page} de ${total}...`));
      const chunks = splitPaperText(text);
      if (!existing && papers.some(item => item.title.toLocaleLowerCase('pt-BR') === quickTitle.trim().toLocaleLowerCase('pt-BR') && item.year === quickYear && item.status === 'draft')) throw new Error('Já existe um rascunho com este nome e ano. Use “Retomar importação” abaixo.');
      let draft: Paper;
      if (existing) {
        draft = existing;
      } else {
        const initial: Paper = {...newPaper(), title: quickTitle.trim(), year: quickYear, banca: quickBanca.trim() || 'A confirmar', concurso: quickTitle.trim(), orgao: 'A confirmar', tipo: 'Concurso público', cargo: 'A confirmar', escolaridade: 'A confirmar', materias: ['A confirmar'], notes: 'Importado com IA. Confira ano, banca, cargo, matérias, origem e direitos antes de publicar.'};
        setImportProgress('Enviando o PDF e criando a prova privada...');
        draft = {...initial, pdfPath: await uploadPdf(initial.id, sourcePdf, 'exam')};
        await savePaper(draft);
        savedPaper = true;
      }
      setQuickPaperReady(true); setPaper(draft); setReviewPaperId(draft.id); setQuestion(newQuestion(draft)); setRaw(text);
      const collected: BankQuestion[] = [];
      const used = new Set<string>();
      for (let index = 0; index < chunks.length; index++) {
        setImportProgress(`IA organizando bloco ${index + 1} de ${chunks.length}...`);
        const result = await importDrafts(draft.id, chunks[index]);
        collected.push(...result.drafts); setDrafts([...collected]);
        if (result.provider) used.add(result.provider);
        if (!existing && index === 0 && result.paper) {
          draft = applyPaperSuggestion(draft, result.paper, quickBanca.trim());
          await savePaper(draft); setPaper(draft); setQuestion(newQuestion(draft));
        }
      }
      const numbered = collected.map(item => ({item, key: verifiedAnswerForDraft(draft, item, text)})).filter((entry): entry is {item: BankQuestion; key: NonNullable<ReturnType<typeof verifiedAnswerForDraft>>} => !!entry.key);
      const unique = new Set(numbered.map(entry => entry.key.number));
      let officialAnswers = 0;
      if (unique.size === numbered.length && numbered.length) {
        for (const entry of numbered) {
          setImportProgress(`Conferindo gabarito oficial: questão ${entry.key.number}...`);
          if (entry.item.number === entry.key.number && entry.item.correctAnswer === entry.key.correctAnswer) {officialAnswers++; continue;}
          const next: BankQuestion = {...entry.item, number: entry.key.number, correctAnswer: entry.key.correctAnswer, observations: `Gabarito final oficial: ${CUIDADOR_KEY_URL}`, warnings: [...new Set([...(entry.item.warnings ?? []), entry.key.warning])], explanation: ''};
          const saved = await saveQuestion(next);
          Object.assign(entry.item, next, {version: saved.version});
          officialAnswers++;
        }
        setDrafts([...collected]);
      }
      await refresh();
      setTab(5);
      setMessage(`${collected.length} questões viraram rascunhos privados. ${officialAnswers ? `${officialAnswers} respostas vinculadas ao gabarito final da prefeitura; questão anulada permanece sem resposta.` : 'Nenhum gabarito foi aplicado automaticamente.'} IA usada: ${[...used].map(name => providerNames[name] ?? name).join(', ') || 'configurada'}. Justificativas ainda exigem verificação antes da publicação.`);
    } catch (e) {
      setError(`${e instanceof Error ? e.message : 'Não foi possível importar o PDF.'}${savedPaper ? ' A prova está salva como rascunho. Use “Retomar importação” para tentar novamente.' : ''}`);
      if (savedPaper) await refresh().catch(() => undefined);
    } finally {setImportProgress(''); setBusy(false);}
  };
  const field = (key: keyof Paper, label: string, required = true) => <TextField key={key} label={label} required={required} size="small" value={paper[key] ?? ''} onChange={e => updatePaper(key, e.target.value)} fullWidth/>;
  const qfield = (key: keyof BankQuestion, label: string, multiline = false) => <TextField key={key} label={label} size="small" value={question[key] ?? ''} onChange={e => updateQuestion(key, e.target.value)} multiline={multiline} minRows={multiline ? 3 : undefined} fullWidth/>;
  return <Container maxWidth="lg" sx={{py: 4}}><AdminCatalogIntro onTab={setTab} stats={stats}/><Box sx={{position: 'sticky', top: {xs: 66, md: 76}, zIndex: 10, bgcolor: 'background.default', py: 1, mb: 2, borderBottom: '1px solid', borderColor: 'divider'}}><Tabs value={tab} onChange={(_, v: number) => setTab(v)} variant="scrollable" scrollButtons="auto" aria-label="Seções da central do acervo" sx={{'& .MuiTab-root': {minHeight: 48, borderRadius: 2, mx: .3, px: 2, fontWeight: 700, color: 'text.primary'}, '& .MuiTab-root.Mui-selected': {bgcolor: 'primary.main', color: 'primary.contrastText'}, '& .MuiTabs-indicator': {display: 'none'}}}><Tab label="Importar PDF com IA"/><Tab label="Provas"/><Tab label="Questões"/><Tab label="Taxonomia"/><Tab label="Fontes"/><Tab label="Revisar prova"/></Tabs></Box>{error && <Alert severity="error" sx={{mb: 2}}>{error}</Alert>}{message && <Alert severity="success" sx={{mb: 2}}>{message}</Alert>}
    {tab === 0 && <Card variant="outlined"><CardContent><Stack gap={2}><Typography variant="h6">Importar uma prova em PDF</Typography><Typography color="text.secondary">1. Escolha o PDF. 2. Confira nome e ano. 3. A IA organiza as questões em rascunhos privados para você revisar.</Typography><Button component="label" variant="outlined" disabled={busy}>{quickPdf ? quickPdf.name : 'Selecionar PDF da prova'}<input hidden type="file" accept="application/pdf,.pdf" onChange={e => {const file = e.target.files?.[0] ?? null; setQuickPdf(file); setQuickPaperReady(false); if (file) {setQuickTitle(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ')); const year = file.name.match(/(?:19|20)\d{2}/)?.[0]; setQuickYear(year ? Number(year) : new Date().getFullYear());}}}/></Button><Stack direction={{xs: 'column', sm: 'row'}} gap={2}><TextField label="Nome da prova" value={quickTitle} onChange={e => setQuickTitle(e.target.value)} inputProps={{maxLength: 200}} fullWidth/><TextField label="Ano" type="number" value={quickYear} onChange={e => setQuickYear(Number(e.target.value))} inputProps={{min: 1900, max: new Date().getFullYear() + 1}} sx={{width: {xs: '100%', sm: 160}}}/></Stack><TextField label="Banca (opcional)" value={quickBanca} onChange={e => setQuickBanca(e.target.value)} inputProps={{maxLength: 160}} fullWidth/><Button variant="contained" disabled={busy || quickPaperReady || !quickPdf || !quickTitle.trim() || !Number.isInteger(quickYear) || quickYear < 1900 || quickYear > new Date().getFullYear() + 1} onClick={() => void importPdf()}>{busy ? 'Preparando rascunhos...' : 'Criar rascunhos com IA'}</Button>{importProgress && <Alert severity="info">{importProgress}</Alert>}<Typography variant="body2" color="text.secondary">PDF com texto selecionável, até 20 MB e 250 páginas. Imagens, tabelas, fórmulas e gabaritos exigem conferência. O PDF e as questões ficam privados até sua publicação.</Typography><Typography variant="body2">IA configurada: {aiProviders.length ? aiProviders.map(name => providerNames[name] ?? name).join(' → ') : 'nenhuma detectada'}. A troca de provedor por limite ou falha é automática quando houver mais de uma chave.</Typography>{quickPaperReady && <Stack direction="row" gap={1} flexWrap="wrap"><Button onClick={() => setTab(1)}>Conferir dados da prova</Button><Button onClick={() => setTab(2)}>Revisar questões</Button></Stack>}{drafts.length > 0 && <><Typography fontWeight={700}>{drafts.length} rascunhos para revisar</Typography><Stack gap={1}>{drafts.map((draft, index) => <Button key={draft.id || index} variant="outlined" onClick={() => {setQuestion({...newQuestion(papers.find(p => p.id === draft.paperId)), ...draft}); setTab(2);}}>Revisar questão {index + 1}: {draft.text.slice(0, 70)}</Button>)}</Stack></>}</Stack></CardContent></Card>}
    {tab === 0 && papers.filter(item => item.status === 'draft' && !!item.pdfPath).length > 0 && <Card variant="outlined" sx={{mt: 2}}><CardContent><Typography variant="h6">Retomar uma prova já enviada</Typography><Stack gap={1} sx={{mt: 1}}>{papers.filter(item => item.status === 'draft' && !!item.pdfPath).map(item => <Button key={item.id} variant="outlined" disabled={busy} onClick={() => void importPdf(item)}>Retomar importação: {item.title} ({item.year})</Button>)}</Stack></CardContent></Card>}
    {tab === 2 && <Alert severity="info" sx={{mb: 2}}>Para colar texto manualmente, primeiro selecione uma prova já cadastrada. O botão de IA é liberado com pelo menos 20 caracteres. A importação salva rascunhos; nenhum gabarito é publicado sem sua revisão.{importProgress && ` ${importProgress}`}</Alert>}
    {tab === 1 && <Stack direction={{xs: 'column', md: 'row'}} gap={3} alignItems="flex-start"><Box sx={{flex: 2, width: '100%'}}><Typography variant="h6" gutterBottom>{paper.title || 'Nova prova'}</Typography><Stack gap={1.5}>{field('title','Título') }<TextField label="Ano" type="number" value={paper.year} onChange={e => updatePaper('year', Number(e.target.value))} fullWidth size="small"/>{field('banca','Banca')}{field('concurso','Concurso')}{field('orgao','Órgão')}{field('tipo','Tipo de concurso')}{field('cargo','Cargo ou profissão')}{field('escolaridade','Escolaridade')}<TextField label="Matérias, separadas por vírgula (até 5)" value={paper.materias.join(', ')} onChange={e => updatePaper('materias', e.target.value.split(',').map(s => s.trim()).filter(Boolean))} fullWidth size="small"/><TextField label="Fonte original (URL)" value={paper.sourceUrl ?? ''} onChange={e => updatePaper('sourceUrl', e.target.value)} fullWidth size="small"/><TextField label="Atribuição" value={paper.attribution ?? ''} onChange={e => updatePaper('attribution', e.target.value)} fullWidth size="small"/><TextField label="Observações, retificações e versão" value={paper.notes ?? ''} onChange={e => updatePaper('notes', e.target.value)} fullWidth multiline minRows={2} size="small"/><Button component="label" variant="outlined">{pdf ? pdf.name : paper.pdfPath ? 'Substituir PDF da prova' : 'Selecionar PDF da prova'}<input hidden type="file" accept="application/pdf,.pdf" onChange={e => setPdf(e.target.files?.[0] ?? null)}/></Button><Button component="label" variant="outlined">{answerFile ? answerFile.name : 'Selecionar PDF do gabarito (opcional)'}<input hidden type="file" accept="application/pdf,.pdf" onChange={e => setAnswerFile(e.target.files?.[0] ?? null)}/></Button>{paper.answerKeyPath && <Button color="error" onClick={() => updatePaper('answerKeyPath', '')}>Remover gabarito associado</Button>}<Typography variant="body2">Limite: 20 MB por PDF.</Typography><FormControlLabel control={<Checkbox checked={paper.rightsConfirmed === true} onChange={e => updatePaper('rightsConfirmed', e.target.checked)}/>} label="Confirmei o direito de disponibilizar este PDF"/><Stack direction="row" gap={1} flexWrap="wrap"><Button disabled={busy} onClick={() => void saveCurrentPaper('draft')}>Salvar rascunho</Button><Button variant="contained" disabled={busy} onClick={() => void saveCurrentPaper('published')}>Publicar prova</Button><Button onClick={() => {setPaper(newPaper()); setPdf(null); setAnswerFile(null);}}>Nova</Button>{paper.pdfPath && <Button color="error" disabled={busy} onClick={() => {if (window.confirm('Excluir esta prova e os PDFs? Questões não arquivadas impedem a exclusão; tentativas antigas são preservadas.')) void run(async () => {await deletePaper(paper.id); setPaper(newPaper());});}}>Excluir</Button>}</Stack></Stack></Box><Box sx={{flex: 1, width: '100%'}}><Typography variant="h6">Provas cadastradas</Typography>{cursors.paperDraft && <Button disabled={busy} onClick={() => void loadMore('paper', 'draft')}>Mais rascunhos</Button>}{cursors.paperPublished && <Button disabled={busy} onClick={() => void loadMore('paper', 'published')}>Mais publicadas</Button>}<Stack gap={1} sx={{mt: 1}}>{papers.map(p => <Card key={p.id}><CardContent><Typography fontWeight={700}>{p.title} ({p.year})</Typography><Typography variant="body2">{p.status} · {p.banca}</Typography><Button onClick={() => {setPaper(p); setPdf(null); setAnswerFile(null);}}>Editar</Button></CardContent></Card>)}</Stack></Box></Stack>}
    {tab === 2 && <Stack direction={{xs: 'column', md: 'row'}} gap={3} alignItems="flex-start"><Box sx={{flex: 2, width: '100%'}}><TextField select label="Prova de origem" value={question.paperId} onChange={e => {const selected = papers.find(p => p.id === e.target.value); setQuestion({...question, paperId: e.target.value, banca: selected?.banca ?? '', year: selected?.year ?? 0});}} fullWidth sx={{mb: 2}}>{papers.map(p => <MenuItem key={p.id} value={p.id}>{p.title} ({p.year})</MenuItem>)}</TextField><TextField label="Cole aqui o texto bruto de uma ou várias questões" multiline minRows={6} value={raw} onChange={e => setRaw(e.target.value)} fullWidth/>{!question.paperId && <Alert severity="warning" sx={{mt: 1}}>Selecione uma prova de origem na lista acima ou use a aba Importar PDF com IA.</Alert>}<Button sx={{my: 2}} variant="outlined" disabled={busy || !question.paperId || raw.trim().length < 20} onClick={() => void importText()}>Organizar texto com IA</Button>{drafts.length > 0 && <Alert severity="warning" sx={{mb: 2}}>A IA não define o gabarito. Selecione um rascunho, compare com a origem e revise manualmente.</Alert>}<Stack gap={1} sx={{mb: 3}}>{drafts.map((d, i) => <Button key={i} variant="outlined" onClick={() => setQuestion({...newQuestion(papers.find(p => p.id === d.paperId)), ...d})}>Revisar rascunho {i+1}: {d.text.slice(0, 65)}</Button>)}</Stack><Button variant="text" onClick={() => {setQuestion(newQuestion(papers[0])); setManualEditorOpen(true);}}>Criar questão manualmente</Button>
      {(manualEditorOpen || !!question.id) && <><Typography variant="h6">Editor de questão {question.version ? `· versão ${question.version}` : ''}</Typography><Stack gap={1.5} sx={{mt: 2}}><Stack direction={{xs: 'column', md: 'row'}} gap={1.5}>{qfield('sourceText','Texto original copiado',true)}{qfield('text','Enunciado revisado',true)}</Stack>{qfield('contextText','Texto base compartilhado (se houver)',true)}{qfield('number','Número na prova')}<TextField label="Página na prova" type="number" size="small" value={question.page ?? ''} onChange={e => updateQuestion('page', e.target.value ? Number(e.target.value) : undefined)}/><TextField select label="Formato" value={question.format} onChange={e => setQuestion({...question, format: e.target.value as BankQuestion['format'], options: e.target.value === 'true_false' ? ['Certo','Errado'] : ['', '', '', '', ''], correctAnswer: null})}><MenuItem value="multiple">Múltipla escolha</MenuItem><MenuItem value="true_false">Certo ou errado</MenuItem></TextField>{question.options.map((option, i) => <TextField key={i} size="small" label={`Alternativa ${String.fromCharCode(65+i)}`} value={option} disabled={question.format === 'true_false'} onChange={e => updateQuestion('options', question.options.map((x, j) => j === i ? e.target.value : x))}/>)}<TextField select label="Gabarito confirmado" value={question.correctAnswer ?? ''} onChange={e => updateQuestion('correctAnswer', e.target.value === '' ? null : Number(e.target.value))}><MenuItem value="">Não confirmado</MenuItem>{question.options.map((_, i) => <MenuItem key={i} value={i}>{String.fromCharCode(65+i)}</MenuItem>)}</TextField>{qfield('explanation','Explicação revisada',true)}{qfield('subject','Matéria')}{qfield('topic','Assunto')}{qfield('observations','Observações',true)}{qfield('correctionReason','Motivo da correção (se houver)')}<TextField label="Avisos de pendência, separados por linha" multiline minRows={2} value={question.warnings.join('\n')} onChange={e => updateQuestion('warnings', e.target.value.split('\n').map(s => s.trim()).filter(Boolean))}/><FormControlLabel control={<Checkbox checked={question.adapted} onChange={e => updateQuestion('adapted', e.target.checked)}/>} label="Versão adaptada da questão original"/><Stack direction="row" gap={1} flexWrap="wrap"><Button disabled={busy || !question.paperId} onClick={() => void saveCurrentQuestion('draft')}>Salvar rascunho</Button><Button variant="contained" disabled={busy || !question.paperId} onClick={() => void saveCurrentQuestion('published')}>Publicar após revisão</Button><Button onClick={() => setQuestion(newQuestion(papers[0]))}>Nova</Button>{question.id && <Button color="error" disabled={busy} onClick={() => {if (window.confirm('Arquivar esta questão? Tentativas anteriores serão preservadas.')) void run(async () => {await deleteQuestion(question.id); setQuestion(newQuestion());});}}>Arquivar</Button>}</Stack></Stack></>}</Box><Box sx={{flex: 1, width: '100%'}}><Typography variant="h6">Questões cadastradas</Typography>{cursors.questionDraft && <Button disabled={busy} onClick={() => void loadMore('question', 'draft')}>Mais rascunhos</Button>}{cursors.questionPublished && <Button disabled={busy} onClick={() => void loadMore('question', 'published')}>Mais publicadas</Button>}{cursors.questionArchived && <Button disabled={busy} onClick={() => void loadMore('question', 'archived')}>Mais arquivadas</Button>}<Stack gap={1} sx={{mt: 1}}>{questions.map(q => <Card key={q.id}><CardContent><Typography fontWeight={700}>{q.text.slice(0, 90) || '(sem enunciado)'}</Typography><Typography variant="body2">{q.status} · {q.subject} · v{q.version}</Typography><Button onClick={() => setQuestion(q)}>Editar</Button></CardContent></Card>)}</Stack></Box></Stack>}
    {tab === 3 && <Box sx={{maxWidth: 700}}><Typography variant="h6" gutterBottom>Nomes padronizados</Typography><Typography color="text.secondary" sx={{mb: 2}}>Um nome por linha. Novos cadastros reutilizam a grafia cadastrada quando o nome coincide, sem distinção de maiúsculas.</Typography><Stack gap={2}>{(Object.keys(taxonomy) as (keyof Taxonomy)[]).map(key => <TextField key={key} label={key} multiline minRows={3} value={taxonomy[key].join('\n')} onChange={e => setTaxonomy({...taxonomy, [key]: e.target.value.split('\n').map(x => x.trim()).filter(Boolean)})}/>)}</Stack><Button variant="contained" sx={{mt: 2}} disabled={busy} onClick={() => void run(async () => {setTaxonomy(await saveTaxonomy(taxonomy)); setMessage('Taxonomia salva.');})}>Salvar taxonomia</Button></Box>}
    {tab === 4 && <SourceDiscovery onSelect={selected => {setPaper(selected); setPdf(null); setAnswerFile(null); if (selected.pdfPath) {setReviewPaperId(selected.id); setTab(5);} else setTab(1);}}/>}
    {tab === 5 && (reviewPaperId ? <PaperReview key={reviewPaperId} paperId={reviewPaperId} onOpenEditor={selected => {setPaper(selected); setPdf(null); setAnswerFile(null); setTab(1);}} onChanged={() => void refresh()} onBack={() => setReviewPaperId(null)}/> : <Card variant="outlined"><CardContent><Typography variant="h6">Escolha uma prova para revisar</Typography><Typography color="text.secondary" sx={{mb: 2}}>Abra uma prova para ver os dados, todas as questões e as pendências em uma só página. Provas já publicadas também podem ter questões em rascunho.</Typography><Stack gap={1}>{papers.map(item => <Button key={item.id} variant="outlined" onClick={() => setReviewPaperId(item.id)}>{item.title} ({item.year}) · {item.status === 'published' ? 'Publicada' : 'Rascunho'}</Button>)}</Stack></CardContent></Card>)}
  </Container>;
}










