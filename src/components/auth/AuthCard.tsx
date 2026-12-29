import { BedDouble, CreditCard, ShieldCheck, UserCheck } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/lib/utils";

const features = [
  { icon: BedDouble, title: "Rooms and beds", desc: "See what's occupied, free or under repair." },
  { icon: CreditCard, title: "Rent", desc: "Monthly rent, online payments and dues in one list." },
  { icon: ShieldCheck, title: "KYC", desc: "Collect and verify tenant documents." },
  { icon: UserCheck, title: "Visitors and complaints", desc: "Approve guests and follow up on repairs." },
];

/** The page around every sign-in form. */
export function AuthCard({ title, subtitle, wide, children }: { title: string; subtitle: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex bg-white">
      <aside className="hidden lg:flex w-[44%] max-w-2xl flex-col justify-between bg-brand-950 text-white p-12 xl:p-16">
        <Logo light />
        <div className="max-w-md">
          <p className="text-4xl leading-tight font-bold tracking-tight text-balance">Run your PG from one place.</p>
          <ul className="mt-10 space-y-6">
            {features.map(({ icon: Icon, title, desc }) => (
              <li key={title} className="flex gap-4">
                <Icon className="w-5 h-5 mt-0.5 shrink-0 text-brand-300" />
                <div>
                  <p className="font-semibold">{title}</p>
                  <p className="text-sm text-brand-200/80">{desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-brand-200/70">Smart PG Management</p>
      </aside>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className={cn("w-full", wide ? "max-w-lg" : "max-w-sm")}>
          <Logo className="lg:hidden mb-10" />
          <h1 className="page-title">{title}</h1>
          <p className="text-slate-600 text-sm mt-1.5 mb-8">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
