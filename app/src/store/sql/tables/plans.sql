-- The plans, and what is known about each project. One row each: the older versions are in the commits.
-- Names are bytes, so they count to the letter. The value is text: as JSON, Dolt would give `1.0` back as `1`.
-- A row names the ask that wrote it. Dolt lets two transactions write the same row when both write the same into it,
-- and so two asks never do.
-- `line` is what the list shows of a plan, so that it never loads a `value`. `made_by` says which code made it.
create table if not exists plans (
    kind varbinary(16) not null,
    project varbinary(400) not null,
    name varbinary(256) not null,
    n bigint unsigned not null,
    value longtext not null,
    who varbinary(1024) not null,
    id varbinary(800) not null,
    is_open tinyint,
    line longtext,
    made_by varchar(16),
    primary key (kind, project, name),
    index plans_open (kind, is_open, project, name)
)
