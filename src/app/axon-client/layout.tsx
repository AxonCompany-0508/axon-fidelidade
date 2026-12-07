import type { Metadata, Viewport } from "next";
import PwaRegister from "./_components/PwaRegister";
import "./mobile-first-polish.css";

export const metadata: Metadata = {
  title: {
    default: "Axon Client",
    template: "%s · Axon Client"
  },
  description:
    "Seu espaço exclusivo para acompanhar campanhas, entregas e resultados com a Axon.",
  manifest: "/axon-client/manifest.webmanifest",
  applicationName: "Axon Client",
  icons: {
    icon: ["/axon-client-icon-192.png", "/axon-client-icon.svg"],
    apple: "/axon-client-icon-192.png"
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Axon Client"
  },
  formatDetection: { telephone: false }
};

export const viewport: Viewport = {
  themeColor: "#100C09",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function AxonClientLayout({
  children
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <PwaRegister />
      {children}
    </>
  );
}
