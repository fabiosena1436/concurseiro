import {useCallback} from 'react';
import {useBeforeUnload, useBlocker} from 'react-router-dom';
import {Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle} from '@mui/material';

export function UnsavedAnswersDialog({pending}: {pending: boolean}) {
  const blocker = useBlocker(pending);
  useBeforeUnload(useCallback(event => {
    if (!pending) return;
    event.preventDefault();
    event.returnValue = true;
  }, [pending]));

  return <Dialog open={blocker.state === 'blocked'} onClose={() => blocker.reset?.()} aria-labelledby="unsaved-answers-title">
    <DialogTitle id="unsaved-answers-title">Sair desta atividade?</DialogTitle>
    <DialogContent><DialogContentText>
      {pending ? 'Há respostas que ainda aguardam confirmação de salvamento. Fique na atividade para conferir ou tentar salvar novamente.' : 'As respostas já foram salvas. Você pode sair e retomar a atividade depois.'}
    </DialogContentText></DialogContent>
    <DialogActions>
      <Button onClick={() => blocker.reset?.()}>Ficar na atividade</Button>
      <Button onClick={() => blocker.proceed?.()}>{pending ? 'Sair mesmo assim' : 'Sair da atividade'}</Button>
    </DialogActions>
  </Dialog>;
}
