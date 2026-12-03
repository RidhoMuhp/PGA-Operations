"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { Alert, Button, controlBaseClass, FieldLabel } from "@/components/ui";
import { canRoleAccessPath, isAuthRole } from "@/lib/authRoles";

export default function LoginForm({ nextPath }: { nextPath?: string }) {
  const router = useRouter();
  const { refreshSession } = useAuthSession();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "Login gagal.";
        setError(message);
        return;
      }

      const matchedRole =
        typeof payload === "object" &&
        payload !== null &&
        "role" in payload &&
        isAuthRole(payload.role)
          ? payload.role
          : null;

      await refreshSession();

      let destination = "/dashboard";
      if (nextPath) {
        const target = new URL(nextPath, window.location.origin);
        if (
          target.origin === window.location.origin &&
          canRoleAccessPath(matchedRole, target.pathname)
        ) {
          destination = `${target.pathname}${target.search}${target.hash}`;
        }
      }
      router.replace(destination);
    } catch {
      setError("Tidak dapat menghubungi server. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <FieldLabel label="Password akses" required>
        <div className="relative">
          <Lock
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            autoComplete="current-password"
            className={`${controlBaseClass} min-h-11 pl-9 pr-10`}
            id="password"
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Masukkan password"
            required
            type={showPassword ? "text" : "password"}
            value={password}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
            className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </FieldLabel>

      {error && <Alert tone="danger">{error}</Alert>}

      <Button type="submit" size="lg" fullWidth disabled={submitting}>
        {submitting ? "Memeriksa..." : "Masuk ke Sistem"}
      </Button>
    </form>
  );
}
