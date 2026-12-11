// Gráficas ligeras del Análisis by Connect: HTML + CSS (y un poco de SVG), sin librerías.
// Cada marca tiene su tooltip al pasar el cursor (o al tocarla en el celular).

type Point = { label: string; value: number; tip: string };

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function Axis({ max, fmt }: { max: number; fmt: (v: number) => string }) {
  const ticks = [1, 0.75, 0.5, 0.25, 0];
  return (
    <div className="ch-axis" aria-hidden="true">
      {ticks.map((t) => (
        <div key={t} className="ch-grid" style={{ bottom: `${t * 100}%` }}>
          <span>{fmt(max * t)}</span>
        </div>
      ))}
    </div>
  );
}

export function BarChart({ data, fmt, label }: { data: Point[]; fmt: (v: number) => string; label: string }) {
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const last = data.length - 1;
  return (
    <figure className="ch" role="img" aria-label={label}>
      <div className="ch-plot">
        <Axis max={max} fmt={fmt} />
        <div className="ch-cols">
          {data.map((d, i) => (
            <div key={d.label} className="ch-col" tabIndex={0} data-tip={d.tip}>
              <div className="ch-bar" style={{ height: `${(d.value / max) * 100}%` }}>
                {i === last && d.value > 0 && <span className="ch-val">{fmt(d.value)}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>
      <XLabels labels={data.map((d) => d.label)} />
    </figure>
  );
}

// Altas hacia arriba, bajas hacia abajo.
export function UpDownChart({ data, label }: { data: { label: string; up: number; down: number; tip: string }[]; label: string }) {
  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.up, d.down))));
  return (
    <figure className="ch" role="img" aria-label={label}>
      <div className="ch-legend">
        <span><i className="sw up" />Altas</span>
        <span><i className="sw down" />Bajas</span>
      </div>
      <div className="ch-plot ch-ud">
        <div className="ch-axis" aria-hidden="true">
          {[1, 0.5, 0, -0.5, -1].map((t) => (
            <div key={t} className={`ch-grid${t === 0 ? " zero" : ""}`} style={{ bottom: `${50 + t * 50}%` }}>
              <span>{Math.round(Math.abs(max * t) * 10) / 10}</span>
            </div>
          ))}
        </div>
        <div className="ch-cols">
          {data.map((d) => (
            <div key={d.label} className="ch-col ud" tabIndex={0} data-tip={d.tip}>
              <div className="half top"><div className="ch-bar up" style={{ height: `${(d.up / max) * 100}%` }} /></div>
              <div className="half bottom"><div className="ch-bar down" style={{ height: `${(d.down / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </div>
      <XLabels labels={data.map((d) => d.label)} />
    </figure>
  );
}

export function LineChart({ data, label }: { data: Point[]; label: string }) {
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
  const n = data.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => 100 - (v / max) * 100;
  const pts = data.map((d, i) => `${x(i)},${y(d.value)}`).join(" ");
  const last = data[n - 1];
  return (
    <figure className="ch" role="img" aria-label={label}>
      <div className="ch-plot">
        <Axis max={max} fmt={(v) => String(Math.round(v * 10) / 10)} />
        <svg className="ch-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon points={`${x(0)},100 ${pts} ${x(n - 1)},100`} className="area" />
          <polyline points={pts} className="stroke" />
        </svg>
        <div className="ch-cols">
          {data.map((d, i) => (
            <div key={d.label} className="ch-col pt" tabIndex={0} data-tip={d.tip}>
              <i className={`dot${i === n - 1 ? " last" : ""}`} style={{ bottom: `${100 - y(d.value)}%` }} />
              {i === n - 1 && <span className="ch-val" style={{ bottom: `calc(${100 - y(last.value)}% + 12px)` }}>{last.value}</span>}
            </div>
          ))}
        </div>
      </div>
      <XLabels labels={data.map((d) => d.label)} />
    </figure>
  );
}

export function HBars({ data, fmt }: { data: { label: string; sub?: string; value: number; tip: string }[]; fmt: (v: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="hb">
      {data.map((d) => (
        <div key={d.label} className="hb-row" tabIndex={0} data-tip={d.tip}>
          <div className="hb-head">
            <span><b>{d.label}</b>{d.sub && <span className="muted"> · {d.sub}</span>}</span>
            <b>{fmt(d.value)}</b>
          </div>
          <div className="hb-track"><div className="hb-bar" style={{ width: `${(d.value / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

// "dic 26": en pantallas chicas se oculta el año.
function XLabels({ labels }: { labels: string[] }) {
  return (
    <div className="ch-x" aria-hidden="true">
      {labels.map((l) => {
        const [m, y] = l.split(" ");
        return <span key={l}>{m}{y && <em> {y}</em>}</span>;
      })}
    </div>
  );
}
