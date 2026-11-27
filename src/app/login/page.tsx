import { PackageOpen } from "lucide-react";
import LoginForm from "@/components/auth/LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; setup?: string }>;
}) {
  const params = await searchParams;

  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 px-4">
      <section className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-lg">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-600 text-white">
            <PackageOpen size={22} />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">
              PGA Operations
            </p>
            <h1 className="text-xl font-bold text-slate-900">Masuk</h1>
          </div>
        </div>
        {params.setup === "required" && (
          <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
            Login belum dikonfigurasi. Admin server perlu mengatur variabel autentikasi.
          </p>
        )}
        <LoginForm nextPath={params.next} />
      </section>
    </main>
  );
}
