/* MANTENIMIENTO Y SOLUCIONES — ORDEN DE SERVICIO
   Formulario para el técnico (y el administrador): datos del cliente, fotos del antes y del
   después, diagnóstico, repuestos, mano de obra, cobro y firmas. Se puede imprimir o guardar en PDF.
   Se guarda en:  solicitudes/{id}/orden/principal   y   solicitudes/{id}/fotos/{antes1..despues3}
   Las fotos se comprimen en el celular y se guardan dentro de Firestore (no requiere Cloud Storage). */

const NEGOCIO = "Mantenimiento y Soluciones";
const CONTACTO_NEGOCIO = ""; // Opcional: teléfono o correo que sale en la orden impresa
const SLOTS = { antes: ["antes1", "antes2", "antes3"], despues: ["despues1", "despues2", "despues3"] };
const MAX_FOTO = 280000; // caracteres del JPEG en base64 (las reglas aceptan hasta 300000)
const TIPOS = [["mantenimiento", "Mantenimiento"], ["inspeccion", "Inspección"], ["instalacion", "Instalación"], ["reparacion", "Reparación"], ["emergencia", "Emergencia"], ["otro", "Otro"]];
const PRIORIDADES = [["baja", "Baja"], ["normal", "Normal"], ["urgente", "Urgente"]];
const PAGOS = [["efectivo", "Efectivo"], ["transferencia", "Transferencia"], ["tarjeta", "Tarjeta"], ["cheque", "Cheque"], ["factura", "Factura"], ["otro", "Otro"]];
const MAX_REPUESTOS = 10, MAX_MANO = 6;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const lim = (s, n) => String(s ?? "").slice(0, n);
const peso = n => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Math.round(n));
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const horaAhora = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const fechaCorta = iso => { const p = String(iso || "").split("-"); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ""; };

const vacioRep = () => ({ descripcion: "", cantidad: 1, precio: "" });
const vacioMano = () => ({ descripcion: "", horas: 1, tarifa: "" });

function estadoInicial(s, d) {
  d = d || {};
  const f = d.fecha || hoyISO();
  const reps = Array.isArray(d.repuestos) && d.repuestos.length ? d.repuestos.map(r => ({ descripcion: String(r.descripcion || ""), cantidad: r.cantidad ?? 1, precio: r.precio ?? "" })) : [vacioRep()];
  const mano = Array.isArray(d.manoObra) && d.manoObra.length ? d.manoObra.map(r => ({ descripcion: String(r.descripcion || ""), horas: r.horas ?? 1, tarifa: r.tarifa ?? "" })) : [vacioMano()];
  return {
    numero: d.numero || `OS-${f.slice(0, 4)}-${String(s.id).slice(0, 5).toUpperCase()}`,
    fecha: f, hora: d.hora || horaAhora(),
    prioridad: PRIORIDADES.some(p => p[0] === d.prioridad) ? d.prioridad : "normal",
    tipos: Array.isArray(d.tipos) ? d.tipos.filter(t => TIPOS.some(x => x[0] === t)).slice(0, 6) : [],
    tipoOtro: d.tipoOtro || "", fechaInicio: d.fechaInicio || "", fechaFin: d.fechaFin || "",
    diagnostico: d.diagnostico || "", repuestos: reps, manoObra: mano,
    cargosAdicionales: d.cargosAdicionales || "", impuestoPct: d.impuestoPct || "",
    metodoPago: PAGOS.some(p => p[0] === d.metodoPago) ? d.metodoPago : "", metodoPagoOtro: d.metodoPagoOtro || "",
    seguimiento: !!d.seguimiento, seguimientoDetalle: d.seguimientoDetalle || "",
    firmaCliente: d.firmaCliente || "", firmaTecnico: d.firmaTecnico || "",
    fechaFirmaCliente: d.fechaFirmaCliente || "", fechaFirmaTecnico: d.fechaFirmaTecnico || ""
  };
}

function totales(E) {
  const rep = E.repuestos.reduce((a, r) => a + num(r.cantidad) * num(r.precio), 0);
  const mano = E.manoObra.reduce((a, r) => a + num(r.horas) * num(r.tarifa), 0);
  const extra = Math.max(0, num(E.cargosAdicionales));
  const sub = rep + mano + extra;
  const imp = sub * Math.min(100, Math.max(0, num(E.impuestoPct))) / 100;
  return { rep, mano, extra, sub, imp, total: sub + imp };
}

