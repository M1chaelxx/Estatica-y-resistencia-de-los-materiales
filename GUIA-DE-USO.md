# ResMat · Guía de uso

Aplicación web (PWA) para resistencia de materiales: vigas y pórticos planos, reacciones, diagramas N, V, M, T, deformada y esfuerzos.

## Cómo está organizada la app

La app tiene tres pestañas: **1 · Datos** (armar la estructura y las cargas), **2 · Diagramas** (resultados) y **3 · Esfuerzos** (tensiones en una sección).
Arriba elegís el tipo de estructura: **Viga** o **Pórtico**. Los botones de la barra superior son **Ejemplos** (casos ya armados), **Descargar** (PNG, CSV o PDF) y **Limpiar** (borra todo y se puede deshacer).
Todo se calcula solo, en cuanto los datos son válidos. Los campos con error se marcan en rojo con un texto debajo.

## Viga: paso a paso

1. En **Viga y apoyos** elegí un modelo (bi-apoyada, empotrada-libre, continua, Gerber…) o armá los apoyos a mano con **+ Agregar**: tipo y posición de cada uno (articulado, rodillo, empotrado, deslizante).
2. Escribí la **longitud total L**. Las posiciones aceptan expresiones: `L/2`, `2L/3`, `L-1,5`. Podés usar coma o punto decimal.
3. Podés **colocar las cargas tocando la viga**: en «Colocar cargas tocando la viga» elegí tipo (puntual, distribuida, momento, torsión), sentido y magnitud, y tocá la viga donde la quieras. En «Distribuida», tocá y arrastrá para marcar desde dónde hasta dónde (un toque simple la aplica en toda la viga). También podés agregarlas con los botones de **Cargas** (incluye «Con ángulo») y editar posición, magnitud y sentido de cada una.
4. Elegí la **sección** (perfil normalizado o forma con sus dimensiones) y el **material** (lista o valores propios). Son opcionales: sin ellos se calculan igual las reacciones y los diagramas.
5. Mirá los resultados en **Diagramas** y **Esfuerzos**.

## Pórtico: dibujar sobre el lienzo

En **Dibujar pórtico** se trabaja tocando el lienzo. Herramientas:
- **● Nudo:** tocá el lienzo para colocar un nudo (se ajusta a la cuadrícula). Si tocás sobre una barra, la divide en ese punto.
- **╱ Barra:** tocá un nudo (o un punto libre, o un punto de otra barra) y luego otro punto. Se crea la barra entre ambos. Si pasa por nudos existentes, se divide en tramos conectados.
- **✥ Mover:** arrastrá un nudo para moverlo. Arrastrando el fondo se desplaza la vista. Tocá un nudo, una barra o una carga para editarla.
- **▲ Apoyo:** elegí el tipo (empotrado, articulado, rodillo horizontal o vertical, o «Quitar») y tocá el nudo.
- **↓ Carga:** elegí tipo (puntual, distribuida, momento), dirección y magnitud, y tocá un nudo o cualquier punto de una barra.
- **🗑 Borrar:** tocá un nudo, una barra o una carga para eliminarla. Siempre se puede **Deshacer**.
Controles del lienzo: **Cuadrícula** (paso del imán), **− / ＋** y rueda del mouse o pellizco con dos dedos (zoom), **Ajustar vista** (encuadra todo) y **↶ Deshacer**. El casillero **Dividir barras automáticamente** puede apagarse si no querés que las barras se partan solas.
Cada barra muestra su **cota de longitud**, también en la vista previa pequeña del costado.
Al tocar un elemento se abre su **tarjeta de edición**: en un nudo, sus coordenadas (podés medirlas respecto al origen o a un nudo vecino, por ejemplo «altura del piso»); en una barra, Δx, Δy y las rótulas al inicio o al final; en una carga, todos sus valores.
El apoyo de un nudo también se cambia en su tarjeta de edición o en la tabla **Nudos y apoyos**. La **Plantilla rápida** genera un pórtico de varios pisos y crujías de una vez (reemplaza el dibujo).
Toda la estructura usa la misma sección y el mismo material. Si el pórtico es inestable, las piezas sin apoyos se marcan en **rojo** y aparece un aviso con el motivo.

