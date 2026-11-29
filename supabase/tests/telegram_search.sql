begin;
do $$
begin
  if has_function_privilege('anon', 'public.search_telegram_inbox(text)', 'EXECUTE') then raise exception 'Busca do Telegram exposta ao público'; end if;
  insert into public.telegram_inbox (id, from_id, chat_id, text, links, file_name)
  values (901, '1', '1234', 'Prova de matemática da banca X', array['https://www.gov.br/exemplo.pdf'], 'prova.pdf'),
         (902, '2', '5678', 'Mensagem diferente', array['https://www.gov.br/edital.pdf'], 'edital.pdf');
  if (select count(*) from public.search_telegram_inbox('matemática')) <> 1 then raise exception 'Busca por mensagem falhou'; end if;
  if (select count(*) from public.search_telegram_inbox('edital.pdf')) <> 1 then raise exception 'Busca por arquivo falhou'; end if;
  if (select count(*) from public.search_telegram_inbox('1234')) <> 1 then raise exception 'Busca por chat falhou'; end if;
  if (select count(*) from public.search_telegram_inbox('%')) <> 0 then raise exception 'Curinga ampliou indevidamente a busca'; end if;
end;
$$;
rollback;
