-- Where Blueprint kept each version before Dolt did. It stays as it was, and is there in a new database too:
-- an older Blueprint would make it, and then write into it without a word.
create table if not exists records (
    kind varbinary(16) not null,
    project varbinary(400) not null,
    name varbinary(256) not null,
    n bigint unsigned not null,
    value longtext not null,
    who varbinary(1024) not null,
    id varbinary(800) not null,
    primary key (kind, project, name, n)
)
