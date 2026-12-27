insert into connections (kind, project, name, n, value, who, id)
select kind, project, name, n, value, who, id from records where kind not in ('plan', 'project')
