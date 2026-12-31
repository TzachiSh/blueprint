-- Also those that were there before there were lines: they have no `made_by`. And those whose line broke in the store.
select project, name, value from plans
where kind = 'plan' and (project > ? or project = ? and name > ?) and (not made_by <=> ? or not json_valid(line))
order by project, name limit ?
