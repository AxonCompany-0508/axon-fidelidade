import { Simbolo } from "@/components/Marca";

export default function AxonClientBrand({
  subtitle = "CLIENT EXPERIENCE"
}: {
  subtitle?: string;
}) {
  return (
    <div className="axon-brand-lockup" aria-label="Axon Client">
      <Simbolo tamanho={40} cor="mint" />
      <span className="axon-brand-type">
        <strong>Axon <em>Client</em></strong>
        <small>{subtitle}</small>
      </span>
    </div>
  );
}
