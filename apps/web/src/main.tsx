import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { HealthResponse } from "@fena/shared";
import "./styles.css";

function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("http://localhost:3001/health")
      .then((response) => {
        if (!response.ok) {
          throw new Error(`API returned ${response.status}`);
        }
        return response.json() as Promise<HealthResponse>;
      })
      .then(setHealth)
      .catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : "API unavailable");
      });
  }, []);

  return (
    <main className="shell">
      <section className="panel">
        <p className="eyebrow">Fena engineering assessment</p>
        <h1>Orders module</h1>
        <p className="description">
          Monorepo foundation is ready. Order functionality will be added in subsequent phases.
        </p>
        {health && (
          <div className="status status-ok">
            API connected: {health.service} at {new Date(health.timestamp).toLocaleTimeString()}
          </div>
        )}
        {error && <div className="status status-error">API unavailable: {error}</div>}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
