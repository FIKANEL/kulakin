import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Sidebar } from "@/components/sidebar";
import { logout } from "@/app/actions";

// Every page inside (app) requires the demo session. Pages set their own width with <Page>, because Ringkasan paints a full-width wall.
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  if (!session) redirect("/masuk");
  return (
    <div className="flex min-h-screen flex-col">
      <Sidebar storeName={session.storeName} userName={session.userName} logout={logout} />
      <main className="min-w-0 flex-1 pb-(--tabbar)">{children}</main>
    </div>
  );
}
