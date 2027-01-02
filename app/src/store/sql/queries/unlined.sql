-- All but those whose line is whole and made by this. So also those from before there were lines, and those whose line broke in the store.
select project, name, n, value from plans
where kind = 'plan' and (project > ? or project = ? and name > ?)
and not (made_by <=> ? and is_open is not null and json_valid(line) <=> 1)
order by project, name limit ?
