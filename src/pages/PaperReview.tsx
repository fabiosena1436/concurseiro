import {useCallback, useEffect, useRef, useState} from 'react';
import {useBeforeUnload} from 'react-router-dom';
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, FormControlLabel, MenuItem, Stack, TextField, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import {paperPublicationIssues, questionPublicationIssues, reviewWarnings} from '../../supabase/functions/_shared/catalogCore.mjs';
import {
  deleteQuestion, downloadPaperPdf, getPaper, listQuestions, publishReviewedQuestions, saveQuestion, suggestExplanations,
} from '../services/catalogService';
import type {BankQuestion, Paper} from '../types/catalog';

const PAGE_SIZE = 25;
const AI_BATCH_SIZE = 2;
const PUBLICATION_LIMIT = 500;
const AI_WARNING = 'Análise da IA: ';
const formats = {multiple: 'Múltipla escolha', true_false: 'Certo ou errado'} as const;
type Filter = 'drafts' | 'pending' | 'ready' | 'published' | 'archived';
type Editor = {original: BankQuestion; question: BankQuestion; warningText: string};
type Publication = {ids: string[]; fromEditor: boolean};

const messageFor = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir a operação.';
const labelFor = (question: BankQuestion) => question.number ? `Questão ${question.number}` : 'Questão sem número';
const letterFor = (index: number) => String.fromCharCode(65 + index);
const createEditor = (question: BankQuestion): Editor => ({original: question, question, warningText: (question.warnings ?? []).join('\n')});
const hasChanges = (editor: Editor) => editor.original !== editor.question || editor.warningText !== (editor.original.warnings ?? []).join('\n');
const answerIndex = (question: BankQuestion) => {
  const selected = question.correctAnswer;
  return typeof selected === 'number' && Number.isInteger(selected) && selected >= 0 && Boolean(question.options[selected]?.trim()) ? selected : null;
};
const publicationIssues = (question: BankQuestion) => {
  const warnings = question.status === 'draft' ? reviewWarnings(question.warnings ?? []) : question.warnings ?? [];
  return [...questionPublicationIssues({...question, warnings: []}), ...warnings];
};
const editorQuestion = (editor: Editor) => ({...editor.question, warnings: editor.warningText.split('\n').map(warning => warning.trim()).filter(Boolean)});

