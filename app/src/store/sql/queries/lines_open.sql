-- Also those whose line isn't made from the version that is there: only the core can tell whether they are open.
select project, name, n, made_n <=> n, is_open, line, made_by from plans
where kind = 'plan' and (is_open = 1 or not made_n <=> n)
and project in (select cast(j.p as binary) from json_table(?, '$[*]' columns (p varchar(400) path '$')) j)
