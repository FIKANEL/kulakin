import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getSuppliers, getSupplierPrices } from "@/lib/store-data";
import { rupiah } from "@/lib/format";
import { toggleSupplierFailure } from "@/app/actions";
import { Badge, Card, CardHeader, Page, PageHeader, Table, th, td, tdNum, secondaryButton } from "@/components/ui";

export const metadata = { title: "Supplier" };

export default async function SupplierPage() {
  const session = await getSession();
  if (!session) redirect("/masuk");
  const [suppliers, prices] = await Promise.all([getSuppliers(session.storeId), getSupplierPrices(session.storeId)]);

  return (
    <Page>
      <PageHeader title="Supplier" description="Semua supplier di sini tiruan. Pesanan yang Anda setujui dikirim ke server simulasi, bukan ke toko sungguhan." />
      <Card>
        <ul className="divide-y divide-line">
          {suppliers.map((sup) => (
            <li key={sup.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="flex flex-wrap items-center gap-2 text-[17px] font-bold">
                  {sup.name} {sup.simulateFailure && <Badge tone="danger">Sedang dibuat gangguan</Badge>}
                </p>
                <p className="text-ink-muted">
                  {sup.city}, kirim {sup.leadTimeDays} hari, minimum order {rupiah(sup.minOrder)}, {sup.productCount} barang
                </p>
                {sup.notes && <p>{sup.notes}</p>}
              </div>
              <form action={toggleSupplierFailure} className="shrink-0">
                <input type="hidden" name="supplierId" value={sup.id} />
                <button className={secondaryButton}>{sup.simulateFailure ? "Pulihkan" : "Uji gangguan"}</button>
              </form>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Perbandingan harga beli" hint="Harga satuan. Angka di bawahnya kelipatan pembelian. Tebal berarti termurah." />
        {/* Phones: one block per good, so nothing has to be scrolled sideways. */}
        <ul className="divide-y divide-line md:hidden">
          {prices.map((p) => (
            <li key={p.productId} className="px-4 py-2.5">
              <p className="font-semibold">{p.productName}</p>
              {p.offers.map((o) => (
                <p key={o.supplierId} className={`flex justify-between gap-3 text-[15px] ${o.unitCost === p.offers[0].unitCost ? "font-bold" : "text-ink-muted"}`}>
                  <span>{o.supplierName}</span>
                  <span className="shrink-0">
                    {rupiah(o.unitCost)} <span className="font-normal text-ink-muted">{o.packSize > 1 ? `beli per ${o.packSize}` : "satuan"}</span>
                  </span>
                </p>
              ))}
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table
            head={
              <tr>
                <th className={`${th} sticky left-0 bg-surface`}>Barang</th>
                {suppliers.map((s) => (
                  <th key={s.id} className="px-3 py-2 text-right align-bottom font-medium lg:px-4">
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
                  <td className={`${td} sticky left-0 bg-surface`}>{p.productName}</td>
                  {suppliers.map((s) => {
                    const offer = p.offers.find((o) => o.supplierId === s.id);
                    return (
                      <td key={s.id} className={`${tdNum} ${offer?.unitCost === cheapest ? "font-bold" : "text-ink-muted"}`}>
                        {offer ? rupiah(offer.unitCost) : ""}
                        {offer && <span className="block text-[15px] font-normal text-ink-muted">{offer.packSize > 1 ? `beli per ${offer.packSize}` : "satuan"}</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </Table>
        </div>
      </Card>
    </Page>
  );
}
