import { Alert, Button, Dialog, PageHeader, Skeleton } from "@juninmd/sonido";
import { useCallback, useState } from "react";
import { api, type ReceiptDetail } from "../api";
import { amount, day, money, plural } from "../format";
import { useAsync } from "../useAsync";

let lastDeleted: string | null = null;
/** Store name of the receipt deleted just before navigating to the list; null right after the first read. */
export function takeDeletedReceipt(): string | null {
  const name = lastDeleted;
  lastDeleted = null;
  return name;
}

function DeleteReceipt({ receipt }: { receipt: ReceiptDetail }) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setDeleting(true);
    setError(null);
    try {
      await api.deleteReceipt(receipt.id);
      lastDeleted = `${receipt.storeName}, ${day(receipt.issuedAt)},`;
      window.location.hash = "#/receipts";
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
    }
  };

  return (
    <>
      <Button variant="danger" appearance="outline" onClick={() => setOpen(true)}>
        Excluir nota
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => !deleting && setOpen(next)}
        title="Excluir esta nota?"
        description={
          <>
            Os preços de {day(receipt.issuedAt)} saem do histórico ({plural(receipt.itemCount, "item", "itens")}).
            {receipt.exclusiveProducts > 0 &&
              ` ${plural(receipt.exclusiveProducts, "produto só aparece", "produtos só aparecem")} nesta nota e ${receipt.exclusiveProducts === 1 ? "será excluído" : "serão excluídos"} também.`}{" "}
            Para trazer de volta, leia o QR code do cupom de novo.
          </>
        }
        footer={
          <>
            <Button variant="secondary" disabled={deleting} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={deleting} onClick={() => void confirm()}>
              Excluir nota
            </Button>
          </>
        }
      >
        {error && <Alert tone="danger">{error}</Alert>}
      </Dialog>
    </>
  );
}

export function ReceiptPage({ id }: { id: number }) {
  const { data, error, loading } = useAsync(useCallback(() => api.receipt(id), [id]));

  if (loading && !data) return <Skeleton label="Carregando nota…" rows={6} />;
  if (error || !data)
    return (
      <>
        <a className="back" href="#/receipts">
          ← Notas
        </a>
        <p role="alert" className="error">
          {error ?? "Nota não encontrada."}
        </p>
      </>
    );

  return (
    <section>
      <a className="back" href="#/receipts">
        ← Notas
      </a>
      <PageHeader
        title={data.storeName}
        titleAs="h1"
        accent
        description={[day(data.issuedAt), data.storeAddress].filter(Boolean).join(" · ")}
      />
      <h2>{plural(data.itemCount, "item", "itens")}</h2>
      <ul className="list">
        {data.items.map((item) => (
          <li key={item.line}>
            <a href={`#/products/${item.productId}`} className="row">
              <span className="grow">
                <span className="name">{item.productName}</span>
                {item.productName !== item.description && (
                  <span className="muted small">No cupom: {item.description}</span>
                )}
                <span className="muted small">
                  {amount(item.qty)} {item.unit} × {money(item.unitPriceCents)}
                </span>
              </span>
              <span className="price">{money(item.totalCents)}</span>
            </a>
          </li>
        ))}
      </ul>
      <dl className="receipt-totals">
        {data.discountCents > 0 && (
          <>
            <dt>Total</dt>
            <dd>{money(data.totalCents)}</dd>
            <dt>Desconto</dt>
            <dd>−{money(data.discountCents)}</dd>
          </>
        )}
        <dt className="paid">Pago</dt>
        <dd className="paid">{money(data.paidCents)}</dd>
      </dl>
      <DeleteReceipt receipt={data} />
    </section>
  );
}
