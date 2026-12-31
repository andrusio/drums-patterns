# Biblioteca de patterns de batería

Patterns de batería agrupados por estilo, para escucharlos en el navegador y pasarlos a un **EP-40** de teenage engineering por MIDI.

**Web:** https://andrusio.github.io/drums-patterns/

No requiere instalación ni servidor: también funciona abriendo `index.html` en el navegador. Para usar el EP-40 hace falta **Chrome o Edge** en la computadora, con el equipo conectado por USB.

## Qué hace

- **Biblioteca por estilo** (house, techno, hip hop, trap, rock, reggae y más). Algunos estilos son una progresión, donde cada pattern suma un instrumento al anterior; otros son una base con variaciones.
- **Escuchar y editar:** tres kits (808, 909 y acústico), BPM, swing y edición de los pasos. Los cambios se guardan en el navegador.
- **Tocar el EP-40 por MIDI** y grabar en el equipo un estilo completo, pattern por pattern, con una guía paso a paso.
- **Pads y sonidos del EP-40:** muestra qué sample tiene cada pad, lista los samples por banco, los busca por nombre y los hace sonar.
- **Cambiar el sample de un pad:** arrastrando uno desde los bancos, o un pad sobre otro para intercambiarlos.

## Antes de usarlo con el EP-40

- Se probó con el firmware **OS 2.6.1**.
- Cerrá la EP Sample Tool: el equipo atiende una sola a la vez.
- Lo único que la app escribe directamente en el equipo es **qué sample tiene un pad** del proyecto activo, y sólo cuando lo pedís. No sube ni borra samples.
- Al cambiarle el sample, un pad puede tomar el volumen, la afinación y el recorte propios del sample nuevo. El botón de deshacer no recupera esos ajustes.

Es un proyecto personal, sin relación con teenage engineering.

## Archivos

| Archivo | Contenido |
| --- | --- |
| `js/patterns.js` | Los estilos y sus patterns |
| `js/audio.js` | Sonido de los kits en el navegador |
| `js/midi.js` | Salida MIDI |
| `js/samples.js` | Lectura de samples y pads del EP-40 |
| `js/suggest.js` | Sugerencia de instrumento según el sample |
| `js/app.js` | Interfaz |
