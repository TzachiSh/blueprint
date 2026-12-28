-- The asks that were done, each with its answer.
create table if not exists asks (
    who varbinary(1024) not null,
    id varbinary(800) not null,
    mark text not null,
    answer longtext not null,
    primary key (who, id)
)
