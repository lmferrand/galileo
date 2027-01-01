// El dibujo de un acorde de guitarra: un trozo de mástil visto de frente, con la 6.ª cuerda a la izquierda.

const ANCHO = 252;
const X = (c: number) => 42 + c * 35;
const Y = (f: number) => 44 + f * 40;
/** El grosor de cada cuerda, de la 6.ª a la 1.ª */
const GROSOR = [3.4, 2.9, 2.4, 1.9, 1.5, 1.2];

export default function DiagramaAcorde({ nombre, forma }: { nombre: string; forma: string }) {
  const trastes = [...forma].map((c) => (c === "x" ? null : Number(c)));
  const pisados = trastes.filter((t): t is number => !!t);
  const maximo = Math.max(0, ...pisados);
  // (si se pasa del 5.º traste, el dibujo empieza más arriba del mástil)
  const primero = maximo > 5 ? Math.min(...pisados) : 1;
  const dicho = trastes.map((t, i) => `${6 - i}.ª ${t === null ? "no se toca" : t ? `traste ${t}` : "al aire"}`).join(", ");
  return (
    <svg className="lc-mastil" viewBox={`0 0 ${ANCHO} 284`} role="img" aria-label={`${nombre}: ${dicho}`}>
      <defs>
        <linearGradient id="lc-madera" x1="0" x2="1">
          <stop offset="0" stopColor="#2b160d" />
          <stop offset="0.5" stopColor="#4a2716" />
          <stop offset="1" stopColor="#2b160d" />
        </linearGradient>
        <radialGradient id="lc-dedo" cx="0.36" cy="0.3" r="0.85">
          <stop offset="0" stopColor="#fbe7bb" />
          <stop offset="0.55" stopColor="#dcae5c" />
          <stop offset="1" stopColor="#8f6527" />
        </radialGradient>
      </defs>
      <rect x={X(0) - 14} y={Y(0)} width={X(5) - X(0) + 28} height={Y(5) - Y(0)} rx="3" fill="url(#lc-madera)" />
      {[3, 5, 7, 9].map((t) => t >= primero && t < primero + 5 && <circle key={t} cx={(X(2) + X(3)) / 2} cy={Y(t - primero) + 20} r="5" fill="#e9dfcb" opacity="0.28" />)}
      {[1, 2, 3, 4, 5].map((f) => (
        <g key={f}>
          <path d={`M${X(0) - 14} ${Y(f)}H${X(5) + 14}`} stroke="#b9a27a" strokeWidth="2.2" />
          <text x="13" y={Y(f) - 15} className="lc-traste">
            {primero + f - 1}
          </text>
        </g>
      ))}
      {primero === 1 ? <rect x={X(0) - 15} y={Y(0) - 5} width={X(5) - X(0) + 30} height="7" rx="2" fill="#efe5d2" /> : <path d={`M${X(0) - 14} ${Y(0)}H${X(5) + 14}`} stroke="#b9a27a" strokeWidth="2.2" />}
      {trastes.map((t, i) => (
        <g key={i} className={t === null ? "muda" : undefined}>
          <path d={`M${X(i)} ${Y(0)}V${Y(5)}`} stroke={i < 3 ? "#cfae80" : "#e2dcd2"} strokeWidth={GROSOR[i]} />
          {t === null ? (
            <path d={`M${X(i) - 6} 17l12 12m0-12-12 12`} className="lc-muda" />
          ) : t === 0 ? (
            <circle cx={X(i)} cy="23" r="6.4" className="lc-aire" />
          ) : (
            <circle cx={X(i)} cy={Y(t - primero) + 20} r="14" fill="url(#lc-dedo)" stroke="#1c0f08" strokeWidth="1.5" />
          )}
          <text x={X(i)} y="272" className={`lc-cifra${t === null ? " nada" : ""}`}>
            {t ?? "×"}
          </text>
        </g>
      ))}
    </svg>
  );
}
