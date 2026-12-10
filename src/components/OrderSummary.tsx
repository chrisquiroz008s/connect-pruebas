"use client";
import { useEffect, useRef, useState } from "react";
import { money, per, serviceFee, totalWithFee } from "@/lib/format";

type P = { id: string; name: string; amount: number; interval: string };

// Resumen al final del formulario: se actualiza con el plan que elija el alumno.
export function OrderSummary({ plans }: { plans: P[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [id, setId] = useState(plans[0]?.id);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.name === "plan_id") setId(t.value);
    };
    form.addEventListener("change", onChange);
    return () => form.removeEventListener("change", onChange);
  }, []);
  const p = plans.find((x) => x.id === id) ?? plans[0];
  if (!p) return null;
  return (
    <div ref={ref} className="glass card stack" style={{ gap: 10 }}>
      <h3>Resumen</h3>
      <div className="row" style={{ justifyContent: "space-between" }}><span>{p.name}</span><span>{money(p.amount)}</span></div>
      <div className="row muted" style={{ justifyContent: "space-between" }}><span>Cargo por servicio</span><span>{money(serviceFee(p.amount))}</span></div>
      <div className="row" style={{ justifyContent: "space-between", borderTop: "1px solid rgba(0,0,0,.08)", paddingTop: 10 }}>
        <b>Total {per(p.interval)}</b><b>{money(totalWithFee(p.amount))}</b>
      </div>
    </div>
  );
}
