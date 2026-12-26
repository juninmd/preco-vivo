# Operação

[← README](../README.md)

## Backup

O SQLite usa WAL: as últimas notas podem estar em `preco-vivo.db-wal`, e copiar só o `.db` com o app rodando perde esses dados. Use `VACUUM INTO`, que gera uma cópia íntegra sem parar o servidor.

```bash
# troque "preco-vivo" pelo nome do seu container
docker exec preco-vivo bun -e "new (require('bun:sqlite').Database)('/data/preco-vivo.db').run(\"VACUUM INTO '/data/backup.db'\")"
docker cp preco-vivo:/data/backup.db "./preco-vivo-$(date +%F).db"
docker exec preco-vivo rm /data/backup.db   # o próximo VACUUM INTO falha se o arquivo existir
```

Confira a cópia:

```bash
bun -e "console.log(new (require('bun:sqlite').Database)('./preco-vivo-$(date +%F).db',{readonly:true}).query('PRAGMA integrity_check').get())"
# { integrity_check: "ok" }
```

## Restauração

1. Pare o container.
2. No volume `/data`, coloque a cópia no lugar de `preco-vivo.db` e apague `preco-vivo.db-wal` e `preco-vivo.db-shm`, se existirem.
3. Suba o container e confira `GET /health`.

## Atualização

Publique a imagem nova e reinicie o container. As migrações do banco rodam na subida, então faça o backup antes. No celular, o app instalado pega a versão nova ao ser aberto com internet; na abertura seguinte ela já vale para o modo offline.
