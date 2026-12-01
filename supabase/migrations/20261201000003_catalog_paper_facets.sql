create or replace function public.catalog_paper_facets()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with published as (
    select data from public.catalog_papers where status = 'published'
  ), values_by_facet as (
    select facet, trim(value) as value
    from published p
    cross join lateral (values
      ('bancas', p.data->>'banca'),
      ('orgaos', p.data->>'orgao'),
      ('cargos', p.data->>'cargo'),
      ('anos', p.data->>'year'),
      ('escolaridades', p.data->>'escolaridade'),
      ('tipos', p.data->>'tipo')
    ) as entry(facet, value)
    union all
    select 'materias', trim(item #>> '{}')
    from published p
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(p.data->'materias') = 'array' then p.data->'materias' else '[]'::jsonb end
    ) as entries(item)
    where jsonb_typeof(item) = 'string'
  ), unique_options as (
    select distinct facet, value from values_by_facet where value is not null and value <> ''
  ), aggregated as (
    select facet, jsonb_agg(value order by value) as options
    from unique_options group by facet
  )
  select jsonb_build_object('bancas', '[]'::jsonb, 'orgaos', '[]'::jsonb, 'cargos', '[]'::jsonb,
    'anos', '[]'::jsonb, 'escolaridades', '[]'::jsonb, 'tipos', '[]'::jsonb, 'materias', '[]'::jsonb)
    || coalesce((select jsonb_object_agg(facet, options) from aggregated), '{}'::jsonb);
$$;

revoke all on function public.catalog_paper_facets() from public, anon, authenticated;
grant execute on function public.catalog_paper_facets() to service_role;
