# API

[← README](../README.md)

Toda rota em `/api/*` pede `Authorization: Bearer <API_TOKEN>`. As respostas são JSON, e os preços vêm em centavos.

## Exemplos

```bash
export API=http://localhost:3000 TOKEN="$API_TOKEN"

# importa uma nota pela URL do QR code (201 nova, 200 se já existia)
curl -X POST "$API/api/receipts" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"url":"<URL do QR code>"}'

# produtos com "café" no nome, maior aumento primeiro
curl "$API/api/products?q=cafe&sort=variation&limit=1" -H "Authorization: Bearer $TOKEN"
```

```json
{
  "items": [
    {
      "id": 1,
      "name": "CAFE PILAO TRAD 500G",
      "unit": "UN",
      "purchases": 28,
      "minCents": 1763,
      "maxCents": 2868,
      "firstCents": 1869,
      "lastCents": 2868,
      "lastSeen": "2026-12-21T21:21:10-03:00",
      "units": 1
    }
  ]
}
```

A busca ignora acento e maiúsculas. `firstCents`, `lastCents`, `minCents` e `maxCents` comparam só compras na mesma unidade (`unit`).

`sort=deals` ordena do maior desconto em relação ao maior preço já pago para o menor.

```bash
# a mesma lista em CSV (separado por vírgula, preços em reais com ponto decimal)
curl "$API/api/products/export.csv?sort=deals" -H "Authorization: Bearer $TOKEN" -o produtos.csv

# mercados pela cesta em comum: `stores` é o ranking, `split` é cada item no mercado mais barato
curl "$API/api/markets/compare" -H "Authorization: Bearer $TOKEN"
```

A comparação só usa produtos vendidos em mais de um mercado, na mesma unidade. Junte os nomes iguais em "Juntar" para a cesta crescer.

## Erros

O corpo é sempre `{ "error": "<mensagem em português>" }`.

| Status | Quando acontece                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------- |
| `400`  | parâmetro ou corpo inválido, como `limit` fora de 1..100 ou um texto que não é URL de nota        |
| `401`  | token ausente ou errado                                                                           |
| `404`  | rota, produto ou sugestão que não existe                                                          |
| `413`  | exportação com mais de 5000 produtos; filtre com `q`                                              |
| `422`  | nota de outro estado, página da SEFAZ que não pôde ser lida ou soma que não fecha; nada é gravado |
| `502`  | a SEFAZ ou o gateway de IA não respondeu, ou respondeu algo inesperado                            |
| `500`  | erro interno; o detalhe vai só para o log do servidor                                             |

## Limites

- Consulta à SEFAZ: 15 segundos e um teto de tamanho para a página.
- Corpo da requisição: 64 KB.
- Página de lista: 30 itens por padrão, 100 no máximo.
