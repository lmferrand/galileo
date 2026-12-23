# Lector de partituras de Galileo en Hugging Face (ZeroGPU).
#
# La app manda una canción (la mezcla entera o una pista separada) y recibe las notas de cada
# instrumento: [inicio, fin, nota MIDI, instrumento]. Con ellas la app escribe la partitura.
#
# El tiempo de gráfica se descuenta de los minutos gratis de QUIEN LO USA, no de la cuenta del
# Space. Si se le acaban, ZeroGPU da un error que habla de «quota» y la app lo lee en el aparato.
#
# Modelo: MuScriptor (Mirelo × Kyutai, 2026). Código: licencia MIT. Pesos: CC BY-NC 4.0
# (uso no comercial) y con condiciones: quien transcribe una canción debe tener los derechos
# sobre ella. Los pesos tienen acceso restringido: el Space los baja con el secreto HF_TOKEN.

import os
import shutil
import subprocess
import tempfile
import time

import spaces  # antes que torch: ZeroGPU lo necesita así
import gradio as gr
import numpy as np
import torch

from muscriptor import NoteEndEvent, NoteStartEvent, TranscriptionModel
from muscriptor.models.lm import TorchAutocast

SR = 16000  # MuScriptor escucha a 16 kHz, en mono
DURACION_MAX_S = 600
# Tamaños que se cargan al arrancar (el primero es el de por defecto)
TAMANOS = [t.strip() for t in os.environ.get("TAMANOS", "medium,large").split(",") if t.strip()]
# La gráfica lee el audio en trozos de este largo (múltiplo de 5 s, lo que lee el modelo de una vez),
# pero TODO en una sola llamada: a quien entra sin cuenta, ZeroGPU le deja muy pocas llamadas al día
# («ZeroGPU runs limit»), y una canción de 3 minutos en trozos de una llamada gastaba tres.
TROZO_S = float(os.environ.get("TROZO_S", "60"))
# Segundos de gráfica que se piden por trozo: pedir de más gasta prioridad en la cola y, si quedan
# menos minutos que lo pedido, ZeroGPU no deja empezar. Medido el 21-dic con «medium»: de 0,18 a
# 0,52 s de gráfica por segundo de mezcla (las pistas sueltas, menos). «large», sin medir aún.
GPU_BASE_S = float(os.environ.get("GPU_BASE_S", "5"))
GPU_POR_SEGUNDO = {"small": 0.4, "medium": 0.7, "large": 1.6}
# Con una pista ya separada y su instrumento fijado se gasta mucho menos (medido el 23-dic con
# «medium», s de gráfica por s de pista, lo peor: bajo 0,17, batería 0,10, guitarra 0,36, piano 0,75)
POR_SEGUNDO_FIJADO = {"bajo": 0.3, "otro": 0.8}
BAJOS = {"acoustic_bass", "electric_bass", "contrabass", "drums"}
GPU_MAX_S = float(os.environ.get("GPU_MAX_S", "150"))
CREDITO = "Notas leídas con MuScriptor (Mirelo × Kyutai), pesos con licencia CC BY-NC 4.0."
GRUPOS = [
    "acoustic_piano", "electric_piano", "chromatic_percussion", "organ", "acoustic_guitar",
    "clean_electric_guitar", "distorted_electric_guitar", "acoustic_bass", "electric_bass", "violin",
    "viola", "cello", "contrabass", "orchestral_harp", "timpani", "string_ensemble", "synth_strings",
    "voice", "orchestra_hit", "trumpet", "trombone", "tuba", "french_horn", "brass_section",
    "soprano_and_alto_sax", "tenor_sax", "baritone_sax", "oboe", "english_horn", "bassoon", "clarinet",
    "flutes", "synth_lead", "synth_pad", "drums",
]


def a_grafica(modelo: TranscriptionModel) -> TranscriptionModel:
    """Se carga en el procesador y se pasa a «cuda» como el separador: en ZeroGPU la gráfica de
    verdad llega al leer. Lo que MuScriptor habría puesto al cargarlo ya en cuda: su dispositivo,
    el de los condicionadores y las cuentas en media precisión."""
    if not torch.cuda.is_available():
        return modelo
    cuda = torch.device("cuda")
    modelo._model.to(cuda)
    modelo._device = cuda
    for m in modelo._model.modules():
        if isinstance(getattr(m, "device", None), (torch.device, str)):
            try:
                m.device = cuda
            except (AttributeError, TypeError):
                pass
    modelo._model.autocast = TorchAutocast(enabled=True, device_type="cuda", dtype=torch.float16)
    return modelo


MODELOS = {t: a_grafica(TranscriptionModel.load_model(t, device="cpu")) for t in TAMANOS}


def _por_segundo(tamano: str, instrumentos: list) -> float:
    base = GPU_POR_SEGUNDO.get(tamano, 2.0)
    if not instrumentos or tamano != "medium":
        return base
    return POR_SEGUNDO_FIJADO["bajo" if set(instrumentos) <= BAJOS else "otro"]


def _segundos_gpu(ruta: str, tamano: str, instrumentos: list, segundos: float) -> int:
    return int(min(GPU_MAX_S, GPU_BASE_S + segundos * _por_segundo(tamano, instrumentos)))


