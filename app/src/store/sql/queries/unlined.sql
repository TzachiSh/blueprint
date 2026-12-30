select project, name, n, value from plans where kind = 'plan' and not (made_n <=> n and made_by <=> ?) limit ?
