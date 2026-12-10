/* Firebase App Check (opcional y apagado por defecto).
   Para activarlo: 1) cree una clave de sitio reCAPTCHA para yamamoto426.github.io,
   2) regístrela en Firebase Console → App Check, 3) pegue la clave en CLAVE_SITIO.
   Mientras CLAVE_SITIO esté vacía, este archivo no hace nada y la app funciona igual que siempre.
   Guía completa en el README. */
const CLAVE_SITIO = "";           // clave de sitio de reCAPTCHA (no es secreta)
const PROVEEDOR = "v3";           // "v3" (reCAPTCHA v3) o "enterprise" (reCAPTCHA Enterprise)

export async function activarAppCheck(app) {
  if (!CLAVE_SITIO) return;
  try {
    const m = await import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js");
    // Solo para pruebas en su computador: imprime un código de depuración que se registra en la consola de Firebase
    if (["localhost", "127.0.0.1"].includes(location.hostname)) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    m.initializeAppCheck(app, {
      provider: PROVEEDOR === "enterprise" ? new m.ReCaptchaEnterpriseProvider(CLAVE_SITIO) : new m.ReCaptchaV3Provider(CLAVE_SITIO),
      isTokenAutoRefreshEnabled: true
    });
  } catch (e) {
    console.warn("App Check no se pudo activar:", e && e.message);
  }
}