/* ---------- Fotos: se reducen en el celular antes de guardarlas ---------- */
async function comprimirImagen(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, fallo) => { img.onload = ok; img.onerror = () => fallo(new Error("No se pudo leer la imagen")); img.src = url; });
    const intentos = [[1000, 0.7], [1000, 0.6], [800, 0.6], [800, 0.5], [640, 0.5], [560, 0.4]];
    for (const [lado, calidad] of intentos) {
      const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL("image/jpeg", calidad);
      if (out.length <= MAX_FOTO) return out;
    }
    throw new Error("La foto es demasiado pesada. Tome otra con menos detalle.");
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- Firma con el dedo ---------- */
function iniciarFirma(canvas, valorInicial, alCambiar) {
  const g = canvas.getContext("2d");
  g.lineWidth = 3; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#10243d"; g.fillStyle = "#10243d";
  let dibujando = false, ultimo = null;
  if (valorInicial) { const im = new Image(); im.onload = () => g.drawImage(im, 0, 0, canvas.width, canvas.height); im.src = valorInicial; }
  const pos = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height }; };
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch {}
    dibujando = true; ultimo = pos(e); g.beginPath(); g.arc(ultimo.x, ultimo.y, 1.6, 0, 7); g.fill();
  });
  canvas.addEventListener("pointermove", e => {
    if (!dibujando) return; const p = pos(e);
    g.beginPath(); g.moveTo(ultimo.x, ultimo.y); g.lineTo(p.x, p.y); g.stroke(); ultimo = p;
  });
  const fin = () => { if (!dibujando) return; dibujando = false; alCambiar(canvas.toDataURL("image/png")); };
  canvas.addEventListener("pointerup", fin); canvas.addEventListener("pointercancel", fin);
  return { borrar() { g.clearRect(0, 0, canvas.width, canvas.height); alCambiar(""); } };
}

/* ---------- Revisión rápida antes de marcar el trabajo como terminado ---------- */
export async function faltantesOrden({ fs, db, solicitudId }) {
  const [o, f] = await Promise.all([
    fs.getDoc(fs.doc(db, "solicitudes", solicitudId, "orden", "principal")),
    fs.getDocs(fs.collection(db, "solicitudes", solicitudId, "fotos"))
  ]);
  const ids = f.docs.map(d => d.id), d = o.exists() ? o.data() : {};
  const a = SLOTS.antes.filter(x => ids.includes(x)).length, z = SLOTS.despues.filter(x => ids.includes(x)).length;
  const falta = [];
  if (a < 3) falta.push(`Fotos del antes (${a} de 3)`);
  if (!d.diagnostico) falta.push("Diagnóstico y trabajo realizado");
  if (z < 3) falta.push(`Fotos del después (${z} de 3)`);
  if (!d.firmaCliente) falta.push("Firma del cliente");
  return falta;
}

/* ---------- Pantalla de la orden ---------- */
let cierre = null;

