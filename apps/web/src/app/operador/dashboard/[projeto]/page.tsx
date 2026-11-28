import { Suspense } from "react";
import { EntregaDashboard } from "@/components/dashboard/EntregaDashboard";

export const metadata = { title: "Dashboard da entrega · Korda" };

export default function Dashboard({ params }: { params: Promise<{ projeto: string }> }) {
  return <Suspense fallback={<main className="op" lang="pt-BR" />}>
    {params.then(({ projeto }) => <EntregaDashboard projeto={decodeURIComponent(projeto)} />)}
  </Suspense>;
}
