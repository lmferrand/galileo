// Oír una toma de piano con otro piano u otros efectos antes de ponérselos: toca sus notas una y otra vez,
// y los mandos se oyen al moverlos. Pasa también por los mandos del canal con que se grabó.

import { nuevoLimitador } from "../mesa/bloques";
import { Canal } from "../mesa/mesa";
import type { AjustesPiano } from "./ajustes";
import { PianoCola, type CargaPiano } from "./cola";
import { FOTOGRAMAS, hastaElPedal, type NotasPiano } from "./notas";
import type { ComoSeGrabo } from "./rehacer";
import { seguirAltavoz } from "@/lib/salidaAudio";

/** Lo que se prepara por delante (s): que la pantalla se entretenga no deja notas sin tocar */
const DELANTE = 0.4;

export class OirPiano {
  private ctx: AudioContext | null = null;
  private piano: PianoCola | null = null;
  private canal: Canal | null = null;
  private reloj: ReturnType<typeof setInterval> | null = null;
  private notas: { midi: number; fuerza: number; ini: number; fin: number }[];
  private pedales: { en: number; abajo: boolean }[];

  constructor(
    x: NotasPiano,
    private como: ComoSeGrabo,
    private alCambiar: () => void,
  ) {
    const primera = Math.min(...x.notas.map((n) => n.ini));
    const s = (f: number) => Math.max(0, f - primera) / FOTOGRAMAS;
    const otra = new Map<number, number>();
    this.notas = hastaElPedal(x)
      .reverse()
      .map((n) => {
        // (la misma tecla otra vez corta lo que sonaba)
        const fin = Math.min(n.fin, otra.get(n.midi) ?? Infinity);
        otra.set(n.midi, n.ini);
        return { midi: n.midi, fuerza: n.fuerza, ini: s(n.ini), fin: s(fin) };
      })
      .reverse();
    this.pedales = x.pedal.flatMap((p) => [
      { en: s(p.ini), abajo: true },
      { en: s(p.fin), abajo: false },
    ]);
  }

  get sonando() {
    return this.ctx !== null;
  }
  get carga(): CargaPiano | null {
    return this.piano?.carga ?? null;
  }

  aplicar(a: AjustesPiano) {
    this.como = { ...this.como, piano: a };
    this.piano?.aplicar(a);
  }

  /** Hay que llamarlo desde un toque. Desde el principio, en bucle, hasta `parar` */
  async empezar() {
    if (this.ctx) return;
    const ctx = seguirAltavoz(new AudioContext({ latencyHint: "playback" }));
    this.ctx = ctx;
    this.alCambiar();
    const despierta = ctx.resume().catch(() => undefined);
    const puede = (modulo: string) =>
      ctx.audioWorklet.addModule(modulo).then(
        () => true,
        () => false,
      );
    const [compresor, limitador] = await Promise.all([puede("/compresor.worklet.js"), puede("/limitador.worklet.js"), despierta]);
    if (this.ctx !== ctx) return;
    const piano = new PianoCola(ctx, { ajustes: this.como.piano, compresorSinEspera: compresor, solo: this.notas });
    this.piano = piano;
    piano.suscribir(this.alCambiar);
    const canal = new Canal(ctx, false, false);
    canal.aplicar(this.como.canal);
    this.canal = canal;
    const general = ctx.createGain();
    general.gain.value = this.como.general;
    piano.salida.connect(canal.entrada);
    canal.salida.connect(general).connect(nuevoLimitador(ctx, limitador)).connect(ctx.destination);
    // (si el primero no se puede bajar, empieza en cuanto haya uno: otro, o ese al volver la conexión)
    const arrancar = () => {
      if (this.ctx === ctx && !this.reloj && piano.carga.lista) this.tocar(ctx, piano);
    };
    piano.suscribir(arrancar);
    await piano.cargar();
    arrancar();
  }

  /** Va programando las notas, vuelta tras vuelta */
  private tocar(ctx: AudioContext, piano: PianoCola) {
    const dura = this.notas.reduce((m, n) => Math.max(m, n.fin), 0) + 1.5;
    let vuelta = ctx.currentTime + 0.15;
    let i = 0;
    let j = 0;
    const programar = () => {
      const hasta = ctx.currentTime + DELANTE;
      for (;;) {
        while (i < this.notas.length && vuelta + this.notas[i].ini < hasta) {
          const n = this.notas[i++];
          piano.tocarNota(n.midi, n.fuerza, vuelta + n.ini, vuelta + n.fin);
        }
        while (j < this.pedales.length && vuelta + this.pedales[j].en < hasta) {
          const p = this.pedales[j++];
          piano.pedalEn(p.abajo, vuelta + p.en);
        }
        if (vuelta + dura >= hasta) return;
        vuelta += dura;
        i = 0;
        j = 0;
      }
    };
    programar();
    this.reloj = setInterval(programar, 100);
  }

  parar() {
    const { ctx, piano, canal } = this;
    if (!ctx) return;
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = null;
    this.ctx = null;
    this.piano = null;
    this.canal = null;
    piano?.parar();
    canal?.parar();
    void ctx.close().catch(() => undefined);
    this.alCambiar();
  }
}
