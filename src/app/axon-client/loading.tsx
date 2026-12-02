
export default function AxonClientLoading() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        background: "#100C09",
        color: "#FBF6EF",
        fontFamily: "Inter, system-ui, sans-serif"
      }}
      aria-live="polite"
      aria-busy="true"
    >
      <section style={{ width: "min(100%, 360px)", textAlign: "center" }}>
        <div
          style={{
            width: "42px",
            height: "42px",
            margin: "0 auto 22px",
            border: "3px solid #45372B",
            borderTopColor: "#16D2A6",
            borderRadius: "50%",
            animation: "axon-loading-spin 0.9s linear infinite"
          }}
        />
        <p style={{ fontSize: "12px", fontWeight: 800, letterSpacing: "2px", color: "#16D2A6" }}>
          AXON CLIENT
        </p>
        <h1>Verificando seu acesso</h1>
        <p style={{ color: "#A79A8E", fontSize: "14px", lineHeight: 1.6 }}>
          Estamos preparando seu ambiente com segurança.
        </p>
      </section>
      <style>{`
        @keyframes axon-loading-spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </main>
  );
}