async function allQuestions(paperId: string, status: BankQuestion['status']) {
  const items: BankQuestion[] = [];
  let cursor: string | undefined;
  do {
    const page = await listQuestions({paperId}, cursor, status === 'published' ? undefined : status);
    items.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return items;
}

function sourceLink(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function Issues({items}: {items: string[]}) {
  return <Box component="ul" sx={{my: 0, pl: 2.5}}>{[...new Set(items)].map(item => <li key={item}>{item}</li>)}</Box>;
}

export function PaperReview({paperId, onOpenEditor, onChanged, onBack}: {paperId: string; onOpenEditor: (paper: Paper) => void; onChanged: () => void; onBack: () => void}) {
  const [paper, setPaper] = useState<Paper | null>(null);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [filter, setFilter] = useState<Filter>('drafts');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<string[]>([]);
  const [publication, setPublication] = useState<Publication | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [downloading, setDownloading] = useState<'exam' | 'answer' | null>(null);
  const operation = useRef(false);
  const fullScreen = useMediaQuery(useTheme().breakpoints.down('sm'));

  const load = useCallback(async () => {
    const [nextPaper, drafts, published, archived] = await Promise.all([
      getPaper(paperId), allQuestions(paperId, 'draft'), allQuestions(paperId, 'published'), allQuestions(paperId, 'archived'),
    ]);
    setPaper(nextPaper);
    setQuestions([...drafts, ...published, ...archived].sort((a, b) => (Number(a.number) || 9999) - (Number(b.number) || 9999) || a.id.localeCompare(b.id)));
  }, [paperId]);

  useEffect(() => {void load().catch(cause => setError(messageFor(cause)));}, [load]);
  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if (editor && hasChanges(editor)) event.preventDefault();
  }, [editor]));

  const run = async (action: () => Promise<void>) => {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      operation.current = false;
      setBusy(false);
    }
  };

  const replaceQuestion = (saved: BankQuestion) => {
    setQuestions(items => items.map(question => question.id === saved.id ? saved : question));
    if (saved.status !== 'draft' || publicationIssues(saved).length) setSelected(ids => ids.filter(id => id !== saved.id));
  };

  const persist = async (value: Editor) => {
    const input = editorQuestion(value);
    const saved = {...input, ...await saveQuestion(input)};
    replaceQuestion(saved);
    return saved;
  };

  const download = async (current: Paper, kind: 'exam' | 'answer') => {
    setDownloading(kind);
    setError('');
    try {
      const file = await downloadPaperPdf(current, kind);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setDownloading(null);
    }
  };

  if (!paper) return <Stack gap={2}>
    <Box><Button onClick={onBack}>Escolher outra prova</Button></Box>
    <Alert severity={error ? 'error' : 'info'}>{error || 'Carregando prova e questões…'}</Alert>
    {error && <Box><Button disabled={busy} onClick={() => void run(load)}>Tentar novamente</Button></Box>}
  </Stack>;

  const paperIssues = paper.status === 'draft' ? paperPublicationIssues(paper) : [];
  const drafts = questions.filter(question => question.status === 'draft');
  const checks = new Map(drafts.map(question => [question.id, publicationIssues(question)]));
  const ready = drafts.filter(question => !checks.get(question.id)?.length);
  const pending = drafts.filter(question => Boolean(checks.get(question.id)?.length));
  const published = questions.filter(question => question.status === 'published');
  const archived = questions.filter(question => question.status === 'archived');
  const filtered = {drafts, pending, ready, published, archived}[filter];
  const selectedReady = ready.filter(question => selected.includes(question.id));
  const aiEligible = drafts.filter(question => answerIndex(question) !== null && !question.explanation?.trim()
    && !(question.warnings ?? []).some(warning => warning.startsWith(AI_WARNING)));
  const edited = editor ? editorQuestion(editor) : null;
  const editedIssues = edited ? publicationIssues(edited) : [];
  const pendingIndex = pending.findIndex(question => question.id === edited?.id);
  const nextPending = pending[pendingIndex + 1] ?? (pendingIndex > 0 ? pending[0] : undefined);
  const singlePublication = publication?.ids.length === 1
    ? publication.fromEditor ? edited : questions.find(question => question.id === publication.ids[0])
    : null;
  const originalUrl = sourceLink(paper.sourceUrl);
  const documentActions = <Stack direction="row" flexWrap="wrap" gap={0.5}>
    {originalUrl && <Button size="small" href={originalUrl} target="_blank" rel="noopener noreferrer">Fonte original</Button>}
    {paper.pdfPath && <Button size="small" disabled={downloading !== null} onClick={() => void download(paper, 'exam')}>{downloading === 'exam' ? 'Baixando prova…' : 'Baixar PDF da prova'}</Button>}
    {paper.answerKeyPath && <Button size="small" disabled={downloading !== null} onClick={() => void download(paper, 'answer')}>{downloading === 'answer' ? 'Baixando gabarito…' : 'Baixar gabarito'}</Button>}
  </Stack>;

  const openQuestion = (question: BankQuestion) => {
    setError('');
    setEditor(createEditor(question));
  };

  const closeEditor = () => {
    if (busy || (editor && hasChanges(editor) && !window.confirm('Sair desta questão e descartar as alterações ainda não salvas?'))) return;
    setEditor(null);
    setError('');
  };

  const updateQuestion = (patch: Partial<BankQuestion>) => {
    if (!busy) setEditor(current => current ? {...current, question: {...current.question, ...patch}} : null);
  };

  const saveEdit = (next?: BankQuestion) => {
    if (!editor) return;
    void run(async () => {
      const changed = hasChanges(editor);
      if (changed) {
        await persist(editor);
        onChanged();
        setMessage(editor.original.status === 'published' ? 'Alterações salvas. A questão continua publicada.' : 'Alterações salvas.');
      }
      setEditor(next ? createEditor(next) : null);
    });
  };

  const requestPublication = (items: BankQuestion[], fromEditor = false) => {
    setError('');
    setConfirmed(false);
    setPublication({ids: items.map(question => question.id), fromEditor});
  };

  const publish = () => void run(async () => {
    if (!publication || !confirmed) return;
    if (paperIssues.length) throw new Error('Confira os dados e o direito de disponibilizar o PDF antes de publicar.');
    let batch = ready.filter(question => publication.ids.includes(question.id));
    if (publication.fromEditor) {
      if (!editor || !edited || edited.status !== 'draft' || editedIssues.length) throw new Error('Complete a revisão antes de publicar.');
      batch = [hasChanges(editor) ? await persist(editor) : edited];
      if (batch[0]) setEditor(createEditor(batch[0]));
    }
    if (publication.ids.length !== batch.length || !batch.length) throw new Error('A seleção mudou. Atualize a lista e confira as questões novamente.');
    const {published: count} = await publishReviewedQuestions(paperId, batch.map(({id, version}) => ({id, version})));
    const ids = new Set(batch.map(question => question.id));
    setQuestions(items => items.map(question => ids.has(question.id) ? {...question, status: 'published'} : question));
    setPaper({...paper, status: 'published'});
    setSelected(current => current.filter(id => !ids.has(id)));
    setPublication(null);
    if (publication.fromEditor) setEditor(null);
    setMessage(count === 1 ? 'Questão publicada no banco.' : `${count} questões publicadas no banco.`);
    onChanged();
    try {
      await load();
    } catch {
      setError('A publicação foi concluída. Atualize a lista para consultar as versões atuais.');
    }
  });

  const prepareExplanations = () => void run(async () => {
    const batch = aiEligible.slice(0, AI_BATCH_SIZE);
    const {suggestions} = await suggestExplanations(paperId, batch.map(question => question.id));
    let prepared = 0;
    let missing = 0;
    const failures: string[] = [];
    for (const question of batch) {
      const suggestion = suggestions.find(item => item.id === question.id);
      if (!suggestion) {
        failures.push(`${labelFor(question)} sem resposta do assistente.`);
        continue;
      }
      const explanation = suggestion.explanation.trim();
      const reason = suggestion.warning.trim() || (!explanation ? 'Não foi possível justificar a resposta com segurança.' : '');
      const warnings = reason ? [...new Set([...(question.warnings ?? []), AI_WARNING + reason])] : question.warnings;
      try {
        const input = {...question, explanation, warnings};
        replaceQuestion({...input, ...await saveQuestion(input)});
        if (explanation) prepared++;
        else missing++;
      } catch (cause) {
        failures.push(`${labelFor(question)}. ${messageFor(cause)}`);
      }
    }
    if (prepared || missing) onChanged();
    if (failures.length) setError(failures.join(' '));
    if (prepared || missing) setMessage(`${prepared} com justificativa sugerida e ${missing} sem justificativa segura. Confira o resultado na revisão.`);
  });

  const archive = () => {
    if (!editor || !window.confirm(`Arquivar ${labelFor(editor.original).toLocaleLowerCase('pt-BR')}? Ajustes ainda não salvos serão descartados.`)) return;
    void run(async () => {
      await deleteQuestion(editor.original.id, editor.original.version);
      replaceQuestion({...editor.original, status: 'archived', version: editor.original.version + 1});
      setEditor(null);
      setMessage('Questão arquivada.');
      onChanged();
      try {
        await load();
      } catch {
        setError('A questão foi arquivada. Atualize a lista para consultar a versão atual.');
      }
    });
  };

  const removeOption = (index: number) => {
    if (!edited || edited.options.length <= 2) return;
    const selectedAnswer = edited.correctAnswer;
    const options = edited.options.filter((_, i) => i !== index);
    const correctAnswer = selectedAnswer === null || selectedAnswer === index ? null : selectedAnswer > index ? selectedAnswer - 1 : selectedAnswer;
    updateQuestion({options, correctAnswer});
  };

  return <Stack gap={2.5}>
    <Box>
      <Button sx={{mb: 1, px: 0}} disabled={busy} onClick={onBack}>Escolher outra prova</Button>
      <Typography component="h2" variant="h4" fontWeight={800}>{paper.title} ({paper.year})</Typography>
      <Typography color="text.secondary">Revise os rascunhos, confira o gabarito e publique as questões completas.</Typography>
    </Box>
    {!editor && !publication && error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity={error ? 'info' : 'success'}>{message}</Alert>}
    <Card variant="outlined">
      <CardContent>
        <Stack direction={{xs: 'column', sm: 'row'}} justifyContent="space-between" alignItems={{sm: 'flex-start'}} gap={1}>
          <Box>
            <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
              <Typography variant="h6">Dados da prova</Typography>
              <Chip size="small" label={paper.status === 'published' ? 'Publicada' : 'Rascunho privado'}/>
            </Stack>
            <Typography color="text.secondary">{[paper.banca, paper.cargo, paper.orgao].filter(Boolean).join(' · ')}</Typography>
            {documentActions}
          </Box>
          <Button variant="outlined" disabled={busy} onClick={() => onOpenEditor(paper)}>Editar dados e PDF</Button>
        </Stack>
        {paperIssues.length > 0 && <Alert severity="warning" sx={{mt: 1}}>
          <Typography fontWeight={700}>Pendências para publicar a prova</Typography>
          <Issues items={paperIssues}/>
        </Alert>}
      </CardContent>
    </Card>

    <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
      {([{id: 'drafts', title: 'Rascunhos', items: drafts}, {id: 'pending', title: 'Pendentes', items: pending},
        {id: 'ready', title: 'Prontas', items: ready}, {id: 'published', title: 'Publicadas', items: published},
        {id: 'archived', title: 'Arquivadas', items: archived}] as const).map(item => <Button
        key={item.id} disabled={busy} variant={filter === item.id ? 'contained' : 'outlined'} aria-pressed={filter === item.id}
        onClick={() => {setFilter(item.id); setVisible(PAGE_SIZE);}}>{item.title} ({item.items.length})</Button>)}
      <Button disabled={busy} onClick={() => void run(load)}>Atualizar lista</Button>
    </Stack>

    {drafts.length > 0 && <Stack direction={{xs: 'column', md: 'row'}} gap={2} alignItems={{md: 'center'}} justifyContent="space-between">
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {nextPending && <Button variant="contained" disabled={busy} onClick={() => openQuestion(nextPending)}>Revisar próxima pendente</Button>}
        {aiEligible.length > 0 && <Button variant="outlined" disabled={busy} onClick={prepareExplanations}>
          {busy ? 'Aguarde…' : `Sugerir justificativas para ${Math.min(AI_BATCH_SIZE, aiEligible.length)}`}
        </Button>}
      </Stack>
      {ready.length > 0 && <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
        <Button disabled={busy || selectedReady.length >= Math.min(ready.length, PUBLICATION_LIMIT)}
          onClick={() => setSelected(ready.slice(0, PUBLICATION_LIMIT).map(question => question.id))}>
          {ready.length > PUBLICATION_LIMIT ? 'Selecionar 500 prontas' : 'Selecionar prontas'}
        </Button>
        {selectedReady.length > 0 && <Button disabled={busy} onClick={() => setSelected([])}>Limpar seleção</Button>}
        <Button variant="contained" disabled={busy || !selectedReady.length || paperIssues.length > 0}
          onClick={() => requestPublication(selectedReady)}>Publicar seleção ({selectedReady.length})</Button>
      </Stack>}
    </Stack>}

    {!filtered.length && <Alert severity="info">{filter === 'drafts' ? 'Nenhum rascunho nesta prova.' : 'Nenhuma questão neste filtro.'}</Alert>}
    {filtered.slice(0, visible).map(question => {
      const issues = checks.get(question.id) ?? [];
      const isReady = question.status === 'draft' && issues.length === 0;
      const label = labelFor(question);
      return <Card variant="outlined" key={question.id}>
        <CardContent sx={{p: 2, '&:last-child': {pb: 2}}}>
          <Stack direction={{xs: 'column', md: 'row'}} gap={1} alignItems={{md: 'center'}} justifyContent="space-between">
            <Box sx={{minWidth: 0}}>
              <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
                <Typography fontWeight={700}>{label}</Typography>
                <Chip size="small" color={question.status === 'published' ? 'primary' : isReady ? 'success' : issues.length ? 'warning' : 'default'}
                  label={question.status === 'published' ? 'Publicada' : question.status === 'archived' ? 'Arquivada' : isReady ? 'Pronta para aprovação' : 'Pendente'}/>
              </Stack>
              <Typography variant="body2" sx={{overflowWrap: 'anywhere', mt: 0.5}} color="text.secondary">{question.text?.slice(0, 130) || 'Sem enunciado'}{question.text?.length > 130 ? '…' : ''}</Typography>
              {issues.length > 0 && <Typography variant="body2" component="div" sx={{mt: 0.75}}><Issues items={issues}/></Typography>}
            </Box>
            <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.5} sx={{flexShrink: 0}}>
              {isReady && <Checkbox size="small" checked={selected.includes(question.id)}
                disabled={busy || (selectedReady.length >= PUBLICATION_LIMIT && !selected.includes(question.id))}
                onChange={event => {const checked = event.target.checked; setSelected(ids => checked ? [...ids, question.id] : ids.filter(id => id !== question.id));}}
                slotProps={{input: {'aria-label': `Incluir ${label.toLocaleLowerCase('pt-BR')} no lote`}}}/>}
              <Button variant={isReady ? 'outlined' : 'contained'} disabled={busy} aria-label={`Revisar ${label.toLocaleLowerCase('pt-BR')}`}
                onClick={() => openQuestion(question)}>Revisar</Button>
              {isReady && <Button variant="contained" disabled={busy || paperIssues.length > 0}
                aria-label={`Aprovar ${label.toLocaleLowerCase('pt-BR')} e publicar`} onClick={() => requestPublication([question])}>Aprovar e publicar</Button>}
            </Stack>
          </Stack>
        </CardContent>
      </Card>;
    })}
    {filtered.length > visible && <Box><Button variant="outlined" disabled={busy} onClick={() => setVisible(count => count + PAGE_SIZE)}>
      Mostrar mais questões ({filtered.length - visible})
    </Button></Box>}

    {editor && edited && <Dialog fullWidth fullScreen={fullScreen} maxWidth="md" open onClose={closeEditor} aria-labelledby="question-review-title">
      <DialogTitle id="question-review-title">Revisar {labelFor(editor.original).toLocaleLowerCase('pt-BR')}</DialogTitle>
      <DialogContent dividers>
        <Stack gap={2}>
          {error && !publication && <Alert severity="error">{error}</Alert>}
          {editedIssues.length > 0 && edited.status !== 'archived' && <Alert severity="warning">
            <Typography fontWeight={700}>Pendências para {edited.status === 'published' ? 'salvar a questão publicada' : 'aprovar a questão'}</Typography>
            <Issues items={editedIssues}/>
          </Alert>}
          {edited.status === 'draft' && paperIssues.length > 0 && <Alert severity="info">A prova ainda tem pendências de publicação. Salve a revisão e confira os dados da prova.</Alert>}
          {edited.status === 'draft' && answerIndex(edited) === null && <Typography variant="body2" color="text.secondary">
            Confirme o gabarito na fonte e salve o rascunho para pedir uma sugestão de justificativa à IA.
          </Typography>}
          {documentActions}
          <Stack direction={{xs: 'column', sm: 'row'}} gap={1.5}>
            <TextField fullWidth label="Número na prova" value={edited.number ?? ''} disabled={busy} onChange={event => updateQuestion({number: event.target.value})}/>
            <TextField fullWidth label="Página na prova" type="number" value={edited.page ?? ''} disabled={busy} slotProps={{htmlInput: {min: 1}}}
              onChange={event => updateQuestion({page: event.target.value ? Number(event.target.value) : undefined})}/>
            <TextField select fullWidth label="Formato" value={edited.format} disabled={busy} onChange={event => {
              const format = event.target.value as BankQuestion['format'];
              updateQuestion({format, options: format === 'true_false' ? ['Certo', 'Errado'] : ['', ''], correctAnswer: null});
            }}>{Object.entries(formats).map(([id, label]) => <MenuItem key={id} value={id}>{label}</MenuItem>)}</TextField>
          </Stack>
          <TextField label="Trecho original da prova" multiline minRows={2} value={edited.sourceText ?? ''} disabled={busy}
            onChange={event => updateQuestion({sourceText: event.target.value})}/>
          <TextField label="Texto base compartilhado (opcional)" multiline minRows={2} value={edited.contextText ?? ''} disabled={busy}
            onChange={event => updateQuestion({contextText: event.target.value})}/>
          <TextField label="Enunciado revisado" multiline minRows={2} value={edited.text ?? ''} disabled={busy}
            onChange={event => updateQuestion({text: event.target.value})}/>
          <Typography fontWeight={700}>Alternativas</Typography>
          {edited.options.map((value, index) => <Stack key={index} direction="row" gap={1} alignItems="center">
            <TextField fullWidth multiline label={`Alternativa ${letterFor(index)}`} value={value} disabled={busy || edited.format === 'true_false'}
              onChange={event => updateQuestion({options: edited.options.map((option, i) => i === index ? event.target.value : option)})}/>
            {edited.format === 'multiple' && edited.options.length > 2 && <Button disabled={busy} size="small" onClick={() => removeOption(index)}
              aria-label={`Remover alternativa ${letterFor(index)}`}>Remover</Button>}
          </Stack>)}
          {edited.format === 'multiple' && edited.options.length < 5 && <Box><Button disabled={busy}
            onClick={() => updateQuestion({options: [...edited.options, '']})}>Adicionar alternativa</Button></Box>}
          {edited.format === 'true_false' && (edited.options.length !== 2 || edited.options[0] !== 'Certo' || edited.options[1] !== 'Errado') &&
            <Box><Button disabled={busy} onClick={() => updateQuestion({options: ['Certo', 'Errado'], correctAnswer: null})}>
              Padronizar opções Certo e Errado
            </Button></Box>}
          <TextField select label="Gabarito conferido na fonte" value={answerIndex(edited) ?? ''} disabled={busy}
            onChange={event => updateQuestion({correctAnswer: event.target.value === '' ? null : Number(event.target.value)})}>
            <MenuItem value="">Pendente</MenuItem>
            {edited.options.map((option, index) => <MenuItem key={index} value={index} disabled={!option.trim()}>{letterFor(index)} · {option.slice(0, 90)}</MenuItem>)}
          </TextField>
          <TextField label="Justificativa revisada" multiline minRows={3} value={edited.explanation ?? ''} disabled={busy}
            onChange={event => updateQuestion({explanation: event.target.value})}/>
          <Stack direction={{xs: 'column', sm: 'row'}} gap={1.5}>
            <TextField fullWidth label="Matéria" value={edited.subject ?? ''} disabled={busy} onChange={event => updateQuestion({subject: event.target.value})}/>
            <TextField fullWidth label="Assunto" value={edited.topic ?? ''} disabled={busy} onChange={event => updateQuestion({topic: event.target.value})}/>
          </Stack>
          <TextField label="Avisos, um por linha" multiline minRows={2} value={editor.warningText} disabled={busy}
            helperText="Remova um aviso depois de resolver a pendência e conferir a fonte."
            onChange={event => {const warningText = event.target.value; setEditor(current => current ? {...current, warningText} : null);}}/>
          <TextField label="Observações" multiline value={edited.observations ?? ''} disabled={busy}
            onChange={event => updateQuestion({observations: event.target.value})}/>
          <TextField label="Motivo da correção" value={edited.correctionReason ?? ''} disabled={busy}
            onChange={event => updateQuestion({correctionReason: event.target.value})}/>
          <FormControlLabel label="Questão adaptada da prova original" control={<Checkbox checked={edited.adapted}
            disabled={busy} onChange={event => updateQuestion({adapted: event.target.checked})}/>}/>
        </Stack>
      </DialogContent>
      <DialogActions sx={{flexWrap: 'wrap', gap: 0.5, px: 2}}>
        {edited.status === 'draft' && <Button color="error" disabled={busy} onClick={archive}>Arquivar</Button>}
        <Button disabled={busy} onClick={closeEditor}>Fechar</Button>
        <Button variant="outlined" disabled={busy || !hasChanges(editor) || (edited.status === 'published' && editedIssues.length > 0)}
          onClick={() => saveEdit()}>{edited.status === 'draft' ? 'Salvar rascunho' : 'Salvar alterações'}</Button>
        {edited.status === 'draft' && nextPending && <Button disabled={busy} onClick={() => saveEdit(nextPending)}>
          {hasChanges(editor) ? 'Salvar e revisar próxima' : 'Revisar próxima pendente'}
        </Button>}
        {edited.status === 'draft' && <Button variant="contained" disabled={busy || editedIssues.length > 0 || paperIssues.length > 0}
          onClick={() => requestPublication([edited], true)}>Aprovar e publicar</Button>}
      </DialogActions>
    </Dialog>}

    {publication && <Dialog fullWidth maxWidth="xs" open onClose={() => {if (!busy) setPublication(null);}} aria-labelledby="publication-title">
      <DialogTitle id="publication-title">{publication.ids.length === 1 ? 'Aprovar e publicar questão' : `Publicar ${publication.ids.length} questões`}</DialogTitle>
      <DialogContent>
        <Stack gap={1}>
          {error && <Alert severity="error">{error}</Alert>}
          {singlePublication && <Typography fontWeight={700}>{labelFor(singlePublication)}</Typography>}
          <Typography>{paper.status === 'draft' ? 'A prova e as questões selecionadas ficarão públicas juntas.' : 'A aprovação disponibiliza as questões no banco público.'}</Typography>
          {publication.fromEditor && editor && hasChanges(editor) && <Typography variant="body2" color="text.secondary">Os ajustes da questão serão salvos antes da publicação.</Typography>}
          <FormControlLabel control={<Checkbox checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)}/>}
            label="Conferi o enunciado, as alternativas, o gabarito e a justificativa na fonte."/>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => setPublication(null)}>Voltar à revisão</Button>
        <Button variant="contained" disabled={busy || !confirmed} onClick={publish}>{busy ? 'Publicando…' : 'Confirmar publicação'}</Button>
      </DialogActions>
    </Dialog>}
  </Stack>;
}
