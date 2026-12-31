select name, max(n) from connections where kind = ? and project = ? group by name order by name
