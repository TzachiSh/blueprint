insert into plans (kind, project, name, n, value, who, id)
select r.kind, r.project, r.name, r.n, r.value, r.who, r.id
from records r
join (select kind, project, name, max(n) as n from records where kind in ('plan', 'project') group by kind, project, name) newest
on r.kind = newest.kind and r.project = newest.project and r.name = newest.name and r.n = newest.n