## Sección, perfiles y material

En la tarjeta **Sección transversal y material** podés elegir un **perfil normalizado** (IPE, HEB, tubos cuadrados, rectangulares y circulares, barras redondas, madera) o definir una forma con sus dimensiones. El **material** se elige de una lista (aceros, aluminios, titanio, hormigón, madera) o se escribe E y σy a mano.
Los perfiles se cargan como sección idealizada (sin radios de acuerdo): sus propiedades quedan un 3–6 % por debajo del catálogo.
**Sin definir:** podés dejar la sección y/o el material sin definir. La app calcula igual las **reacciones y los diagramas** (N, V, M, T); para la deformada y los esfuerzos hacen falta ambos. En pórticos sin material se desprecia la deformación axial.

## Unidades

En la tarjeta **Unidades** elegís fuerza (N, kN, kgf, tonf, lbf, kip), longitud, dimensiones de la sección (mm, cm, m, in) y tensiones (MPa, kPa, GPa, psi, ksi, kgf/cm²).
Al cambiar de unidad, los valores numéricos ya escritos se **convierten automáticamente**. Las expresiones con L se dejan como están.

## Diagramas y cómo leerlos

En **Diagramas** aparecen el esquema con reacciones y los gráficos de **V** (cortante), **M** (momento flector), **N** (normal), **T** (torsión, en vigas) y la **deformada**. Los máximos y mínimos están marcados.
**Tocá o arrastrá** sobre un gráfico para leer los valores en cualquier punto: la barra superior muestra posición, N, V, M y desplazamiento. En el pórtico, al arrastrar se mantiene la barra donde empezaste; para cambiar de barra, soltá y volvé a tocar.
**⇅ Invertir** cambia el lado positivo de ese gráfico. Es solo visual: no cambia ningún resultado.
Convenciones: V positivo cuando las fuerzas a la izquierda empujan hacia arriba; M positivo cuando la viga se curva con fibras inferiores traccionadas; N positivo en tracción. En el pórtico el momento se dibuja del lado traccionado.

## Esfuerzos

En **Esfuerzos** elegís una barra o posición (con el deslizador o escribiendo la distancia) y la app calcula: σ axial, σ de flexión, τ de corte y torsión, esfuerzos principales, τ máxima, **círculo de Mohr**, **von Mises** y **Tresca**, y el **factor de seguridad** n = σy / σ von Mises.
Elegí el punto de la sección (fibra superior, eje neutro, fibra inferior) para ver su estado de tensiones. Para vigas también hay una envolvente a lo largo de toda la viga.

## Descargar y guardar

**Descargar** ofrece: imagen **PNG** de la estructura y los diagramas, **CSV** con los resultados (se abre en Excel) y el **Informe completo (PDF / imprimir)**.
El **informe** incluye los datos (apoyos o nudos, barras, cargas, sección y material), el esquema con reacciones, todos los diagramas, las tablas y los esfuerzos. En la ventana de impresión elegí «Guardar como PDF».
Los datos se guardan solos en tu dispositivo: al volver a abrir la app, seguís donde dejaste.

## Instalar y usar sin conexión

La app es una **PWA**: desde el navegador podés instalarla (botón de instalar en la barra de direcciones en Chrome/Edge, o «Agregar a pantalla de inicio» en el celular).
Después de abrirla **una vez con internet**, funciona sin conexión. Cuando hay una versión nueva aparece un aviso con el botón **Actualizar**.

## Problemas frecuentes

**«El pórtico es inestable (mecanismo)»:** hay una pieza sin apoyos o mal conectada. Revisá lo marcado en rojo: un nudo puesto sobre una barra sin dividirla no la conecta (con la división automática activada, se conecta solo).
**Una carga quedó en otro lugar al cambiar medidas:** al dividir una barra, las posiciones de sus cargas pasan a números fijos. Volvé a escribir la posición (por ejemplo `L/2`) en esa carga.
**No puedo tocar un nudo en el lienzo:** probá acercar con el zoom, o usá la herramienta **Mover**.
**Los resultados no cambian al invertir un gráfico:** es lo esperado; invertir solo cambia el dibujo.
