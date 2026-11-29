create or replace function public.catalog_question_facets()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with distinct_values as (
    select distinct facet, value
    from public.catalog_questions q
    cross join lateral (values
      ('bancas', q.data->>'banca'),
      ('materias', q.data->>'subject'),
      ('assuntos', q.data->>'topic'),
      ('orgaos', q.data->>'orgao'),
      ('cargos', q.data->>'cargo'),
      ('anos', q.data->>'year'),
      ('escolaridades', q.data->>'escolaridade'),
      ('tipos', q.data->>'tipo')
    ) as facet_value(facet, value)
    where q.status = 'published' and nullif(trim(value), '') is not null
  ), aggregated as (
    select facet, jsonb_agg(value order by value) as options
    from distinct_values group by facet
  )
  select jsonb_build_object('bancas', '[]'::jsonb, 'materias', '[]'::jsonb,
    'assuntos', '[]'::jsonb, 'orgaos', '[]'::jsonb, 'cargos', '[]'::jsonb,
    'anos', '[]'::jsonb, 'escolaridades', '[]'::jsonb, 'tipos', '[]'::jsonb)
    || coalesce((select jsonb_object_agg(facet, options) from aggregated), '{}'::jsonb);
$$;

revoke all on function public.catalog_question_facets() from public, anon, authenticated;
grant execute on function public.catalog_question_facets() to service_role;
