/* MANTENIMIENTO Y SOLUCIONES — APP SHELL (clientes, técnicos y administrador) */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, setDoc, deleteDoc, collection, query, where, onSnapshot, addDoc, updateDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBbT0OJaSRvLExVj1922tkxAbxl_f-IE4s",
  authDomain: "mantenimiento-soluciones.firebaseapp.com",
  projectId: "mantenimiento-soluciones",
  storageBucket: "mantenimiento-soluciones.firebasestorage.app",
  messagingSenderId: "93047669926",
  appId: "1:93047669926:web:05b324b77904baa88e6067"
};
const app = initializeApp(firebaseConfig);
try { await (await import("./appcheck.js")).activarAppCheck(app); } catch (e) { /* App Check opcional */ }
const auth = getAuth(app);
const db = getFirestore(app);
// Funciones de Firestore que usa la orden de servicio (se carga solo cuando se abre)
const FS = { doc, getDoc, getDocs, setDoc, deleteDoc, collection, serverTimestamp };
const ADMIN_EMAIL = "luiscarlos0528@gmail.com";
const CLAVE_INSTALADA = "ms_pwa_instalada";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SERVICIOS = ["Plomería", "Electricidad", "Aires acondicionados", "Instalaciones", "Carpintería", "Lavado de muebles", "Tapicería", "Jardinería"];
const VISTAS = { cliente: ["inicio", "tecnicos", "mapa", "perfil"], contratista: ["ordenes", "mapa", "perfil"], admin: ["admin", "ordenes", "mapa", "perfil"] };
const ETAPAS = ["Recibida", "Técnico asignado", "En proceso", "Finalizada"];

let user = null, perfil = {}, rol = "cliente";
let solicitudes = [], tecnicos = {}, listaTecnicos = [], stops = [];
let coordsServicio = null;
$("serviceType").innerHTML = SERVICIOS.map(s => `<option value="${s}">${s}</option>`).join("");

/* ---------- Utilidades ---------- */
const iniciales = n => String(n || "U").trim().split(/\s+/).slice(0, 2).map(p => p[0] || "").join("").toUpperCase() || "U";
const fecha = ts => ts && ts.toDate ? ts.toDate().toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" }) : "Reciente";
const fechaISO = iso => { const p = String(iso || "").split("-"); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ""; };
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const lleno = n => [1, 2, 3, 4, 5].map(i => `<span class="${i <= Math.round(n) ? "on" : ""}">★</span>`).join("");
const estrellas = (p, t) => t ? `<span class="stars" role="img" aria-label="${p.toFixed(1)} de 5">${lleno(p)}</span> <small>${p.toFixed(1)} (${t})</small>` : `<small class="muted-inline">Sin calificaciones aún</small>`;

function etapa(estado, tieneTecnico) {
  const e = String(estado || "").toLowerCase();
  if (/cancel|rechaz/.test(e)) return -1;
  if (/complet|finaliz|termin|cerrad/.test(e)) return 3;
  if (/proceso|curso|ejecuci|iniciad/.test(e)) return 2;
  return tieneTecnico || /asign|acept/.test(e) ? 1 : 0;
}
function pill(estado, tieneTecnico) {
  const n = etapa(estado, tieneTecnico);
  const txt = String(estado || "pendiente").replace("_", " ");
  return `<span class="state-pill ${n === 3 ? "done" : n === -1 ? "cancelled" : ""}">${esc(txt.charAt(0).toUpperCase() + txt.slice(1))}</span>`;
}

async function registrar(tipo, solicitudId, detalle) {
  try {
    await addDoc(collection(db, "registro"), {
      tipo, solicitudId: solicitudId || "", detalle,
      actorId: user.uid, actorNombre: perfil.nombre || user.displayName || user.email || "Usuario",
      actorEmail: user.email || "", creado: serverTimestamp()
    });
  } catch (e) { console.warn("registro:", e.code || e.message); }
}

