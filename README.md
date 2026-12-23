# Soundboard teatral · Pastor alquilado

## Abrir la consola sin Internet

Conserva la carpeta completa del proyecto en la computadora de cabina. Desde esa carpeta, inicia el servidor local:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Abre [la consola local](http://127.0.0.1:8765/) en Chrome y deja el servidor en ejecución. Usa la misma dirección, puerto, navegador y perfil en los ensayos y en la función para acceder a los proyectos guardados. Los archivos y la aplicación se sirven desde la propia computadora.

## Antes de la función

1. Despliega **Audios pendientes** para ver los recursos sin audio o con un archivo que no se pudo leer y las escenas en las que se usan. Pulsa **Cargar audio** junto al recurso para cargar y activar un WAV o MP3. La consola lo verifica automáticamente. En **Editar / ensayar**, el selector **Versión activa** determina qué archivo usa la función. **Versión para comparar** solo afecta la preescucha.
2. Elige una salida de monitor si el navegador la ofrece. La salida predeterminada puede ser la misma que la de sala.
3. Al abrir el proyecto, la consola precarga los audios sin reproducirlos. Pulsa **Preparar función** para comprobar los archivos después de editar las versiones activas. Revisa el resumen por bus y el aviso de cues con audio faltante, comprueba los niveles de AMB, MUS, SFX y Master y ensaya el corte con **STOP ALL**.
4. Exporta el respaldo JSON y pulsa **Volver al primer cue** para dejar la obra lista. Al importar el JSON se crea un proyecto independiente con sus audios y ajustes. La precarga se repite al abrir la consola o cambiar de proyecto.

## Editar y ensayar

- En **Ensayo**, elige la escena de inicio y pulsa **Ensayar desde esta escena**. La consola detiene los audios, limpia el historial de ejecución y selecciona el primer cue de esa escena. Pulsa **GO** para comenzar el ensayo.
- Cuando termines, pulsa **Volver al primer cue**. La consola detiene el audio y deja seleccionado el inicio de la obra, a la espera de **GO**. El bloque **Ensayo** está disponible al salir del modo función.
- En **Editar / ensayar**, crea o abre un proyecto. Los cambios se guardan en el navegador. Usa **Exportar respaldo** para llevarte el proyecto a otra computadora.
- En **Escenas y cues**, abre una escena para añadir, mover o reordenar cues. Configura el recurso, la acción, el volumen, la transición, el disparador narrativo y las notas.
- Usa **Seleccionar para ensayo**, verifica que los audios estén listos y pulsa **GO** para probar el cue y su transición. Puedes comparar versiones desde **Escuchar en monitor**.
- Configura los atajos seleccionando el campo correspondiente y pulsando la tecla deseada. Ajusta y silencia los buses en el mezclador, que también muestra el tiempo de las pistas activas.
- Para trasladar el proyecto a otra computadora, abre allí la consola e importa el JSON desde **Importar respaldo**. Verifica la precarga y selecciona la salida de monitor disponible en ese equipo.

## Durante la función

Pulsa **Modo función** para usar la consola a pantalla completa. Quedan a la vista **Próximo GO**, su frase o activador, el cue ejecutado, la navegación por escenas, el mezclador, los efectos rápidos y **STOP ALL**. El cue seleccionado se mantiene a la vista en la lista al avanzar. Usa **Salir del modo función** para volver a la edición y a la carga de archivos. Si el navegador bloquea la pantalla completa, la vista de función sigue disponible en la ventana.

- **GO** o **Espacio** ejecuta el cue seleccionado y avanza la selección. Las flechas, la lista y los botones de escena solo mueven la selección. Si al cue seleccionado le falta un audio, pulsa **Saltar cue** para marcarlo como saltado y seleccionar el siguiente. Los audios en curso siguen sonando y el siguiente cue espera a que pulses **GO**.
- Los ambientes pasan a la nueva escena al ejecutar su primer cue seleccionado. Si se salta el cue de ambiente de esa escena, selecciónalo y ejecútalo manualmente.
- **Repetir ejecutado** vuelve a disparar el último cue sin avanzar. Los botones de efectos rápidos y las teclas **1, 3, 4 y 5** disparan efectos independientemente de la secuencia.
- **Fade All** hace una salida gradual. **STOP ALL** o **Escape** corta los buses y el monitor. Los atajos de cues y efectos se desactivan con el editor abierto.
- **Play** inicia un recurso. En MUS, sustituye de inmediato la pista saliente. **Crossfade** mezcla la entrada y la salida del bus. **Stop** y **Fade** actúan sobre las reproducciones del recurso del cue. Los ajustes generales se pueden sobrescribir cue por cue.

El proyecto inicial incluye 35 cues y 17 recursos. Las copias ligeras de AMB-01 y AMB-02 en `media/` provienen respectivamente de los audios «Calm sheep flock ambiance» de Sachajulien y «Turkish bazaar market ambient sounds» de Tomhannen. Los seis recursos pendientes son AMB-03, MUS-02, MUS-06, MUS-07, MUS-08 y MUS-09.
