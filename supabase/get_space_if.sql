-- Экономия трафика: если версия не изменилась, возвращается только номер версии без данных.
-- Запустить один раз в Supabase → SQL Editor. Приложение работает и без этой функции (просто тратит больше трафика).
create or replace function public.get_space_if(p_code text, p_ver bigint)
returns table(ver bigint, data jsonb)
language sql security definer set search_path = public as $$
  select s.ver::bigint, case when s.ver::bigint = p_ver then null else s.data::jsonb end
  from public.spaces s where s.code = p_code;
$$;
grant execute on function public.get_space_if(text, bigint) to anon, authenticated;
