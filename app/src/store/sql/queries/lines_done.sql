select project, name, n, made_n <=> n, is_open, line, made_by from plans
where kind = 'plan' and is_open = 0 and made_n = n and (project > ? or project = ? and name > ?)
and project in (select cast(j.p as binary) from json_table(?, '$[*]' columns (p varchar(400) path '$')) j)
order by project, name limit ?
