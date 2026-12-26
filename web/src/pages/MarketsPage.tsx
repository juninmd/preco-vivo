import { Badge, EmptyState, PageHeader, Skeleton } from "@juninmd/sonido";
import { useCallback } from "react";
import { api } from "../api";
import { money, percent } from "../format";
import { readSplit } from "../market-split";
import { useAsync } from "../useAsync";

export function MarketsPage() {
  const { data, error, loading } = useAsync(useCallback(() => api.markets(), []));
  const split = readSplit(data);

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
          {split && split.items.length > 0 && (
            <section aria-labelledby="split-title">
              <h2 id="split-title">Cesta otimizada</h2>
              <p className="muted small">Comprando cada produto no mercado mais barato, sem trocar de unidade.</p>
              <p className="card">
                Total no menor preço de cada item: <strong>{money(split.totalCents)}</strong>
                {split.bestSingleCents !== null && split.bestSingleStore !== null && (
                  <>
                    {" "}
                    · melhor mercado único: <strong>{money(split.bestSingleCents)}</strong> ({split.bestSingleStore})
                    {split.savingsCents !== null && split.savingsCents > 0
                      ? ` · economia de ${money(split.savingsCents)}`
                      : " · sem economia para dividir"}
                  </>
                )}
              </p>
              {split.bestSingleCents === null && (
                <p className="muted small">
                  Nenhum mercado tem todos os itens da cesta; dividir cobre a lista inteira.
                </p>
              )}
              <ul className="list">
                {split.items.map((item) => {
                  const saving = item.highCents - item.priceCents;
                  return (
                    <li key={`${item.productId}-${item.unit}`} className="row">
                      <span className="grow">
                        <span className="name">{item.name}</span>
                        <span className="muted small">
                          Melhor em {item.storeName} · {item.unit} · até {money(item.highCents)} em outro mercado
                        </span>
                      </span>
                      <span className="price">
                        <span>{money(item.priceCents)}</span>
                        {saving > 0 && <Badge tone="success">economia {money(saving)}</Badge>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
