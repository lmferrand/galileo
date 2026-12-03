// La hora del servidor, para la sesión en directo de un proyecto (lib/proyectos/sala): cada aparato
// mide cuánto se adelanta o se atrasa su reloj respecto a esta, y así todos cuentan con la misma
// hora al tocar a la vez. (POST: nunca se guarda en caché.)

export async function POST() {
  return Response.json({ ahora: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
