-- Each commit since then has the row again.
select n, value from dolt_history_plans where kind = ? and project = ? and name = ? and n = ? limit 1
