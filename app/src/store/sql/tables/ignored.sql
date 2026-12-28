-- These never get into a commit, so they never go along when somebody pushes: the hashes of the keys, the answers,
-- and what an older Blueprint left. A save writes them in the same transaction all the same.
insert ignore into dolt_ignore (pattern, ignored) values
    ('connections', true), ('asks', true), ('records', true), ('done', true), ('dolt_schemas', true)
