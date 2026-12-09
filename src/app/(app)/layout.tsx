import { MobileBottomNav, MobileTopBar } from "@/components/layout/mobile-nav";
import { Sidebar } from "@/components/layout/sidebar";
import { requireUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const shellUser = { name: user.name ?? user.email.split("@")[0] ?? "کاربر", email: user.email };
  return (
    <div className="flex min-h-dvh">
      <Sidebar user={shellUser} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 pt-6 pb-24 sm:px-6 lg:px-10 lg:pt-10 lg:pb-12">
          {children}
        </main>
      </div>
      <MobileBottomNav user={shellUser} />
    </div>
  );
}
