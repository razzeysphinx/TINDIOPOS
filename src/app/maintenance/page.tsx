import { TindioMark } from "@/components/brand/tindio-mark";

export default function MaintenancePage() {
  return (
    <main className="grid min-h-svh place-items-center bg-background px-5 py-8">
      <section className="w-full max-w-xl space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <TindioMark className="mb-6" />
        <p className="text-sm font-medium text-muted-foreground">
          TINDIO maintenance
        </p>

        <h1 className="text-3xl font-semibold tracking-tight">
          We will be back shortly.
        </h1>

        <p className="text-muted-foreground">
          TINDIO is temporarily unavailable while we complete scheduled database maintenance.
          Please retry in a few minutes.
        </p>
      </section>
    </main>
  );
}
