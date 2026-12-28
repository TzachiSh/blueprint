-- Who may do what, with the hashes of the keys. It is in no commit, so each version has a row.
create table if not exists connections (
    kind varbinary(16) not null,
    project varbinary(400) not null,
    name varbinary(256) not null,
    n bigint unsigned not null,
    value longtext not null,
    who varbinary(1024) not null,
    id varbinary(800) not null,
    primary key (kind, project, name, n)
)
