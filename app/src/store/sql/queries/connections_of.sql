select project, name, n, value from connections c where kind = ? and project in (?)
and n = (select max(n) from connections where kind = c.kind and project = c.project and name = c.name)
