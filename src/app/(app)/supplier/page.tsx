import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getSuppliers, getSupplierPrices } from "@/lib/store-data";
import { rupiah } from "@/lib/format";
import { toggleSupplierFailure } from "@/app/actions";
import { Badge, Card, CardHeader, PageHeader, Table, th, td, tdNum } from "@/components/ui";

export default async function SupplierPage() {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const [suppliers, prices] = await Promise.all([getSuppliers(), getSupplierPrices(session.storeId)]);

  return (
    <>
      <PageHeader
        title="Supplier"
        description="Supplier dan katalog harga di sini adalah simulasi (mock API) untuk demo. Pesanan dikirim lewat webhook ke mock supplier."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {suppliers.map((sup) => (
          <Card key={sup.id} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">{sup.name}</p>
                <p className="text-xs text-ink-muted">
                  {sup.city} · kirim {sup.leadTimeDays} hari · min. order {rupiah(sup.minOrder)} · {sup.productCount} produk
                </p>
              </div>
              {sup.simulateFailure ? <Badge tone="danger">Simulasi gangguan</Badge> : <Badge tone="accent">Normal</Badge>}
            </div>
            {sup.notes && <p className="mt-2 text-sm text-ink-muted">{sup.notes}</p>}
            <form action={toggleSupplierFailure} className="mt-3">
              <input type="hidden" name="supplierId" value={sup.id} />
              <button className="text-xs font-medium text-ink-muted underline underline-offset-2 hover:text-ink">
                {sup.simulateFailure ? "Matikan simulasi gangguan" : "Simulasikan gangguan webhook"}
              </button>
            </form>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader title="Perbandingan harga beli" hint="Harga per unit. Yang ditebalkan adalah harga termurah." />
        <Table
          head={
            <tr>
              <th className={th}>Produk</th>
              {suppliers.map((s) => (
                <th key={s.id} className={`${th} text-right`}>
                  {s.name}
                </th>
              ))}
            </tr>
          }
        >
          {prices.map((p) => {
            const cheapest = Math.min(...p.offers.map((o) => o.unitCost));
            return (
              <tr key={p.productId}>
                <td className={td}>{p.productName}</td>
                {suppliers.map((s) => {
                  const offer = p.offers.find((o) => o.supplierId === s.id);
                  return (
                    <td key={s.id} className={`${tdNum} ${offer?.unitCost === cheapest ? "font-semibold text-accent-strong" : "text-ink-muted"}`}>
                      {offer ? rupiah(offer.unitCost) : "-"}
                      {offer && <span className="block text-[10px] font-normal text-ink-faint">kelipatan {offer.packSize}</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
