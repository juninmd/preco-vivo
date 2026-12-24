import { Badge, EmptyState, PageHeader, Skeleton } from "@juninmd/sonido";
import { useCallback } from "react";
import { api } from "../api";
import { money, percent } from "../format";
import { useAsync } from "../useAsync";

export function MarketsPage() {
  const { data, error, loading } = useAsync(useCallback(() => api.markets(), []));

  return (
    <section>
      <PageHeader
        title="Mercados"
        titleAs="h1"
        accent
        description="Cesta comparada: o preço mais recente dos produtos vendidos em mais de um mercado, sempre na mesma unidade."
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loading && !data && <Skeleton label="Comparando mercados…" rows={3} />}
      {data && data.productsConsidered === 0 && (
        <EmptyState
          title="Ainda não há produtos em comum"
          description="Registre o mesmo produto em dois mercados e una os nomes iguais em “Juntar” para comparar os preços."
        />
      )}
      {data && data.productsConsidered > 0 && (
        <>
          <p className="muted small">
            {data.productsConsidered} produto(s) em comum. O extra mostra quanto a cesta custa a mais que o menor preço
            de cada item.
          </p>
          <ol className="list">
            {data.stores.map((s, i) => (
              <li key={s.id} className="row">
                <span className="rank muted">{i + 1}º</span>
                <span className="grow">
                  <span className="name">{s.name}</span>
                  <span className="muted small">
                    {s.items} produto(s) · menor preço em {s.bestCount} de {s.items}
                  </span>
                </span>
                <span className="price">
                  <span>{money(s.basketCents)}</span>
                  <Badge tone={s.extraCents === 0 ? "success" : s.extraRatio >= 0.05 ? "danger" : "neutral"}>
                    {s.extraCents === 0 ? "Mais barato" : `+${money(s.extraCents)} (${percent(s.extraRatio)})`}
                  </Badge>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
