"use client";

import { useEffect } from "react";

export default function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/axon-client-sw.js", { scope: "/axon-client", updateViaCache: "none" })
      .catch(() => {
        // A interface continua funcional mesmo quando o navegador não oferece PWA.
      });
  }, []);

  return null;
}
