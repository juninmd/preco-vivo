import { useEffect, useRef, useState } from "react";
import { MarketsPage } from "./pages/MarketsPage";
import { ProductPage } from "./pages/ProductPage";
import { ProductsPage } from "./pages/ProductsPage";
import { ReceiptPage } from "./pages/ReceiptPage";
import { ReceiptsPage } from "./pages/ReceiptsPage";
import { ScanPage } from "./pages/ScanPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SuggestionsPage } from "./pages/SuggestionsPage";

const TABS = [
  { href: "#/scan", label: "Ler nota" },
  { href: "#/products", label: "Produtos" },
  { href: "#/markets", label: "Mercados" },
  { href: "#/receipts", label: "Notas" },
  { href: "#/suggestions", label: "Juntar" },
  { href: "#/settings", label: "Config" },
];

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash || "#/scan");
  const prevHash = useRef(hash);
  useEffect(() => {
    const on = () => {
      // The skip link targets #main; keep the current route instead of falling through to the default page.
      if (window.location.hash === "#main") {
        history.replaceState(null, "", prevHash.current);
        document.getElementById("main")?.focus();
        return;
      }
      prevHash.current = window.location.hash || "#/scan";
      setHash(prevHash.current);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

function Page({ hash }: { hash: string }) {
  const product = /^#\/products\/(\d+)$/.exec(hash);
  if (product) return <ProductPage key={product[1]} id={Number(product[1])} />;
  const receipt = /^#\/receipts\/(\d+)$/.exec(hash);
  if (receipt) return <ReceiptPage key={receipt[1]} id={Number(receipt[1])} />;
  switch (hash) {
    case "#/products":
      return <ProductsPage />;
    case "#/markets":
      return <MarketsPage />;
    case "#/receipts":
      return <ReceiptsPage />;
    case "#/suggestions":
      return <SuggestionsPage />;
    case "#/settings":
      return <SettingsPage />;
    default:
      return <ScanPage />;
  }
}

export default function App() {
  const hash = useHash();
  return (
    <>
      <a className="skip" href="#main">
        Pular para o conteúdo
      </a>
      <main id="main" tabIndex={-1}>
        <Page hash={hash} />
      </main>
      <nav aria-label="Principal" className="tabs">
        {TABS.map((t) => (
          <a key={t.href} href={t.href} aria-current={hash.startsWith(t.href) ? "page" : undefined}>
            {t.label}
          </a>
        ))}
      </nav>
    </>
  );
}
