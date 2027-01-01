-- These never get into a commit, so they never go along when somebody pushes: the hashes of the keys, and
-- the answers. A save writes them in the same transaction all the same.
insert ignore into dolt_ignore (pattern, ignored) values
    ('connections', true), ('asks', true)
