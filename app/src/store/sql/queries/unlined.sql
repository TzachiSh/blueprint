-- Also those that were there before there were lines: they have no `made_by`.
select project, name, value from plans
where kind = 'plan' and (project > ? or project = ? and name > ?) and not made_by <=> ?
order by project, name limit ?
