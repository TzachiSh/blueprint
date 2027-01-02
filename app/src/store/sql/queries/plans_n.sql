-- Without `value`, Dolt doesn't load the plans.
select name, n from plans where kind = ? and project = ? order by name
