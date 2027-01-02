select count(*) from information_schema.columns where table_schema = database() and table_name = 'plans' and column_name = 'made_by'
