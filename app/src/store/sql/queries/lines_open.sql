select project, name, line, made_by from plans
where kind = 'plan' and is_open = 1
and project in (select cast(j.p as binary) from json_table(?, '$[*]' columns (p varchar(400) path '$')) j)