export async function abrirOrdenServicio(ctx) {
  if (cierre) cierre(true);
  const { fs, db, user, rol, solicitud: s } = ctx;
  const raiz = document.createElement("div");
  raiz.id = "osRoot"; raiz.className = "os-root";
  raiz.setAttribute("role", "dialog"); raiz.setAttribute("aria-modal", "true"); raiz.setAttribute("aria-label", "Orden de servicio");
  raiz.innerHTML = `<div class="os-wrap"><p class="os-cargando">Cargando la orden de servicio…</p></div>`;
  document.body.appendChild(raiz);

  let datos = null, fotos = {};
  try {
    const [o, f] = await Promise.all([
      fs.getDoc(fs.doc(db, "solicitudes", s.id, "orden", "principal")),
      fs.getDocs(fs.collection(db, "solicitudes", s.id, "fotos"))
    ]);
    datos = o.exists() ? o.data() : null;
    f.docs.forEach(d => { if (d.data().dato) fotos[d.id] = d.data().dato; });
  } catch (e) {
    console.error(e);
    raiz.innerHTML = `<div class="os-wrap"><p class="os-error">No se pudo abrir la orden (${esc(e.code || e.message)}).</p><button type="button" class="os-btn" data-accion="cerrar">Cerrar</button></div>`;
    raiz.addEventListener("click", ev => { if (ev.target.closest("[data-accion=cerrar]")) raiz.remove(); });
    return;
  }

  const E = estadoInicial(s, datos);
  let sucio = !datos; // una orden nueva se considera pendiente de guardar
  let slotActual = null;
  const pads = {};
  const tecnico = s.contratistaNombre || user.displayName || "";
  const $ = id => raiz.querySelector("#" + id);

  const chips = (grupo, lista, multiple) => lista.map(([v, t]) => {
    const on = multiple ? E[grupo].includes(v) : E[grupo] === v;
    return `<button type="button" class="os-chip${on ? " on" : ""}" data-grupo="${grupo}" data-valor="${v}" aria-pressed="${on}">${t}</button>`;
  }).join("");

  const filasRep = () => E.repuestos.map((r, i) => `
    <div class="os-item" data-lista="repuestos" data-i="${i}">
      <input class="os-in" data-c="descripcion" maxlength="120" placeholder="Repuesto o material (ej. Llave de paso)" aria-label="Descripción del repuesto ${i + 1}" value="${esc(r.descripcion)}">
      <label>Cant.<input class="os-in" type="number" min="0" step="any" inputmode="decimal" data-c="cantidad" value="${esc(r.cantidad)}"></label>
      <label>Precio unitario<input class="os-in" type="number" min="0" step="any" inputmode="decimal" data-c="precio" value="${esc(r.precio)}"></label>
      <div class="os-imp"><span>Importe</span><strong data-imp>${peso(num(r.cantidad) * num(r.precio))}</strong></div>
      <button type="button" class="os-quitar os-noprint" data-accion="quitar" data-lista="repuestos" data-i="${i}" aria-label="Quitar renglón ${i + 1}">✕</button>
    </div>`).join("");
  const filasMano = () => E.manoObra.map((r, i) => `
    <div class="os-item" data-lista="manoObra" data-i="${i}">
      <input class="os-in" data-c="descripcion" maxlength="120" placeholder="Trabajo realizado (ej. Cambio de grifería)" aria-label="Descripción de la mano de obra ${i + 1}" value="${esc(r.descripcion)}">
      <label>Horas<input class="os-in" type="number" min="0" step="any" inputmode="decimal" data-c="horas" value="${esc(r.horas)}"></label>
      <label>Tarifa por hora<input class="os-in" type="number" min="0" step="any" inputmode="decimal" data-c="tarifa" value="${esc(r.tarifa)}"></label>
      <div class="os-imp"><span>Importe</span><strong data-imp>${peso(num(r.horas) * num(r.tarifa))}</strong></div>
      <button type="button" class="os-quitar os-noprint" data-accion="quitar" data-lista="manoObra" data-i="${i}" aria-label="Quitar renglón ${i + 1}">✕</button>
    </div>`).join("");

  const slotHTML = (id, n) => `<div class="os-foto" data-slot="${id}"></div>`;
  const mostrarAyuda = !localStorage.getItem("ms_ayuda_orden");
  try { localStorage.setItem("ms_ayuda_orden", "1"); } catch {}

  raiz.innerHTML = `
  <div class="os-wrap">
    <div class="os-sticky os-noprint">
      <header class="os-top">
        <button type="button" class="os-cerrar" data-accion="cerrar" aria-label="Cerrar la orden">←</button>
        <div class="os-top-t"><strong>Orden de servicio</strong><small>${esc(E.numero)}${rol === "admin" ? " · modo administrador" : ""}</small></div>
        <button type="button" class="os-pdf" data-accion="imprimir" aria-label="Imprimir o guardar en PDF">🖨 PDF</button>
      </header>
      <nav class="os-pasos" id="osPasos" aria-label="Avance de la orden"></nav>
    </div>

    <details class="os-ayuda os-noprint"${mostrarAyuda ? " open" : ""}>
      <summary>💡 ¿Cómo se llena esta orden?</summary>
      <ol>
        <li>Tome <strong>3 fotos del antes</strong>, antes de empezar.</li>
        <li>Escriba qué encontró y qué hizo. Anote <strong>repuestos y mano de obra</strong>: el total se calcula solo.</li>
        <li>Al terminar, tome <strong>3 fotos del después</strong>.</li>
        <li>Elija la forma de pago y pida al cliente que <strong>firme con el dedo</strong>. Luego firme usted.</li>
        <li>Toque <strong>Guardar orden</strong>. Con 🖨 PDF puede imprimirla o enviarla.</li>
      </ol>
    </details>

    <section class="os-doc-head">
      <div class="os-marca"><img src="./logo-mantenimiento.png" alt="" width="54" height="54"><div><h1>ORDEN DE SERVICIO</h1><p>${esc(NEGOCIO)}${CONTACTO_NEGOCIO ? " · " + esc(CONTACTO_NEGOCIO) : ""}</p></div></div>
      <div class="os-trio">
        <div><span>N.º de orden</span><strong>${esc(E.numero)}</strong></div>
        <div><span>Fecha</span><strong>${esc(fechaCorta(E.fecha))}</strong></div>
        <div><span>Hora</span><strong>${esc(E.hora)}</strong></div>
      </div>
    </section>

    <section class="os-sec" id="sec-datos">
      <h2><span class="os-num">1</span>Cliente y servicio</h2>
      <div class="os-grid2">
        <div class="os-fila"><span>Cliente</span><strong>${esc(s.clienteNombre || "—")}</strong></div>
        <div class="os-fila"><span>Teléfono</span><strong>${esc(s.clienteTelefono || "—")}</strong></div>
        ${s.clienteEmail ? `<div class="os-fila os-ancho"><span>Correo</span><strong>${esc(s.clienteEmail)}</strong></div>` : ""}
        <div class="os-fila os-ancho"><span>Dirección del servicio</span><strong>${esc(s.direccion || "—")}</strong></div>
        <div class="os-fila"><span>Categoría</span><strong>${esc(s.tipo || "—")}</strong></div>
        <div class="os-fila"><span>Técnico asignado</span><strong>${esc(tecnico || "—")}</strong></div>
      </div>
      <div class="os-fila os-ancho"><span>Descripción del servicio solicitado</span><p>${esc(s.descripcion || "—")}</p></div>
      <p class="os-lbl">Tipo de servicio <small>(puede marcar varios)</small></p>
      <div class="os-chips" role="group" aria-label="Tipo de servicio">${chips("tipos", TIPOS, true)}</div>
      <div id="osTipoOtroWrap" class="os-extra" hidden><input class="os-in" data-k="tipoOtro" maxlength="60" placeholder="¿Qué otro tipo de servicio es?" aria-label="Otro tipo de servicio" value="${esc(E.tipoOtro)}"></div>
      <p class="os-lbl">Prioridad</p>
      <div class="os-chips" role="group" aria-label="Prioridad">${chips("prioridad", PRIORIDADES, false)}</div>
      <div class="os-grid2 os-fechas">
        <label>Fecha de inicio<span class="os-fecha"><input class="os-in" type="date" data-k="fechaInicio" value="${esc(E.fechaInicio)}"><button type="button" class="os-hoy os-noprint" data-hoy="fechaInicio">Hoy</button></span></label>
        <label>Finalizado el<span class="os-fecha"><input class="os-in" type="date" data-k="fechaFin" value="${esc(E.fechaFin)}"><button type="button" class="os-hoy os-noprint" data-hoy="fechaFin">Hoy</button></span></label>
      </div>
    </section>

    <section class="os-sec" id="sec-antes">
      <h2><span class="os-num">2</span>Fotos del ANTES <span class="os-cont" id="osContAntes"></span></h2>
      <p class="os-tip os-noprint">Tome 3 fotos antes de empezar: el problema, el lugar completo y un detalle. Son su respaldo ante el cliente.</p>
      <div class="os-fotos">${SLOTS.antes.map(slotHTML).join("")}</div>
      <p class="os-msg os-noprint" id="osMsgAntes" role="status"></p>
    </section>

    <section class="os-sec" id="sec-trabajo">
      <h2><span class="os-num">3</span>Diagnóstico y trabajo realizado</h2>
      <p class="os-tip os-noprint">Escriba qué encontró y qué hizo, con palabras sencillas.</p>
      <textarea class="os-in os-area" data-k="diagnostico" maxlength="3000" rows="4" placeholder="Ej. Se encontró fuga en el sifón del lavamanos. Se cambió el sifón y se probó sin fugas." aria-label="Diagnóstico y trabajo realizado">${esc(E.diagnostico)}</textarea>

      <h3>Repuestos y materiales</h3>
      <div id="osRepuestos">${filasRep()}</div>
      <button type="button" class="os-mas os-noprint" data-accion="mas" data-lista="repuestos">＋ Agregar repuesto</button>

      <h3>Mano de obra</h3>
      <div id="osMano">${filasMano()}</div>
      <button type="button" class="os-mas os-noprint" data-accion="mas" data-lista="manoObra">＋ Agregar mano de obra</button>
    </section>

    <section class="os-sec" id="sec-despues">
      <h2><span class="os-num">4</span>Fotos del DESPUÉS <span class="os-cont" id="osContDespues"></span></h2>
      <p class="os-tip os-noprint">Al terminar, tome 3 fotos del resultado: el trabajo listo, el lugar limpio y un detalle.</p>
      <div class="os-fotos">${SLOTS.despues.map(slotHTML).join("")}</div>
      <p class="os-msg os-noprint" id="osMsgDespues" role="status"></p>
    </section>

    <section class="os-sec" id="sec-cobro">
      <h2><span class="os-num">5</span>Cobro</h2>
      <p class="os-lbl">Forma de pago</p>
      <div class="os-chips" role="group" aria-label="Forma de pago">${chips("metodoPago", PAGOS, false)}</div>
      <div id="osPagoOtroWrap" class="os-extra" hidden><input class="os-in" data-k="metodoPagoOtro" maxlength="60" placeholder="¿Cuál forma de pago?" aria-label="Otra forma de pago" value="${esc(E.metodoPagoOtro)}"></div>
      <p class="os-lbl">¿Necesita seguimiento o una nueva visita?</p>
      <div class="os-chips" role="group" aria-label="Seguimiento">
        <button type="button" class="os-chip${E.seguimiento ? "" : " on"}" data-grupo="seguimiento" data-valor="no" aria-pressed="${!E.seguimiento}">No</button>
        <button type="button" class="os-chip${E.seguimiento ? " on" : ""}" data-grupo="seguimiento" data-valor="si" aria-pressed="${E.seguimiento}">Sí</button>
      </div>
      <div id="osSegWrap" class="os-extra" hidden><textarea class="os-in os-area" data-k="seguimientoDetalle" maxlength="600" rows="2" placeholder="Detalle: qué falta y cuándo volver" aria-label="Detalle del seguimiento">${esc(E.seguimientoDetalle)}</textarea></div>
      <div class="os-grid2 os-fechas">
        <label>Cargos adicionales ($)<input class="os-in" type="number" min="0" step="any" inputmode="decimal" data-k="cargosAdicionales" value="${esc(E.cargosAdicionales)}" placeholder="0"></label>
        <label>Impuesto (IVA %)<input class="os-in" type="number" min="0" max="100" step="any" inputmode="decimal" data-k="impuestoPct" value="${esc(E.impuestoPct)}" placeholder="0"></label>
      </div>
      <div class="os-total" id="osTotal" aria-live="polite"></div>
    </section>

    <section class="os-sec" id="sec-firmas">
      <h2><span class="os-num">6</span>Firmas</h2>
      <p class="os-tip os-noprint">Pida al cliente que firme con el dedo dentro del recuadro. Después firme usted.</p>
      <div class="os-firmas">
        <div class="os-firma"><p class="os-lbl">Firma del cliente</p><canvas id="osFirmaCliente" width="480" height="180" aria-label="Recuadro para la firma del cliente"></canvas>
          <div class="os-firma-pie"><span>${esc(s.clienteNombre || "Cliente")}</span><label>Fecha<input class="os-in" type="date" data-k="fechaFirmaCliente" value="${esc(E.fechaFirmaCliente)}"></label></div>
          <button type="button" class="os-borrar os-noprint" data-accion="borrar-firma" data-quien="Cliente">Borrar y firmar de nuevo</button></div>
        <div class="os-firma"><p class="os-lbl">Firma del técnico</p><canvas id="osFirmaTecnico" width="480" height="180" aria-label="Recuadro para la firma del técnico"></canvas>
          <div class="os-firma-pie"><span>${esc(tecnico || "Técnico")}</span><label>Fecha<input class="os-in" type="date" data-k="fechaFirmaTecnico" value="${esc(E.fechaFirmaTecnico)}"></label></div>
          <button type="button" class="os-borrar os-noprint" data-accion="borrar-firma" data-quien="Tecnico">Borrar y firmar de nuevo</button></div>
      </div>
    </section>

    <div class="os-barra os-noprint">
      <span class="os-estado" id="osEstado" role="status"></span>
      <button type="button" class="os-btn" data-accion="guardar" id="osGuardar">💾 Guardar orden</button>
    </div>
  </div>
  <input type="file" id="osFile" accept="image/*" hidden>
  <div class="os-luz os-noprint" id="osLuz" hidden><button type="button" data-accion="cerrar-luz" aria-label="Cerrar foto">✕</button><img alt="Foto ampliada"></div>`;

  /* --- pintar partes dinámicas --- */
  const nFotos = m => SLOTS[m].filter(id => fotos[id]).length;
  const pintarFotos = () => {
    ["antes", "despues"].forEach(m => {
      SLOTS[m].forEach((id, i) => {
        const cont = raiz.querySelector(`.os-foto[data-slot="${id}"]`);
        cont.innerHTML = fotos[id]
          ? `<button type="button" class="os-foto-btn" data-accion="ver" data-slot="${id}" aria-label="Ver foto ${i + 1} del ${m} ampliada"><img src="${fotos[id]}" alt="Foto ${i + 1} del ${m}"></button>
             <div class="os-foto-acc os-noprint"><button type="button" data-accion="foto" data-slot="${id}">Cambiar</button><button type="button" data-accion="quitar-foto" data-slot="${id}">Quitar</button></div>`
          : `<button type="button" class="os-foto-btn vacia" data-accion="foto" data-slot="${id}" aria-label="Tomar o elegir la foto ${i + 1} del ${m}"><span>📷</span><small>Foto ${i + 1}</small></button>`;
      });
    });
    $("osContAntes").textContent = `${nFotos("antes")} de 3`;
    $("osContDespues").textContent = `${nFotos("despues")} de 3`;
    pintarPasos();
  };
  const pintarTotales = () => {
    const t = totales(E);
    $("osTotal").innerHTML = `
      <div><span>Repuestos y materiales</span><strong>${peso(t.rep)}</strong></div>
      <div><span>Mano de obra</span><strong>${peso(t.mano)}</strong></div>
      <div><span>Cargos adicionales</span><strong>${peso(t.extra)}</strong></div>
      <div><span>Subtotal</span><strong>${peso(t.sub)}</strong></div>
      <div><span>Impuesto${num(E.impuestoPct) ? " (" + num(E.impuestoPct) + " %)" : ""}</span><strong>${peso(t.imp)}</strong></div>
      <div class="os-gran"><span>TOTAL A PAGAR</span><strong>${peso(t.total)}</strong></div>`;
  };
  const pintarPasos = () => {
    const pasos = [
      ["sec-antes", "Fotos antes", nFotos("antes") === 3, `${nFotos("antes")}/3`],
      ["sec-trabajo", "Trabajo", E.diagnostico.trim().length >= 5, ""],
      ["sec-despues", "Fotos después", nFotos("despues") === 3, `${nFotos("despues")}/3`],
      ["sec-cobro", "Cobro", !!E.metodoPago, ""],
      ["sec-firmas", "Firmas", !!(E.firmaCliente && E.firmaTecnico), ""]
    ];
    const listos = pasos.filter(p => p[2]).length;
    $("osPasos").innerHTML = `<div class="os-pasos-fila"><span class="os-prog">Avance: <strong>${listos} de 5</strong></span>` +
      pasos.map(([id, t, ok, x]) => `<button type="button" class="os-paso${ok ? " ok" : ""}" data-ir="${id}">${ok ? "✔" : "○"} ${t}${x && !ok ? " " + x : ""}</button>`).join("") + `</div>`;
  };
  const pintarExtras = () => {
    $("osTipoOtroWrap").hidden = !E.tipos.includes("otro");
    $("osPagoOtroWrap").hidden = E.metodoPago !== "otro";
    $("osSegWrap").hidden = !E.seguimiento;
  };
  const crecer = t => { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight + 2, 700) + "px"; };
  const marcarSucio = () => { sucio = true; $("osEstado").textContent = "Cambios sin guardar"; $("osEstado").className = "os-estado pend"; };

  /* --- firmas --- */
  pads.Cliente = iniciarFirma($("osFirmaCliente"), E.firmaCliente, v => {
    E.firmaCliente = v; if (v && !E.fechaFirmaCliente) { E.fechaFirmaCliente = hoyISO(); raiz.querySelector('[data-k="fechaFirmaCliente"]').value = E.fechaFirmaCliente; }
    marcarSucio(); pintarPasos();
  });
  pads.Tecnico = iniciarFirma($("osFirmaTecnico"), E.firmaTecnico, v => {
    E.firmaTecnico = v; if (v && !E.fechaFirmaTecnico) { E.fechaFirmaTecnico = hoyISO(); raiz.querySelector('[data-k="fechaFirmaTecnico"]').value = E.fechaFirmaTecnico; }
    marcarSucio(); pintarPasos();
  });

  /* --- eventos --- */
  raiz.addEventListener("input", e => {
    const t = e.target;
    if (t.matches("textarea")) crecer(t);
    if (t.dataset.k) {
      E[t.dataset.k] = t.value; marcarSucio();
      if (["cargosAdicionales", "impuestoPct"].includes(t.dataset.k)) pintarTotales();
      if (t.dataset.k === "diagnostico") pintarPasos();
    } else if (t.dataset.c) {
      const fila = t.closest("[data-lista]"), lista = fila.dataset.lista, i = Number(fila.dataset.i);
      E[lista][i][t.dataset.c] = t.value; marcarSucio();
      const r = E[lista][i];
      fila.querySelector("[data-imp]").textContent = peso(lista === "repuestos" ? num(r.cantidad) * num(r.precio) : num(r.horas) * num(r.tarifa));
      pintarTotales();
    }
  });

  const redibujarFilas = () => { $("osRepuestos").innerHTML = filasRep(); $("osMano").innerHTML = filasMano(); pintarTotales(); };

  const abrirFoto = slot => { slotActual = slot; $("osFile").value = ""; $("osFile").click(); };

  raiz.addEventListener("click", async e => {
    const chip = e.target.closest(".os-chip");
    if (chip) {
      const g = chip.dataset.grupo, v = chip.dataset.valor;
      if (g === "tipos") E.tipos = E.tipos.includes(v) ? E.tipos.filter(x => x !== v) : [...E.tipos, v];
      else if (g === "seguimiento") E.seguimiento = v === "si";
      else E[g] = E[g] === v && g === "metodoPago" ? "" : v;
      raiz.querySelectorAll(`.os-chip[data-grupo="${g}"]`).forEach(c => {
        const on = g === "tipos" ? E.tipos.includes(c.dataset.valor) : g === "seguimiento" ? (c.dataset.valor === "si") === E.seguimiento : E[g] === c.dataset.valor;
        c.classList.toggle("on", on); c.setAttribute("aria-pressed", String(on));
      });
      pintarExtras(); marcarSucio(); pintarPasos(); return;
    }
    const hoy = e.target.closest("[data-hoy]");
    if (hoy) { const k = hoy.dataset.hoy; E[k] = hoyISO(); raiz.querySelector(`[data-k="${k}"]`).value = E[k]; marcarSucio(); return; }
    const ir = e.target.closest("[data-ir]");
    if (ir) { $(ir.dataset.ir).scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    const b = e.target.closest("[data-accion]");
    if (!b) return;
    const a = b.dataset.accion;
    if (a === "cerrar") cierre(false);
    else if (a === "imprimir") {
      raiz.querySelectorAll("textarea").forEach(crecer);
      raiz.querySelectorAll("input").forEach(i => i.toggleAttribute("data-vacio", !i.value));
      window.print();
    }
    else if (a === "guardar") guardar();
    else if (a === "foto") abrirFoto(b.dataset.slot);
    else if (a === "ver") { $("osLuz").querySelector("img").src = fotos[b.dataset.slot]; $("osLuz").hidden = false; }
    else if (a === "cerrar-luz") $("osLuz").hidden = true;
    else if (a === "quitar-foto") quitarFoto(b.dataset.slot);
    else if (a === "mas") {
      const l = b.dataset.lista, max = l === "repuestos" ? MAX_REPUESTOS : MAX_MANO;
      if (E[l].length >= max) { return; }
      E[l].push(l === "repuestos" ? vacioRep() : vacioMano()); redibujarFilas(); marcarSucio();
      const filas = raiz.querySelectorAll(`[data-lista="${l}"]`); filas[filas.length - 1].querySelector("input").focus();
    }
    else if (a === "quitar") {
      const l = b.dataset.lista, i = Number(b.dataset.i);
      E[l].splice(i, 1); if (!E[l].length) E[l].push(l === "repuestos" ? vacioRep() : vacioMano());
      redibujarFilas(); marcarSucio();
    }
    else if (a === "borrar-firma") pads[b.dataset.quien].borrar();
  });

  $("osFile").addEventListener("change", async () => {
    const file = $("osFile").files[0], slot = slotActual;
    if (!file || !slot) return;
    const m = slot.startsWith("antes") ? "antes" : "despues";
    const msg = $(m === "antes" ? "osMsgAntes" : "osMsgDespues");
    msg.className = "os-msg os-noprint"; msg.textContent = "Preparando la foto…";
    try {
      const dato = await comprimirImagen(file);
      msg.textContent = "Guardando la foto…";
      await fs.setDoc(fs.doc(db, "solicitudes", s.id, "fotos", slot), {
        dato, momento: m, slot: Number(slot.slice(-1)), creado: fs.serverTimestamp(), subidoPor: user.uid
      });
      fotos[slot] = dato; pintarFotos();
      msg.className = "os-msg ok os-noprint"; msg.textContent = "✓ Foto guardada";
    } catch (err) {
      console.error(err); msg.className = "os-msg err os-noprint";
      msg.textContent = "No se pudo guardar la foto (" + (err.code || err.message) + ").";
    }
  });

  async function quitarFoto(slot) {
    if (!confirm("¿Quitar esta foto?")) return;
    const m = slot.startsWith("antes") ? "antes" : "despues";
    const msg = $(m === "antes" ? "osMsgAntes" : "osMsgDespues");
    try { await fs.deleteDoc(fs.doc(db, "solicitudes", s.id, "fotos", slot)); delete fotos[slot]; pintarFotos(); msg.textContent = ""; }
    catch (err) { console.error(err); msg.className = "os-msg err os-noprint"; msg.textContent = "No se pudo quitar la foto (" + (err.code || err.message) + ")."; }
  }

  function cargaUtil() {
    const lim2 = (x, n) => lim(x, n);
    return {
      numero: lim2(E.numero, 40), fecha: lim2(E.fecha, 10), hora: lim2(E.hora, 5),
      prioridad: E.prioridad, tipos: E.tipos.slice(0, 6), tipoOtro: lim2(E.tipoOtro, 60),
      fechaInicio: lim2(E.fechaInicio, 10), fechaFin: lim2(E.fechaFin, 10),
      diagnostico: lim2(E.diagnostico, 3000),
      repuestos: E.repuestos.filter(r => r.descripcion.trim() || num(r.precio) > 0).slice(0, MAX_REPUESTOS)
        .map(r => ({ descripcion: lim2(r.descripcion, 120), cantidad: num(r.cantidad), precio: num(r.precio) })),
      manoObra: E.manoObra.filter(r => r.descripcion.trim() || num(r.tarifa) > 0).slice(0, MAX_MANO)
        .map(r => ({ descripcion: lim2(r.descripcion, 120), horas: num(r.horas), tarifa: num(r.tarifa) })),
      cargosAdicionales: Math.max(0, num(E.cargosAdicionales)), impuestoPct: Math.min(100, Math.max(0, num(E.impuestoPct))),
      metodoPago: E.metodoPago, metodoPagoOtro: lim2(E.metodoPagoOtro, 60),
      seguimiento: !!E.seguimiento, seguimientoDetalle: lim2(E.seguimientoDetalle, 600),
      firmaCliente: E.firmaCliente, firmaTecnico: E.firmaTecnico,
      fechaFirmaCliente: lim2(E.fechaFirmaCliente, 10), fechaFirmaTecnico: lim2(E.fechaFirmaTecnico, 10),
      tecnicoId: s.contratistaId || user.uid,
      actualizado: fs.serverTimestamp()
    };
  }

  async function guardar() {
    const btn = $("osGuardar"), est = $("osEstado");
    if (E.firmaCliente.length > 58000 || E.firmaTecnico.length > 58000) {
      est.className = "os-estado err"; est.textContent = "Una firma es muy pesada. Bórrela y firme de nuevo, más simple."; return;
    }
    btn.disabled = true; est.className = "os-estado"; est.textContent = "Guardando…";
    try {
      await fs.setDoc(fs.doc(db, "solicitudes", s.id, "orden", "principal"), cargaUtil());
      sucio = false; est.className = "os-estado ok"; est.textContent = "✓ Orden guardada";
      if (ctx.alGuardar) ctx.alGuardar(E.numero);
    } catch (err) {
      console.error(err); est.className = "os-estado err";
      est.textContent = "No se pudo guardar (" + (err.code || err.message) + "). Intente de nuevo.";
    } finally { btn.disabled = false; }
  }

  const teclas = e => {
    if (e.key !== "Escape") return;
    if (!$("osLuz").hidden) $("osLuz").hidden = true; else cierre(false);
  };
  document.addEventListener("keydown", teclas);

  cierre = forzar => {
    if (!forzar && sucio && !confirm("Hay cambios sin guardar. ¿Salir sin guardar?")) return;
    document.removeEventListener("keydown", teclas);
    raiz.remove(); cierre = null;
  };

  pintarFotos(); pintarTotales(); pintarExtras();
  raiz.querySelectorAll("textarea").forEach(crecer);
  if (sucio) { $("osEstado").textContent = "Orden nueva: aún sin guardar"; $("osEstado").className = "os-estado pend"; }
  raiz.querySelector(".os-cerrar").focus();
}
