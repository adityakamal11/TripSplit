"use client";

import { useEffect, useRef } from "react";
import { useDemoLauncher } from "@/components/Home";
import { ErrorBox, Spinner } from "@/components/ui";

// Direct link for evaluators: /demo creates a fresh pre-filled trip and opens it as the admin.
export default function DemoPage() {
  const { launch, error } = useDemoLauncher();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    launch();
  }, [launch]);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      {error ? (
        <>
          <ErrorBox message={error} />
          <a className="btn-primary" href="/demo">Try again</a>
        </>
      ) : (
        <>
          <Spinner className="h-8 w-8 text-brand-600" />
          <p className="text-slate-600">Setting up your own copy of the Rajasthan demo trip...</p>
        </>
      )}
    </main>
  );
}
