-- A line of each plan for the list, so that it never loads a `value`. An older Blueprint leaves these as they are, and a
-- line counts only while `made_n` is `n`. They start empty: with any other default Dolt writes every row anew.
alter table plans
    add column is_open tinyint,
    add column line longtext,
    add column made_by varchar(16),
    add column made_n bigint unsigned,
    add index plans_open (kind, is_open, project, name)
