create table if not exists done (
    who varbinary(1024) not null,
    id varbinary(800) not null,
    mark text not null,
    answer longtext not null,
    primary key (who, id)
)
