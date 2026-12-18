import type { Metadata } from "next";
import DocumentoLegal, { Contacto } from "@/components/DocumentoLegal";
import { DONACION, RESPONSABLE } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacidad · Galileo",
  description: "Qué datos tuyos usa Galileo, para qué, quién los ve y cómo los controlas.",
};

export default function Privacidad() {
  return (
    <DocumentoLegal
      titulo="Privacidad"
      otra={{ href: "/condiciones", texto: "Condiciones de uso" }}
      entradilla={
        <p>
          Galileo es una app para afinar, tocar y grabar música, y para trabajar en equipo con otros músicos. Solo se entra por invitación. Aquí tienes qué datos tuyos usa,
          para qué, quién los ve y cómo los controlas.
        </p>
      }
    >
      <h2>Quién es el responsable</h2>
      <p>
        {RESPONSABLE.nombre} ({RESPONSABLE.documento}), creador de Galileo. Puedes contactar con él <Contacto />.
      </p>

      <h2>Qué datos usa Galileo</h2>
      <ul>
        <li>
          <strong>Tu cuenta:</strong> tu nombre, tu correo y tu contraseña. La contraseña se guarda cifrada: nadie puede leerla, tampoco el responsable. También el instrumento
          que eliges y cuándo aceptaste estas condiciones y cada permiso.
        </li>
        <li>
          <strong>Lo que subes a tu nube:</strong> tus canciones, sus pistas, sus nombres y sus carátulas.
        </li>
        <li>
          <strong>Lo que haces en un equipo:</strong> las canciones del equipo, las tomas que grabas, las partituras, los comentarios y sus respuestas, los mensajes del chat, la mezcla y la edición. En un equipo
          de obra voluntaria, también cuándo aceptaste la donación.
        </li>
        <li>
          <strong>En directo:</strong> quién está conectado y en qué canción, el puntero de cada uno y las videollamadas. La imagen y la voz de la videollamada van de un
          aparato a otro y no se graban ni se guardan en ningún sitio.
        </li>
        <li>
          <strong>Datos técnicos:</strong> la dirección IP y la hora de cada conexión, que los proveedores guardan unos días en sus registros por seguridad.
        </li>
        <li>
          <strong>En tu aparato:</strong> tus canciones, tus tomas y tus ajustes se guardan en el propio aparato y no salen de él si no los subes tú.
        </li>
      </ul>

      <h2>Para qué y con qué derecho</h2>
      <ul>
        <li>
          Para darte lo que pides (afinar, guardar tus canciones, trabajar con tu equipo). Es lo que aceptas en las condiciones de uso.
        </li>
        <li>
          Para subir a tu nube, compartir con tu equipo y encender la cámara y el micro en la videollamada, con tu permiso. Se te pide antes, la primera vez, y puedes
          retirarlo cuando quieras.
        </li>
        <li>Para mantener Galileo seguro (evitar abusos y entradas indebidas), solo con los datos técnicos. Es un interés legítimo.</li>
        <li>
          En un equipo de obra voluntaria, para entregar lo grabado (con tu voz) a {DONACION.entidad}, como aceptaste al entrar (ver las{" "}
          <a href="/condiciones#obra-voluntaria">condiciones de uso</a>).
        </li>
      </ul>
      <p>No hay publicidad. Tus datos no se venden, no se usan para hacer perfiles tuyos ni para entrenar inteligencia artificial.</p>

      <h2>Quién los ve</h2>
      <ul>
        <li>Tu nube: solo tú.</li>
        <li>Un equipo: solo sus músicos, los que han aceptado una invitación. Si alguien sale, deja de verlo.</li>
        <li>La videollamada y los punteros: los del equipo que estén conectados en ese momento.</li>
        <li>
          En un equipo de obra voluntaria, lo grabado y creado en él también lo recibe {DONACION.entidad} ({DONACION.direccion}). Desde que lo recibe, la entidad es la
          responsable de lo que haga con ello.
        </li>
        <li>
          El responsable no mira lo que hay en tu nube ni en tus equipos. Solo entraría si la ley le obliga o para arreglar un fallo que tú le pidas arreglar.
        </li>
        <li>Nadie más, salvo los proveedores que hacen funcionar Galileo, y solo para eso.</li>
      </ul>

      <h2>Los proveedores</h2>
      <ul>
        <li>
          <strong>Supabase:</strong> guarda las cuentas y los archivos y lleva la conexión en directo.
        </li>
        <li>
          <strong>Vercel:</strong> sirve la web de Galileo.
        </li>
        <li>
          <strong>Google y Cloudflare:</strong> ayudan a que dos aparatos se encuentren en la videollamada y solo ven la dirección IP. Si los aparatos no se ven
          directamente, Cloudflare hace de puente; el vídeo y la voz van cifrados y no los puede ver.
        </li>
        <li>
          <strong>Hugging Face:</strong> de ahí se descargan el separador de pistas y las canciones de ejemplo. Ve la dirección IP de tu aparato; tus canciones no se mandan
          allí.
        </li>
        <li>
          <strong>El ordenador del estudio:</strong> si mandas una canción a separar al estudio, viaja a un ordenador del responsable y se borra en cuanto la recoges.
        </li>
      </ul>
      <p>
        Algunos de estos proveedores son de Estados Unidos. Cuando los datos salen de la Unión Europea, lo hacen con las garantías que pide la ley europea (las cláusulas
        contractuales tipo de la Comisión Europea o el Marco de Privacidad de Datos entre la UE y EE. UU.).
      </p>

      <h2>Cuánto tiempo se guardan</h2>
      <ul>
        <li>Mientras tengas la cuenta. Lo que borras se borra en el momento.</li>
        <li>
          Si borras tu cuenta se borra todo lo tuyo a la vez: la cuenta, tu nube, los equipos que creaste (con todo lo de dentro) y lo que subiste, grabaste o escribiste en
          equipos de otros, también tus mensajes del chat.
        </li>
        <li>
          La excepción: lo grabado en una obra voluntaria ya terminada está cedido. Se queda en el equipo sin tu nombre, y lo ya entregado a la entidad lo guarda ella. Para
          eso, pregunta a la propia entidad.
        </li>
        <li>Los registros técnicos de los proveedores se borran solos en pocos días.</li>
      </ul>

      <h2>Tus derechos</h2>
      <p>
        Puedes ver tus datos, descargarlos, corregirlos y borrarlos, oponerte a que se usen o limitarlos, llevártelos a otro sitio y retirar cualquier permiso que hayas dado.
      </p>
      <ul>
        <li>
          Lo más rápido: en Galileo, Ajustes → «Tu cuenta y tus datos». Ahí descargas tus datos, retiras permisos y borras tu cuenta, sin esperar a nadie.
        </li>
        <li>
          También puedes pedirlo <Contacto />. Se contesta en un mes como mucho.
        </li>
        <li>
          Si crees que no se respetan tus derechos, puedes reclamar ante la Agencia Española de Protección de Datos (
          <a href="https://www.aepd.es" rel="noopener noreferrer" target="_blank">
            aepd.es
          </a>
          ).
        </li>
      </ul>

      <h2>Cookies</h2>
      <p>
        Galileo no usa cookies de publicidad ni de seguimiento. Solo guarda en tu aparato lo que necesita para funcionar: tu sesión, tus ajustes y tus canciones.
      </p>

      <h2>Seguridad</h2>
      <p>
        Las conexiones van cifradas. Los archivos están en un almacén privado y solo se abren con enlaces que caducan. La conexión en directo de cada equipo va por un
        canal secreto que solo reciben sus músicos, y nadie puede crearse una cuenta sin invitación.
      </p>

      <h2>Si cambia algo</h2>
      <p>Si esta página cambia en algo importante, Galileo te pedirá aceptarla otra vez al entrar.</p>
    </DocumentoLegal>
  );
}
