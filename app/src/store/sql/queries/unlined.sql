select project, name, n, value from plans
where kind = 'plan' and (project > ? or project = ? and name > ?) and not (made_n <=> n and made_by <=> ?)
order by project, name limit ?