@spaces.GPU(duration=_segundos_gpu)
def leer_en_gpu(ruta: str, tamano: str, instrumentos: list, segundos: float) -> dict:
    """Todo el audio (archivo .npy, mono a 16 kHz) → sus notas, leído en trozos de TROZO_S en una sola llamada."""
    t0 = time.time()
    modelo = MODELOS[tamano]
    audio = np.load(ruta)
    trozo = int(max(5, round(TROZO_S / 5) * 5) * SR)
    notas, gpu = [], []
    for desde in range(0, len(audio), trozo):
        parte = audio[desde:desde + trozo]
        if len(parte) < SR // 10:
            break
        t1, t = time.time(), desde / SR
        wav = torch.from_numpy(np.ascontiguousarray(parte))[None]
        abiertas = {}
        for ev in modelo.transcribe((wav, SR), instruments=instrumentos or None):
            if isinstance(ev, NoteStartEvent):
                abiertas[ev.index] = ev
            elif isinstance(ev, NoteEndEvent):
                s = ev.start_event
                abiertas.pop(s.index, None)
                notas.append((s.start_time + t, ev.end_time + t, s.pitch, s.instrument))
        for s in abiertas.values():  # (no debería quedar ninguna)
            notas.append((s.start_time + t, t + len(parte) / SR, s.pitch, s.instrument))
        gpu.append(round(time.time() - t1, 2))
    return {"notas": notas, "gpu_s": gpu, "total_s": time.time() - t0}


def decodificar(ruta: str) -> np.ndarray:
    """Cualquier audio → mono float32 a 16 kHz."""
    orden = ["ffmpeg", "-v", "error", "-nostdin", "-i", ruta, "-t", str(DURACION_MAX_S + 1),
             "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"]
    hecho = subprocess.run(orden, capture_output=True, timeout=180)
    if hecho.returncode != 0 or not hecho.stdout:
        raise gr.Error("No se ha podido leer la canción. Prueba con un mp3, m4a o wav.")
    datos = np.frombuffer(hecho.stdout, dtype=np.float32)
    if len(datos) > DURACION_MAX_S * SR:
        raise gr.Error("La canción dura más de 10 minutos.")
    if len(datos) < SR:
        raise gr.Error("La canción es demasiado corta.")
    return np.ascontiguousarray(datos)


def _limpiar_viejas():
    raiz = tempfile.gettempdir()
    for d in os.listdir(raiz):
        ruta = os.path.join(raiz, d)
        if d.startswith("galileo-lector-") and os.path.isdir(ruta) and time.time() - os.path.getmtime(ruta) > 3600:
            shutil.rmtree(ruta, ignore_errors=True)


def leer(archivo, tamano, instrumentos):
    """Devuelve {"modelo", "segundos", "instrumentos": [nombres], "notas": [[ini, fin, nota, i]], ...}.
    «instrumentos» (opcional): grupos separados por comas, para obligar al modelo a escribir solo
    esos (por ejemplo «electric_bass» con la pista del bajo ya separada)."""
    if not archivo:
        raise gr.Error("No ha llegado ninguna canción.")
    tamano = tamano if tamano in MODELOS else TAMANOS[0]
    lista = [x.strip() for x in (instrumentos or "").split(",") if x.strip()]
    malos = [x for x in lista if x not in GRUPOS]
    if malos:
        raise gr.Error(f"Instrumentos que no conoce: {', '.join(malos)}.")
    _limpiar_viejas()
    ruta = archivo if isinstance(archivo, str) else archivo.name
    audio = decodificar(ruta)
    segundos = len(audio) / SR
    carpeta = tempfile.mkdtemp(prefix="galileo-lector-")
    try:
        ruta_audio = os.path.join(carpeta, "audio.npy")
        np.save(ruta_audio, audio)
        r = leer_en_gpu(ruta_audio, tamano, lista, segundos)
        todas, gpu = list(r["notas"]), r["gpu_s"]
    finally:
        shutil.rmtree(carpeta, ignore_errors=True)
    todas.sort(key=lambda n: (n[0], n[2]))
    nombres = sorted({n[3] for n in todas})
    indice = {n: i for i, n in enumerate(nombres)}
    return {
        "modelo": f"muscriptor-{tamano}",
        "segundos": round(segundos, 3),
        "gpu_s": gpu,
        "instrumentos": nombres,
        "notas": [[round(a, 3), round(b, 3), int(p), indice[i]] for a, b, p, i in todas],
        "credito": CREDITO,
    }


with gr.Blocks(title="Lector de Galileo", delete_cache=(1800, 3600)) as demo:
    gr.Markdown(
        "## Lector de Galileo\n"
        "Lee las notas de cada instrumento de una canción para escribir su partitura en la app "
        "Galileo. Usa MuScriptor (Mirelo × Kyutai), de uso no comercial: transcribe solo música "
        "sobre la que tengas derechos."
    )
    with gr.Row():
        entrada = gr.File(label="Canción", type="filepath")
        tamano = gr.Dropdown(TAMANOS, value=TAMANOS[0], label="Modelo")
        instrumentos = gr.Textbox(label="Solo estos instrumentos (opcional, separados por comas)")
    boton = gr.Button("Leer")
    salida = gr.JSON(label="Notas")
    boton.click(leer, [entrada, tamano, instrumentos], salida, api_name="leer")

demo.queue(default_concurrency_limit=2).launch()
