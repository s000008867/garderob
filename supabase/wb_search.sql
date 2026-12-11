create or replace function public.wb_search(p_q text, p_page int default 1)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r extensions.http_response; v text; j jsonb;
begin
  if length(coalesce(p_q,'')) < 2 then return '[]'::jsonb; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '7');
  foreach v in array array['v13','v9','v7','v5','v4'] loop
    begin
      r := extensions.http_get('https://search.wb.ru/exactmatch/ru/common/' || v ||
        '/search?ab_testing=false&appType=1&curr=rub&dest=-1257786&lang=ru&page=' || greatest(1, least(p_page, 10)) ||
        '&query=' || extensions.urlencode(p_q) || '&resultset=catalog&sort=popular&spp=30');
      if r.status = 200 then
        j := r.content::jsonb;
        j := coalesce(j->'data'->'products', j->'products');
        if j is not null and jsonb_array_length(j) > 0 then
          return (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', p->'id', 'name', p->>'name', 'brand', p->>'brand',
                    'price', coalesce((p->'sizes'->0->'price'->>'product')::numeric, (p->>'salePriceU')::numeric) / 100)), '[]'::jsonb)
                  from (select p from jsonb_array_elements(j) p limit 40) t);
        end if;
      end if;
    exception when others then null;
    end;
  end loop;
  return '[]'::jsonb;
end $$;
grant execute on function public.wb_search(text, int) to anon;
