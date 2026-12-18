import type { Metadata } from "next";
import DocumentoLegal from "@/components/DocumentoLegal";
import { DONACION, RESPONSABLE } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Condiciones de uso · Galileo",
  description: "Las normas para usar Galileo: tu cuenta, lo que subes, los equipos y la confidencialidad.",
};

export default function Condiciones() {
  return (
    <DocumentoLegal
      titulo="Condiciones de uso"
      otra={{ href: "/privacidad", texto: "Privacidad" }}
      entradilla={<p>Al aceptar tu invitación y usar Galileo aceptas estas condiciones. Son cortas a propósito: léelas, te llevará un par de minutos.</p>}
    >
      <h2>Qué es Galileo</h2>
      <p>
        Un afinador, un estudio para grabar y mezclar, y equipos para trabajar con otros músicos. Es gratis y solo se entra por invitación. Lo ofrece {RESPONSABLE.nombre} (
        {RESPONSABLE.documento}).
      </p>

      <h2>Tu cuenta</h2>
      <p>
        Es personal. No la compartas ni des tu contraseña a nadie, y avisa si crees que alguien ha entrado con ella. Lo que se haga desde tu cuenta corre de tu cuenta.
      </p>

      <h2>Lo que subes y grabas sigue siendo tuyo</h2>
      <p>
        Tus canciones, tomas, partituras y mezclas son tuyas. Al usar Galileo solo das permiso para guardarlas y enseñarlas a quien tú elijas (tu equipo), lo justo para que la
        app funcione. Galileo no publica nada tuyo, no lo vende y no lo usa para otra cosa. La única excepción son los equipos de obra voluntaria, si aceptas entrar en
        ellos (<a href="#obra-voluntaria">más abajo</a>).
      </p>

      <h2>Los derechos de la música</h2>
      <p>
        Sube solo canciones que sean tuyas o que tengas permiso para usar. Si subes la canción de otro sin permiso, respondes tú ante su autor. Si alguien avisa con razón de que
        algo infringe sus derechos, se quitará.
      </p>

      <h2>Lo de un equipo es confidencial</h2>
      <p>
        Lo que veas y oigas en un equipo (canciones, tomas, partituras, propuestas y videollamadas) es de quien lo hizo y no sale del equipo. Te comprometes a no difundirlo, a no
        sacarlo del equipo sin el permiso de su autor y a no grabar las videollamadas sin el permiso de todos. Este compromiso sigue aunque salgas del equipo.
      </p>

      <h2>Quién decide en un equipo</h2>
      <p>
        Quien crea el equipo invita a los músicos, añade y quita canciones, puede marcarlo como obra voluntaria, darlo por terminado y borrarlo entero. Los demás pueden salir
        cuando quieran. Si sales, lo que grabaste se queda en el equipo, salvo que lo quites antes o borres tu cuenta.
      </p>
      <p>
        Un equipo terminado ya no cambia: nadie puede grabar, editar, añadir ni quitar nada, ni entra nadie más. Se puede seguir escuchando. Darlo por terminado no tiene vuelta
        atrás.
      </p>

      <h2 id="obra-voluntaria">Equipos de obra voluntaria</h2>
      <p>
        Quien crea un equipo puede marcarlo como obra voluntaria. Entonces todo lo que se graba y se crea en él (tomas, partituras, propuestas, la mezcla, la edición y las
        canciones terminadas) se dona a {DONACION.entidad} ({DONACION.comun}, {DONACION.direccion}) para que lo use sin ánimo de lucro.
      </p>
      <ul>
        <li>
          <strong>Es voluntario y gratis.</strong> Participas sin cobrar nada, ni ahora ni después. Para entrar en el equipo tienes que aceptarlo marcando su casilla. Si el
          equipo se marca cuando ya estás dentro, se te pregunta al volver a abrirlo, y si no lo aceptas no puedes seguir en él.
        </li>
        <li>
          <strong>Qué cedes.</strong> Cedes gratis y en exclusiva a {DONACION.entidad} tus derechos de autor y de artista intérprete sobre lo que grabes y crees en ese
          equipo: reproducirlo, distribuirlo, comunicarlo al público (también por internet) y transformarlo (editarlo, mezclarlo o adaptarlo). La cesión vale en todo el
          mundo, por todo el tiempo que permita la ley y para cualquier uso sin ánimo de lucro de la entidad. Lo que tengas fuera de ese equipo no se cede.
        </li>
        <li>
          <strong>Cuándo queda cedido.</strong> Cuando quien creó el equipo lo da por terminado. Desde ese momento ya no se puede cambiar nada. Hasta entonces, si borras tu
          cuenta, se borra lo que grabaste.
        </li>
        <li>
          <strong>Después.</strong> Lo cedido es de la entidad. Si luego borras tu cuenta, se queda en el equipo sin tu nombre, y lo que ya se le haya entregado sigue siendo
          suyo. Tus derechos morales (por ejemplo, que se reconozca que es tuyo) siguen siendo tuyos, como dice la ley.
        </li>
        <li>
          <strong>Si eres menor de edad,</strong> necesitas el permiso de tus padres o tutores para aceptar la donación.
        </li>
      </ul>

      <h2>Usarlo bien</h2>
      <p>
        Nada ilegal, ofensivo ni que moleste o acose a otros. No intentes entrar donde no te han invitado ni saltarte la seguridad de la app.
      </p>

      <h2>Sin garantías</h2>
      <p>
        Galileo se ofrece tal cual, gratis y en desarrollo: puede fallar, cambiar o dejar de estar disponible. Guarda copia de lo que te importe. Dentro de lo que permite la
        ley, el responsable no responde de lo que se pierda o de los daños que pueda causar su uso.
      </p>

      <h2>Darte de baja</h2>
      <p>
        Puedes borrar tu cuenta cuando quieras, en Ajustes → «Tu cuenta y tus datos», y se borra todo lo tuyo, salvo lo ya cedido en una obra voluntaria terminada. Si
        alguien no cumple estas condiciones, su cuenta se puede cerrar.
      </p>

      <h2>Si cambian</h2>
      <p>Si estas condiciones cambian en algo importante, Galileo te pedirá aceptarlas otra vez al entrar. Se rigen por la ley española.</p>
    </DocumentoLegal>
  );
}
