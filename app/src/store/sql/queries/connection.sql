select n, value from connections where kind = ? and project = ? and name = ? and (? is null or n = ?) order by n desc limit 1
