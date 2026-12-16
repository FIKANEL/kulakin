import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Sidebar } from "@/components/sidebar";
import { logout } from "@/app/actions";

// Every page inside (app) requires the demo session.
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  if (!session) redirect("/masuk");
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar storeName={session.storeName} userName={session.userName} logout={logout} />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
