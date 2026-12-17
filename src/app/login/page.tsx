import Link from "next/link";
import { ArrowLeft, PackageOpen, ShieldCheck } from "lucide-react";
import LoginForm from "@/components/auth/LoginForm";
import { Alert } from "@/components/ui/Alert";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; setup?: string }>;
}) {
  const params = await searchParams;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center gap-3.5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-xs">
            <PackageOpen size={22} />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-700">
              PT Pancaran Gemilang Abadi
            </p>
            <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900">
              PGA Operations
            </h1>
          </div>
        </div>

        <p className="mb-5 text-sm text-slate-600">
          Masukkan kata sandi anda.
        </p>

        {params.setup === "required" && (
          <Alert tone="warning" className="mb-5">
            Login belum dikonfigurasi. Admin server perlu mengatur variabel autentikasi.
          </Alert>
        )}

        <LoginForm nextPath={params.next} />

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
            <span>Khusus personel internal PGA</span>
          </span>
          <Link
            href="/dashboard"  
            className="inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-800 hover:underline"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Dashboard Umum
          </Link>
        </div>
      </section>
    </main>
  );
}
