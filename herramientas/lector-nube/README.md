---
title: Lector de Galileo
emoji: 🎼
colorFrom: purple
colorTo: green
sdk: gradio
sdk_version: 5.50.0
python_version: "3.12"
app_file: app.py
pinned: false
license: cc-by-nc-4.0
short_description: Lee las notas de cada instrumento para Galileo
---

# Lector de Galileo

Lee las notas de cada instrumento de una canción (la mezcla entera o una pista separada) para
que la app Galileo escriba su partitura. Devuelve un JSON con las notas:
`[inicio, fin, nota MIDI, instrumento]`.

- Modelo: [MuScriptor](https://huggingface.co/MuScriptor) (Mirelo × Kyutai, 2026).
  Código con licencia MIT; pesos con licencia CC BY-NC 4.0 (uso no comercial) y con sus
  condiciones: solo se puede transcribir música sobre la que se tienen los derechos.
- Los pesos tienen acceso restringido: el Space los baja con el secreto `HF_TOKEN` de una
  cuenta que ha aceptado sus condiciones.
- Corre en ZeroGPU: el tiempo de gráfica se descuenta de los minutos gratis de quien lo usa.

Se sube con `node subir.mjs <archivo-con-la-clave> [nombre-del-space]`.
