create extension if not exists http with schema extensions;

create or replace function public.fetch_meta(p_url text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  r extensions.http_response; html text; t text; img text; pr text; wb text; j jsonb; host text; base text; price numeric;
begin
  if p_url !~* '^https?://[^/]+' then return jsonb_build_object('error','bad url'); end if;
  host := lower(substring(p_url from '^https?://([^/:?#]+)'));
  base := substring(p_url from '^(https?://[^/?#]+)');
  if host ~ '^[0-9.:]+$' or host like '%localhost%' or host like '%.internal' or host like '%.local' or host like '%supabase%' then
    return jsonb_build_object('error','bad host');
  end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '7');

  wb := substring(p_url from 'wildberries\.[a-z]+/catalog/([0-9]+)');
  if wb is not null then
    begin
      r := extensions.http_get('https://card.wb.ru/cards/v2/detail?appType=1&curr=rub&dest=-1257786&nm=' || wb);
      j := r.content::jsonb -> 'data' -> 'products' -> 0;
      if j is not null then
        return jsonb_build_object(
          'title', trim(coalesce(j->>'brand','') || ' ' || coalesce(j->>'name','')),
          'price', (select (s->'price'->>'product')::numeric / 100 from jsonb_array_elements(j->'sizes') s where s->'price' is not null limit 1),
          'image', '');
      end if;
    exception when others then null;
    end;
  end if;

  r := extensions.http(('GET', p_url,
        array[extensions.http_header('User-Agent','Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'),
              extensions.http_header('Accept-Language','ru-RU,ru;q=0.9')],
        null, null)::extensions.http_request);
  html := left(coalesce(r.content,''), 2000000);

  t := coalesce(
    (regexp_match(html, '<meta[^>]+property=["'']og:title["''][^>]*content=["'']([^"'']+)', 'i'))[1],
    (regexp_match(html, '<meta[^>]+content=["'']([^"'']+)["''][^>]*property=["'']og:title', 'i'))[1],
    (regexp_match(html, '"@type"\s*:\s*"Product"[^}]*"name"\s*:\s*"([^"]+)"', 'i'))[1],
    (regexp_match(html, '<title[^>]*>([^<]+)', 'i'))[1]);
  img := coalesce(
    (regexp_match(html, '<meta[^>]+property=["'']og:image["''][^>]*content=["'']([^"'']+)', 'i'))[1],
    (regexp_match(html, '<meta[^>]+content=["'']([^"'']+)["''][^>]*property=["'']og:image', 'i'))[1]);
  pr := coalesce(
    (regexp_match(html, '<meta[^>]+(property|itemprop)=["''](product:price:amount|og:price:amount|price)["''][^>]*content=["'']([^"'']+)', 'i'))[3],
    (regexp_match(html, '"price"\s*:\s*"?([0-9][0-9 .,]*)', 'i'))[1]);

  t := trim(replace(replace(replace(replace(coalesce(t,''),'&amp;','&'),'&quot;','"'),'&#39;',''''),'&nbsp;',' '));
  img := replace(coalesce(img,''),'&amp;','&');
  if img like '//%' then img := 'https:' || img; elsif img like '/%' then img := base || img; end if;
  begin
    price := nullif(replace(regexp_replace(coalesce(pr,''), '[^0-9.,]', '', 'g'), ',', '.'), '')::numeric;
  exception when others then price := null;
  end;

  return jsonb_build_object('title', left(t, 200), 'price', case when price > 0 then price end, 'image', img);
exception when others then
  return jsonb_build_object('error', sqlerrm);
end $$;

grant execute on function public.fetch_meta(text) to anon;
alter role anon set statement_timeout = '12s';
notify pgrst, 'reload config';