/* ---------- Navegación ---------- */
function showView(nombre) {
  const ok = VISTAS[rol];
  if (!ok.includes(nombre)) nombre = ok[0];
  document.querySelectorAll("[data-view]").forEach(v => { const a = v.dataset.view === nombre; v.hidden = !a; });
  document.querySelectorAll(".nav-item").forEach(b => {
    const a = b.dataset.viewTarget === nombre;
    b.hidden = !ok.includes(b.dataset.viewTarget);
    b.classList.toggle("active", a);
    if (a) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  $("appMain").scrollTo({ top: 0 });
  history.replaceState(null, "", location.pathname + location.search + "#" + nombre);
  cerrarMenu();
  if (nombre === "mapa") abrirMapa();
}
document.querySelectorAll(".nav-item").forEach(b => b.addEventListener("click", () => showView(b.dataset.viewTarget)));
$("brandLink").addEventListener("click", e => { e.preventDefault(); showView(VISTAS[rol][0]); });
$("goOrders").addEventListener("click", () => showView("ordenes"));

/* ---------- Menú de usuario ---------- */
function cerrarMenu() { $("userMenu").hidden = true; $("avatarButton").setAttribute("aria-expanded", "false"); }
$("avatarButton").addEventListener("click", e => {
  e.stopPropagation();
  const abrir = $("userMenu").hidden;
  $("userMenu").hidden = !abrir;
  $("avatarButton").setAttribute("aria-expanded", String(abrir));
});
document.addEventListener("click", e => { if (!$("userMenu").contains(e.target)) cerrarMenu(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { cerrarMenu(); $("avatarButton").focus(); } });
$("menuProfile").addEventListener("click", () => showView("perfil"));

async function cerrarSesion() {
  detener();
  try { await signOut(auth); } catch (e) { console.error(e); }
  location.replace("./bienvenida.html");
}
$("menuLogout").addEventListener("click", cerrarSesion);
$("logoutButton").addEventListener("click", cerrarSesion);

/* ---------- Instalación PWA (oculta si ya está instalada) ---------- */
const instalada = () =>
  matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone === true ||
  localStorage.getItem(CLAVE_INSTALADA) === "1";

let promptInstalar = null;
const esiOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

function ocultarBannerInstalacion() {
  $("installBanner").hidden = true;
  $("menuInstall").hidden = true;
}

if (instalada()) {
  ocultarBannerInstalacion();
} else {
  $("menuInstall").hidden = false;
}

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  if (instalada()) {
    ocultarBannerInstalacion();
    return;
  }
  promptInstalar = e;
  $("menuInstall").hidden = false;
  $("installNow").hidden = false;
  $("installText").textContent = "Tenga Mantenimiento y Soluciones en su pantalla de inicio.";
  $("installBanner").hidden = false;
});

window.addEventListener("appinstalled", () => {
  localStorage.setItem(CLAVE_INSTALADA, "1");
  promptInstalar = null;
  ocultarBannerInstalacion();
});

async function instalar() {
  if (promptInstalar) {
    promptInstalar.prompt();
    const { outcome } = await promptInstalar.userChoice.catch(() => ({ outcome: "dismissed" }));
    if (outcome === "accepted") {
      localStorage.setItem(CLAVE_INSTALADA, "1");
      promptInstalar = null;
      ocultarBannerInstalacion();
    }
  } else {
    alert(esiOS ? "En Safari toque Compartir y luego «Añadir a pantalla de inicio»."
                : "Abra el menú ⋮ del navegador y toque «Instalar app» o «Añadir a pantalla de inicio».");
  }
  cerrarMenu();
}
$("installNow").addEventListener("click", instalar);
$("menuInstall").addEventListener("click", instalar);
$("installClose").addEventListener("click", () => { $("installBanner").hidden = true; });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(e => console.warn("sw:", e));

/* ---------- Perfil ---------- */
function pintarPerfil() {
  const nombre = perfil.nombre || user.displayName || user.email || "Usuario";
  $("userName").textContent = nombre.split(" ")[0];
  $("profileName").textContent = nombre; $("menuName").textContent = nombre;
  $("profileEmail").textContent = user.email || ""; $("menuEmail").textContent = user.email || "";
  $("profilePhone").textContent = perfil.telefono || "No registrado";
  $("profileAddressDetail").textContent = perfil.direccion || "No registrada";
  $("profileSocial").textContent = perfil.red || "No registrada";
  $("profileRole").textContent = rol === "admin" ? "Administrador" : rol === "contratista" ? "Técnico" : "Cliente";
  $("editProfileButton").hidden = rol === "admin" || !$("profileForm").hidden;
  const l = iniciales(nombre);
  $("avatarInitials").textContent = l; $("profileInitials").textContent = l;
  const foto = user.photoURL;
  $("avatarImage").hidden = !foto; $("avatarInitials").hidden = !!foto;
  if (foto) { $("avatarImage").src = foto; $("avatarImage").referrerPolicy = "no-referrer"; }
  $("serviceAddress").value = perfil.direccion || "";
  if (typeof perfil.lat === "number" && typeof perfil.lng === "number") {
    coordsServicio = { lat: perfil.lat, lng: perfil.lng };
    $("serviceGeoStatus").textContent = `Ubicación del perfil disponible (${perfil.lat.toFixed(5)}, ${perfil.lng.toFixed(5)}).`;
  }
}

/* ---------- Escuchas en tiempo real según el rol ---------- */
function detener() { stops.forEach(f => f()); stops = []; }
function escuchar() {
  detener();
  const base = collection(db, "solicitudes");
  const q = rol === "cliente" ? query(base, where("clienteId", "==", user.uid))
          : rol === "contratista" ? query(base, where("contratistaId", "==", user.uid)) : base;
  stops.push(onSnapshot(q, snap => {
    solicitudes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    solicitudes.sort((a, b) => (b.creado?.seconds || 9e12) - (a.creado?.seconds || 9e12));
    pintar();
  }, err => {
    console.error(err);
    const m = "No fue posible cargar los servicios (" + (err.code || err.message) + ").";
    $("requestMessage").textContent = m; $("ordersMessage").textContent = m;
  }));
  if (rol === "cliente") {
    stops.push(onSnapshot(query(collection(db, "tecnicos"), where("activo", "==", true)), snap => {
      tecnicos = {}; snap.forEach(d => { tecnicos[d.id] = d.data(); });
      pintar();
    }, err => { $("techMessage").textContent = "No pudimos cargar los técnicos (" + (err.code || err.message) + ")."; }));
  }
  if (rol === "admin") {
    stops.push(onSnapshot(collection(db, "usuarios"), snap => {
      listaTecnicos = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(u => u.rol === "contratista");
      pintarSelector(); pintar();
    }));
  }
}

function pintar() {
  if (rol === "cliente") { pintarInicio(); pintarTecnicos(); }
  else pintarOrdenes();
  if (rol === "admin") pintarAdmin();
  pintarMapa(false);
}

/* ---------- Cliente: mis servicios ---------- */
function tarjetaCliente(s) {
  const n = etapa(s.estado, !!s.contratistaId);
  const t = s.contratistaId ? tecnicos[s.contratistaId] : null;
  const nombreTec = s.contratistaNombre && s.contratistaNombre !== "Sin asignar" ? s.contratistaNombre : "";
  const pasos = n >= 0 ? `<div class="pasos" aria-label="Avance del servicio">${ETAPAS.map((x, i) => `<div class="paso ${i <= n ? "ok" : ""}">${x}</div>`).join("")}</div>` : "";
  const tec = nombreTec
    ? `<div class="tec">Técnico: <strong>${esc(nombreTec)}</strong>${t ? "<br>" + estrellas(Number(t.promedio) || 0, Number(t.total) || 0) : ""}</div>`
    : `<div class="tec">Aún sin técnico. Aquí lo verá cuando se le asigne uno.</div>`;
  let cal = "";
  if (n === 3 && s.contratistaId) {
    cal = typeof s.calificacion === "number"
      ? `<div class="tec">Su calificación: <span class="stars">${lleno(s.calificacion)}</span></div>`
      : `<div class="calificar">¿Cómo le fue con el servicio?<div class="estrellas-input">${[1, 2, 3, 4, 5].map(i =>
          `<button type="button" class="estrella" data-id="${esc(s.id)}" data-n="${i}" aria-label="${i} ${i === 1 ? "estrella" : "estrellas"}">★</button>`).join("")}</div></div>`;
  }
  return `<article class="request-card">
    <div class="request-top"><div><h3>${esc(s.tipo || "Servicio")}</h3><div class="request-meta">Pedido: ${fecha(s.creado)}${s.fechaPreferida ? " · Para el " + fechaISO(s.fechaPreferida) : ""}</div></div>${pill(s.estado, !!s.contratistaId)}</div>
    <p>${esc(s.descripcion)}</p>${s.direccion ? `<div class="request-meta">📍 ${esc(s.direccion)}</div>` : ""}${pasos}${tec}${cal}</article>`;
}
function pintarInicio() {
  $("requestCount").textContent = solicitudes.length;
  $("requestMessage").textContent = solicitudes.length ? "" : "Todavía no ha pedido ningún servicio. Toque «Solicitar un servicio».";
  const h = hoy();
  const activo = s => { const n = etapa(s.estado, !!s.contratistaId); return n >= 0 && n < 3; };
  const prog = solicitudes.filter(s => activo(s) && s.fechaPreferida > h);
  const curso = solicitudes.filter(s => activo(s) && !(s.fechaPreferida > h));
  const hist = solicitudes.filter(s => !activo(s));
  const bloque = (t, a) => a.length ? `<div class="group-title">${t} (${a.length})</div>${a.map(tarjetaCliente).join("")}` : "";
  $("requestList").innerHTML = bloque("En curso", curso) + bloque("Programados", prog) + bloque("Historial", hist);
}
$("requestList").addEventListener("click", async e => {
  const b = e.target.closest(".estrella");
  if (!b) return;
  const grupo = b.parentElement.querySelectorAll("button");
  grupo.forEach(x => { x.disabled = true; });
  const s = solicitudes.find(x => x.id === b.dataset.id);
  try {
    await updateDoc(doc(db, "solicitudes", b.dataset.id), { calificacion: Number(b.dataset.n), calificadoEn: serverTimestamp() });
    registrar("calificacion", b.dataset.id, `${b.dataset.n} estrellas a ${s?.contratistaNombre || "técnico"} por ${s?.tipo || "servicio"}`);
  } catch (err) {
    console.error(err); alert("No pudimos guardar su calificación (" + (err.code || err.message) + ")."); grupo.forEach(x => { x.disabled = false; });
  }
});

function pintarTecnicos() {
  const arr = Object.entries(tecnicos).map(([id, t]) => ({ id, ...t })).sort((a, b) => (Number(b.disponible) - Number(a.disponible)) || ((b.promedio || 0) - (a.promedio || 0)));
  $("techList").innerHTML = arr.length ? arr.map(t => `<article class="request-card"><div class="request-top"><h3>${esc(t.nombre)}</h3>
    <span class="state-pill ${t.disponible ? "done" : ""}">${t.disponible ? "Disponible" : "Ocupado ahora"}</span></div>
    <div class="tec">${estrellas(Number(t.promedio) || 0, Number(t.total) || 0)}</div></article>`).join("")
    : '<div class="empty-state">Todavía no hay técnicos publicados.</div>';
}

/* ---------- Solicitar servicio + ubicación ---------- */
$("openRequest").addEventListener("click", () => {
  $("requestFormCard").hidden = false;
  $("requestFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
  $("serviceDescription").focus({ preventScroll: true });
});
$("closeRequest").addEventListener("click", () => { $("requestFormCard").hidden = true; });
$("serviceDate").min = hoy();

$("btnServiceGeo").addEventListener("click", () => {
  if (!navigator.geolocation) {
    $("serviceGeoStatus").textContent = "Este navegador no soporta ubicación. Escriba la dirección.";
    return;
  }
  $("serviceGeoStatus").textContent = "Solicitando ubicación del servicio…";
  navigator.geolocation.getCurrentPosition(
    async pos => {
      const { latitude, longitude } = pos.coords;
      coordsServicio = { lat: latitude, lng: longitude };
      if (!$("serviceAddress").value.trim()) {
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`, {
            headers: { "Accept-Language": "es" }
          });
          const j = await r.json();
          $("serviceAddress").value = j?.display_name || `Lat ${latitude.toFixed(5)}, Lng ${longitude.toFixed(5)}`;
        } catch {
          $("serviceAddress").value = `Lat ${latitude.toFixed(5)}, Lng ${longitude.toFixed(5)}`;
        }
      }
      $("serviceGeoStatus").textContent = `Ubicación activada (${latitude.toFixed(5)}, ${longitude.toFixed(5)}).`;
    },
    err => {
      $("serviceGeoStatus").textContent = err.code === err.PERMISSION_DENIED
        ? "Permiso de ubicación denegado. Actívelo para registrar coordenadas exactas."
        : "No se pudo obtener la ubicación. Intente de nuevo.";
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
  );
});

const cacheGeo = (() => { try { return JSON.parse(localStorage.getItem("ms_geo") || "{}"); } catch { return {}; } })();
async function geocodificar(direccion, ms = 5000) {
  if (cacheGeo[direccion]) return cacheGeo[direccion];
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=co&q=" + encodeURIComponent(direccion), { signal: ctl.signal, headers: { "Accept-Language": "es" } });
    const j = await r.json();
    if (j[0]) { cacheGeo[direccion] = [Number(j[0].lat), Number(j[0].lon)]; localStorage.setItem("ms_geo", JSON.stringify(cacheGeo)); return cacheGeo[direccion]; }
  } catch (e) { } finally { clearTimeout(t); }
  return null;
}

$("requestForm").addEventListener("submit", async e => {
  e.preventDefault();
  const tipo = $("serviceType").value, desc = $("serviceDescription").value.trim(), dir = $("serviceAddress").value.trim();
  const err = $("requestError"), btn = $("submitRequest");
  err.textContent = "";
  if (!desc || dir.length < 5) { err.textContent = "Escriba la descripción y una dirección válida del servicio."; return; }
  if (!coordsServicio) {
    err.textContent = "Active la ubicación con el botón «Activar ubicación del servicio» para registrar la dirección.";
    return;
  }
  btn.disabled = true; btn.textContent = "Enviando…";
  try {
    const pos = coordsServicio ? [coordsServicio.lat, coordsServicio.lng] : await geocodificar(dir, 4000);
    const ref = await addDoc(collection(db, "solicitudes"), {
      clienteId: user.uid, clienteEmail: user.email || "",
      clienteNombre: perfil.nombre || user.displayName || user.email || "Cliente",
      clienteTelefono: perfil.telefono || "",
      tipo, descripcion: desc, direccion: dir, lat: pos ? pos[0] : null, lng: pos ? pos[1] : null,
      fechaPreferida: $("serviceDate").value || "", estado: "pendiente",
      contratistaId: "", contratistaNombre: "Sin asignar", creado: serverTimestamp()
    });
    registrar("creada", ref.id, `${tipo} solicitado en ${dir}`);
    $("requestForm").reset(); $("serviceAddress").value = perfil.direccion || ""; $("requestFormCard").hidden = true;
  } catch (ex) {
    console.error(ex); err.textContent = "No se pudo enviar (" + (ex.code || ex.message) + ").";
  } finally { btn.disabled = false; btn.textContent = "Enviar solicitud"; }
});

/* ---------- Técnico y administrador: órdenes ---------- */
function pintarSelector() {
  const actual = $("techSelect").value || new URLSearchParams(location.search).get("tecnico") || "";
  $("techSelect").innerHTML = `<option value="">Todos los técnicos</option><option value="none">Sin asignar</option>` +
    listaTecnicos.map(t => `<option value="${esc(t.id)}">${esc(t.nombre)}</option>`).join("");
  $("techSelect").value = actual;
}
$("techSelect").addEventListener("change", pintar);

function ordenesVisibles() {
  if (rol !== "admin") return solicitudes;
  const f = $("techSelect").value;
  return f === "" ? solicitudes : f === "none" ? solicitudes.filter(s => !s.contratistaId) : solicitudes.filter(s => s.contratistaId === f);
}
function tarjetaOrden(s) {
  const n = etapa(s.estado, !!s.contratistaId);
  const mapa = s.direccion ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(Number.isFinite(s.lat) ? s.lat + "," + s.lng : s.direccion)}` : "";
  const acciones = n < 2 && n >= 0 ? `<button class="button-primary" data-act="iniciar" data-id="${esc(s.id)}">Iniciar trabajo</button>` : "";
  const fin = n >= 0 && n < 3 ? `<button class="button-ok" data-act="terminar" data-id="${esc(s.id)}">Marcar terminado</button>` : "";
  const pista = n === 1 ? "👉 Siguiente: toque «Iniciar trabajo» y tome las 3 fotos del antes."
    : n === 2 ? "👉 Siguiente: complete la orden de servicio, tome las 3 fotos del después y marque terminado."
    : n === 3 ? "✔ Trabajo terminado. Puede ver o imprimir la orden de servicio." : "";
  const botonOrden = s.contratistaId ? `<div class="order-actions"><button class="button-secondary button-os" data-act="orden" data-id="${esc(s.id)}">📋 Orden de servicio y fotos</button></div>` : "";
  return `<article class="request-card">
    <div class="request-top"><div><h3>${esc(s.tipo)}</h3><div class="request-meta">Pedido: ${fecha(s.creado)}${s.fechaPreferida ? " · Para el " + fechaISO(s.fechaPreferida) : ""}</div></div>${pill(s.estado, !!s.contratistaId)}</div>
    <p>${esc(s.descripcion)}</p>
    <div class="request-meta">Cliente: <strong>${esc(s.clienteNombre)}</strong>${s.clienteTelefono ? ` · <a href="tel:${esc(s.clienteTelefono)}">${esc(s.clienteTelefono)}</a>` : ""}</div>
    ${s.direccion ? `<div class="request-meta">📍 ${esc(s.direccion)} · <a href="${mapa}" target="_blank" rel="noopener noreferrer">Cómo llegar</a></div>` : ""}
    ${rol === "admin" ? `<div class="request-meta">Técnico: <strong>${esc(s.contratistaNombre || "Sin asignar")}</strong></div>` : ""}
    ${typeof s.calificacion === "number" ? `<div class="tec">Calificación: <span class="stars">${lleno(s.calificacion)}</span></div>` : ""}
    ${pista ? `<p class="order-hint">${pista}</p>` : ""}
    ${botonOrden}
    ${acciones || fin ? `<div class="order-actions">${acciones}${fin}</div>` : ""}</article>`;
}
let ayudaIniciada = false;
function pintarOrdenes() {
  $("techPicker").hidden = rol !== "admin";
  const ay = $("techHelp");
  ay.hidden = rol !== "contratista";
  if (!ayudaIniciada) { ay.open = !localStorage.getItem("ms_ayuda_panel"); ayudaIniciada = true; }
  const lista = ordenesVisibles();
  $("ordersMessage").textContent = lista.length ? "" : "No hay órdenes para mostrar.";
  $("ordersList").innerHTML = lista.map(tarjetaOrden).join("");
}
$("techHelpClose").addEventListener("click", () => { $("techHelp").open = false; try { localStorage.setItem("ms_ayuda_panel", "1"); } catch {} });

// La orden de servicio se carga solo al abrirla: si el archivo faltara, el resto de la app sigue funcionando
async function abrirOrden(s, boton) {
  if (!s) return;
  boton.disabled = true;
  try {
    const m = await import("./orden-servicio.js");
    await m.abrirOrdenServicio({ fs: FS, db, user, rol, solicitud: s, alGuardar: num => registrar("edicion", s.id, `Orden de servicio ${num} guardada`) });
  } catch (err) { console.error(err); alert("No se pudo abrir la orden de servicio (" + (err.code || err.message) + ")."); }
  finally { boton.disabled = false; }
}
// Antes de terminar, avisa con amabilidad qué falta (no bloquea el trabajo)
async function confirmarTerminar(s) {
  try {
    const m = await import("./orden-servicio.js");
    const falta = await m.faltantesOrden({ fs: FS, db, solicitudId: s.id });
    if (!falta.length) return true;
    return confirm("Antes de terminar, aún falta:\n\n• " + falta.join("\n• ") + "\n\n¿Marcar como terminado de todos modos?");
  } catch (err) { console.error(err); return true; }
}

$("ordersList").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const s = solicitudes.find(x => x.id === b.dataset.id);
  if (b.dataset.act === "orden") { abrirOrden(s, b); return; }
  if (b.dataset.act === "terminar" && s && !(await confirmarTerminar(s))) return;
  const nuevo = b.dataset.act === "iniciar" ? "en_proceso" : "completada";
  b.disabled = true;
  try {
    await updateDoc(doc(db, "solicitudes", b.dataset.id), { estado: nuevo });
    registrar("estado", b.dataset.id, `${s?.tipo || "Servicio"}: pasó a ${nuevo.replace("_", " ")}`);
  } catch (err) { console.error(err); alert("No se pudo actualizar (" + (err.code || err.message) + ")."); b.disabled = false; }
});

function pintarAdmin() {
  const c = f => solicitudes.filter(f).length;
  const stats = [["Pendientes", c(s => (s.estado || "pendiente") === "pendiente")], ["Sin técnico", c(s => !s.contratistaId && !["completada", "cancelada"].includes(s.estado))],
    ["En proceso", c(s => s.estado === "en_proceso")], ["Completadas", c(s => s.estado === "completada")]];
  $("adminStats").innerHTML = stats.map(([t, n]) => `<div class="stat"><strong>${n}</strong><span>${t}</span></div>`).join("");
}

/* ---------- Mapa (Leaflet + OpenStreetMap) ---------- */
let mapa = null, capa = null, geoEnCurso = false;
function cargarLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((ok, fallo) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css"; document.head.appendChild(css);
    const js = document.createElement("script"); js.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js"; js.onload = ok; js.onerror = fallo; document.head.appendChild(js);
  });
}
async function abrirMapa() {
  try { await cargarLeaflet(); } catch { $("mapMsg").textContent = "No se pudo cargar el mapa. Revise su conexión."; return; }
  if (!mapa) {
    mapa = L.map("map").setView([4.6, -74.1], 6);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mapa);
    capa = L.layerGroup().addTo(mapa);
  }
  setTimeout(() => { mapa.invalidateSize(); pintarMapa(true); }, 60);
}
const posicion = s => Number.isFinite(s.lat) && Number.isFinite(s.lng) ? [s.lat, s.lng] : (cacheGeo[s.direccion] || null);
const COLORES = { 0: "#e0a100", 1: "#2875c7", 2: "#2875c7", 3: "#15966a" };

function pintarMapa(ajustar) {
  if (!mapa) return;
  const activas = (rol === "admin" ? ordenesVisibles() : solicitudes).filter(s => { const n = etapa(s.estado, !!s.contratistaId); return n >= 0 && n < 3 && s.direccion; });
  capa.clearLayers();
  const puntos = [];
  activas.forEach(s => {
    const p = posicion(s); if (!p) return;
    puntos.push(p);
    L.circleMarker(p, { radius: 10, color: "#fff", weight: 2, fillColor: COLORES[etapa(s.estado, !!s.contratistaId)], fillOpacity: 0.95 })
      .bindPopup(`<strong>${esc(s.tipo)}</strong><br>${esc(s.direccion)}<br>${esc(s.clienteNombre || "")}<br><a href="https://www.google.com/maps/dir/?api=1&destination=${p[0]},${p[1]}" target="_blank" rel="noopener noreferrer">Cómo llegar</a>`)
      .addTo(capa);
  });
  if (ajustar && puntos.length) mapa.fitBounds(puntos, { padding: [30, 30], maxZoom: 15 });
  $("mapMsg").textContent = activas.length ? `${puntos.length} de ${activas.length} servicios ubicados en el mapa.` : "No hay servicios activos con dirección.";
  $("mapList").innerHTML = activas.map(s => `<article class="request-card"><div class="request-top"><h3>${esc(s.tipo)}</h3>${pill(s.estado, !!s.contratistaId)}</div><div class="request-meta">📍 ${esc(s.direccion)}</div></article>`).join("");
  completarUbicaciones(activas);
}
async function completarUbicaciones(lista) {
  if (geoEnCurso) return;
  const faltan = lista.filter(s => !posicion(s)).slice(0, 6);
  if (!faltan.length) return;
  geoEnCurso = true;
  for (const s of faltan) {
    await geocodificar(s.direccion, 6000);
    await new Promise(r => setTimeout(r, 1100));
  }
  geoEnCurso = false;
  pintarMapa(true);
}

/* ---------- Editar mi perfil (cliente y técnico) ---------- */
// Solo se escriben nombre, teléfono, dirección, red social y ubicación.
// Nunca el rol, el correo ni el uid: las reglas de Firestore también lo impiden.
let coordsEdicion = null; // coordenadas tomadas del GPS durante esta edición

function cerrarEdicionPerfil() {
  $("profileForm").hidden = true;
  $("profileError").textContent = "";
  $("editProfileButton").hidden = rol === "admin";
}

$("editProfileButton").addEventListener("click", () => {
  if (rol === "admin") return;
  $("editName").value = perfil.nombre || user.displayName || "";
  $("editPhone").value = perfil.telefono || "";
  $("editAddress").value = perfil.direccion || "";
  $("editSocial").value = perfil.red || "";
  coordsEdicion = null;
  $("editGeoStatus").textContent = (typeof perfil.lat === "number" && typeof perfil.lng === "number")
    ? "Ubicación guardada. Si cambia la dirección, se actualizará al guardar." : "";
  $("profileError").textContent = "";
  $("profileMessage").textContent = "";
  $("profileForm").hidden = false;
  $("editProfileButton").hidden = true;
  $("editName").focus();
});

$("cancelProfile").addEventListener("click", cerrarEdicionPerfil);

$("btnEditGeo").addEventListener("click", () => {
  if (!navigator.geolocation) {
    $("editGeoStatus").textContent = "Este navegador no soporta ubicación. Escriba la dirección.";
    return;
  }
  $("editGeoStatus").textContent = "Solicitando ubicación…";
  navigator.geolocation.getCurrentPosition(
    async pos => {
      const { latitude, longitude } = pos.coords;
      coordsEdicion = { lat: latitude, lng: longitude };
      if (!$("editAddress").value.trim()) {
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`, { headers: { "Accept-Language": "es" } });
          const j = await r.json();
          $("editAddress").value = (j?.display_name || `Lat ${latitude.toFixed(5)}, Lng ${longitude.toFixed(5)}`).slice(0, 200);
        } catch {
          $("editAddress").value = `Lat ${latitude.toFixed(5)}, Lng ${longitude.toFixed(5)}`;
        }
      }
      $("editGeoStatus").textContent = `Ubicación activada (${latitude.toFixed(5)}, ${longitude.toFixed(5)}).`;
    },
    err => {
      $("editGeoStatus").textContent = err.code === err.PERMISSION_DENIED
        ? "Permiso de ubicación denegado. Actívelo para usar su ubicación actual."
        : "No se pudo obtener la ubicación. Intente de nuevo.";
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
  );
});

$("profileForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (rol === "admin") return;
  const err = $("profileError"), btn = $("saveProfile");
  const nombre = $("editName").value.trim(), telefono = $("editPhone").value.trim();
  const direccion = $("editAddress").value.trim(), red = $("editSocial").value.trim();
  err.textContent = "";
  if (nombre.length < 3) { err.textContent = "Escriba su nombre completo."; return; }
  if (telefono.replace(/\D/g, "").length < 7) { err.textContent = "Escriba un teléfono válido."; return; }
  if ((rol === "cliente" && direccion.length < 5) || (direccion && direccion.length < 5)) {
    err.textContent = "Escriba una dirección válida (calle, número, barrio y ciudad)."; return;
  }
  btn.disabled = true; btn.textContent = "Guardando…";
  try {
    const datos = { nombre, telefono, direccion, red };
    const cambioDir = direccion !== (perfil.direccion || "");
    let pos = null; const porGps = !!coordsEdicion;
    if (coordsEdicion) pos = [coordsEdicion.lat, coordsEdicion.lng];
    else if (cambioDir && direccion) pos = await geocodificar(direccion, 5000);
    if (cambioDir && direccion && !pos) {
      err.textContent = "No pudimos ubicar esa dirección. Escríbala con más detalle o use «Usar mi ubicación actual».";
      return;
    }
    if (pos) {
      datos.lat = pos[0]; datos.lng = pos[1];
      if (porGps) datos.ubicacionVerificadaEn = serverTimestamp();
    }
    await updateDoc(doc(db, "usuarios", user.uid), datos);
    perfil = { ...perfil, nombre, telefono, direccion, red, ...(pos ? { lat: pos[0], lng: pos[1] } : {}) };
    pintarPerfil();
    cerrarEdicionPerfil();
    $("profileMessage").textContent = "Datos actualizados.";
    registrar("edicion", "", `${rol === "contratista" ? "Técnico" : "Cliente"} actualizó sus datos de perfil`);
  } catch (ex) {
    console.error(ex);
    err.textContent = "No se pudo guardar (" + (ex.code || ex.message) + ").";
  } finally { btn.disabled = false; btn.textContent = "Guardar cambios"; }
});

/* ---------- Sesión ---------- */
onAuthStateChanged(auth, async u => {
  if (!u) { detener(); location.replace("./bienvenida.html"); return; }
  user = u;
  try {
    const snap = await getDoc(doc(db, "usuarios", u.uid));
    perfil = snap.exists() ? snap.data() : {};
  } catch (e) { console.error(e); perfil = {}; $("profileMessage").textContent = "No se pudo cargar el perfil (" + (e.code || e.message) + ")."; }
  rol = (u.email === ADMIN_EMAIL || perfil.rol === "admin") ? "admin" : perfil.rol === "contratista" ? "contratista" : "cliente";
  pintarPerfil();
  escuchar();
  const pedida = location.hash.replace("#", "");
  showView(pedida || VISTAS[rol][0]);
});
