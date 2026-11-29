-- Search only messages previously delivered to the authorized bot.
create or replace function public.search_telegram_inbox(p_query text)
returns setof public.telegram_inbox language sql security definer set search_path = '' as $$
  select * from public.telegram_inbox
  where length(trim(p_query)) between 2 and 100
    and (
      text ilike '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
      or file_name ilike '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
      or chat_id = trim(p_query)
      or exists (select 1 from unnest(links) as link where link ilike '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\')
    )
  order by received_at desc, id desc
  limit 50;
$$;
revoke all on function public.search_telegram_inbox(text) from public, anon, authenticated;
grant execute on function public.search_telegram_inbox(text) to service_role;
