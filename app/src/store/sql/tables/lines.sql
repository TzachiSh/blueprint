-- A line of each plan for the list, so that it never loads a `value`. They start empty, because with any other default Dolt
-- writes every row anew. The core fills them before Blueprint opens.
alter table plans
    add column is_open tinyint,
    add column line longtext,
    add column made_by varchar(16),
    add index plans_open (kind, is_open, project, name)
