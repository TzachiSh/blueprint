-- It commits the transaction too. What another session saved without a commit goes into this one, so every save goes
-- this way. A save that touches no plan is an empty commit.
call dolt_commit('--all', '--allow-empty', '--message', ?, '--author', ?)
