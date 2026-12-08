// ===== Configuración =====
const API_URL = 'https://script.google.com/macros/s/AKfycbxLjJooNZZnYDCPo0lgc7RppTCCShSYqb8STZzU0QgB2oW0l57oGcJvdn4HZWpJ4bD4/exec';       // URL /exec del Apps Script
const TOKEN = 'co-piloto-7f3k9q2x';          // igual que TOKEN en Code.gs
const APP_VERSION = '1.0.0';
const SYNC_CADA_MS = 60 * 1000;
const FOTO_MAX_PX = 1280, FOTO_CALIDAD = 0.7;

// ===== Utilidades =====
const $ = (id) => document.getElementById(id);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    }));
const hora = (d) => new Date(d).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
const fechaHora = (d) => new Date(d).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function toast(t, ms = 2500) {
  const el = $('toast'); el.textContent = t; el.classList.add('ver');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('ver'), ms);
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function dispositivoId() {
  let d = localStorage.getItem('dispositivo');
  if (!d) { d = 'dev-' + uuid().slice(0, 8); localStorage.setItem('dispositivo', d); }
  return d;
}

// ===== Encuestador =====
function encuestador() { return localStorage.getItem('encuestador') || ''; }
function mostrarVista() {
  const n = encuestador();
  $('vNombre').classList.toggle('oculto', !!n);
  $('vApp').classList.toggle('oculto', !n);
  $('quien').textContent = n ? '👤 ' + n : '';
  if (n) pedirGps();
}
$('btnNombre').onclick = () => {
  const n = $('inNombre').value.trim();
  if (n.length < 2) { $('inNombre').classList.add('err'); $('inNombre').focus(); return; }
  localStorage.setItem('encuestador', n);
  mostrarVista();
};
$('inNombre').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnNombre').click(); });
$('quien').onclick = () => {
  const n = prompt('¿Cómo te llamás?', encuestador());
  if (n && n.trim().length >= 2) { localStorage.setItem('encuestador', n.trim()); mostrarVista(); }
};

// ===== Pestañas =====
function verTab(cual) {
  $('tabForm').classList.toggle('act', cual === 'form');
  $('tabLista').classList.toggle('act', cual === 'lista');
  $('form').classList.toggle('oculto', cual !== 'form');
  $('lista').classList.toggle('oculto', cual !== 'lista');
  if (cual === 'lista') renderLista();
}
$('tabForm').onclick = () => verTab('form');
$('tabLista').onclick = () => verTab('lista');

// ===== GPS =====
let gps = null;          // {lat, lng, precision_m, gps_en}
let gpsBuscando = false;
function pedirGps() {
  if (!('geolocation' in navigator)) { $('gpsTxt').innerHTML = '<span class="bad">Este dispositivo no tiene GPS disponible</span>'; return; }
  if (gpsBuscando) return;
  gpsBuscando = true;
  $('gpsTxt').textContent = gps ? 'Actualizando ubicación…' : 'Buscando ubicación… (sin señal puede tardar)';
  navigator.geolocation.getCurrentPosition(pos => {
    gpsBuscando = false;
    const nuevo = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6),
                    precision_m: Math.round(pos.coords.accuracy), gps_en: new Date(pos.timestamp).toISOString() };
    if (!gps || nuevo.precision_m <= gps.precision_m || Date.now() - new Date(gps.gps_en) > 120000) gps = nuevo;
    pintarGps();
  }, err => {
    gpsBuscando = false;
    const m = err.code === 1 ? 'Permiso de ubicación denegado. Habilitalo en el navegador.'
            : err.code === 3 ? 'No se obtuvo ubicación a tiempo. Probá al aire libre y reintentá.'
            : 'No se pudo obtener la ubicación.';
    $('gpsTxt').innerHTML = gps ? pintarGps(true) : `<span class="bad">${m}</span>`;
  }, { enableHighAccuracy: true, timeout: 45000, maximumAge: 30000 });
}
function pintarGps(soloHtml) {
  const cls = gps.precision_m <= 30 ? 'ok' : gps.precision_m <= 100 ? 'warn' : 'bad';
  const html = `<span class="${cls}">📍 ${gps.lat}, ${gps.lng}</span><br><small style="color:var(--gris)">precisión ±${gps.precision_m} m · ${hora(gps.gps_en)}</small>`;
  if (soloHtml) return html;
  $('gpsTxt').innerHTML = html;
}
$('btnGps').onclick = pedirGps;

// ===== Foto =====
let fotoBlob = null, fotoThumb = null;
$('btnFoto').onclick = () => $('f_foto').click();
$('f_foto').onchange = async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  $('fotoInfo').textContent = 'Procesando foto…';
  try {
    const img = await cargarImagen(file);
    fotoBlob = await redimensionar(img, FOTO_MAX_PX, FOTO_CALIDAD, 'blob');
    fotoThumb = await redimensionar(img, 120, 0.6, 'dataurl');
    $('fotoPrev').src = URL.createObjectURL(fotoBlob);
    $('fotoPrev').style.display = 'block';
    $('btnFoto').textContent = '📷 Cambiar foto';
    $('fotoInfo').textContent = `Foto lista (${Math.round(fotoBlob.size / 1024)} KB)`;
  } catch (err) {
    fotoBlob = null; fotoThumb = null;
    $('fotoInfo').innerHTML = '<span class="bad">No se pudo procesar la foto. Probá de nuevo.</span>';
  }
  e.target.value = '';
};
function cargarImagen(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    img.src = url;
  });
}
function redimensionar(img, max, calidad, tipo) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  if (tipo === 'dataurl') return Promise.resolve(c.toDataURL('image/jpeg', calidad));
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/jpeg', calidad));
}

// ===== Guardar =====
const CAMPOS = ['nombre', 'apellido', 'dni', 'fecha_nac', 'telefono', 'email', 'observaciones'];
function validar() {
  const errores = [];
  const v = (k) => $('f_' + k).value.trim();
  document.querySelectorAll('#form input').forEach(i => i.classList.remove('err'));
  const marcar = (k, msg) => { $('f_' + k).classList.add('err'); errores.push(msg); };
  if (!v('nombre')) marcar('nombre', 'Falta el nombre');
  if (!v('apellido')) marcar('apellido', 'Falta el apellido');
  if (!/^\d{6,9}$/.test(v('dni').replace(/\./g, ''))) marcar('dni', 'DNI inválido (solo números)');
  if (v('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email'))) marcar('email', 'Email inválido');
  if (!fotoBlob) errores.push('Falta la foto del lugar');
  return errores;
}
$('form').onsubmit = async (e) => {
  e.preventDefault();
  const errores = validar();
  if (errores.length) { $('formMsg').innerHTML = `<span class="bad">${errores.join(' · ')}</span>`; return; }
  if (!gps && !confirm('Todavía no hay ubicación GPS. ¿Guardar igual sin ubicación?')) return;

  const r = { id: uuid(), creado_en: new Date().toISOString(), encuestador: encuestador(),
              dispositivo: dispositivoId(), version_app: APP_VERSION,
              lat: gps?.lat ?? '', lng: gps?.lng ?? '', precision_m: gps?.precision_m ?? '', gps_en: gps?.gps_en ?? '',
              foto: fotoBlob, thumb: fotoThumb, estado: 'pendiente', intentos: 0, error: '' };
  CAMPOS.forEach(k => r[k] = $('f_' + k).value.trim());
  r.dni = r.dni.replace(/\./g, '');
  try {
    await DB.put(r);
  } catch (err) {
    $('formMsg').innerHTML = '<span class="bad">No se pudo guardar en el celular: ' + esc(err.message || err) + '</span>';
    return;
  }
  limpiarForm();
  toast(navigator.onLine ? '✅ Guardado. Subiendo…' : '✅ Guardado en el celular. Se sube cuando haya señal.');
  await actualizarContadores();
  sincronizar();
};
function limpiarForm() {
  $('form').reset();
  fotoBlob = null; fotoThumb = null;
  $('fotoPrev').style.display = 'none'; $('fotoPrev').removeAttribute('src');
  $('btnFoto').textContent = '📷 Sacar foto';
  $('fotoInfo').textContent = ''; $('formMsg').textContent = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  pedirGps();
}

// ===== Lista =====
async function renderLista() {
  const todos = (await DB.all()).sort((a, b) => b.creado_en.localeCompare(a.creado_en));
  if (!todos.length) { $('items').innerHTML = '<div class="vacio">Todavía no cargaste nada en este celular.</div>'; return; }
  const etiqueta = { pendiente: '⏳ Pendiente', subido: '✅ Subido', error: '⚠️ Error' };
  $('items').innerHTML = todos.map(r => `
    <div class="item" data-id="${esc(r.id)}">
      <img src="${esc(r.thumb || '')}" alt="">
      <div class="q">
        <b>${esc(r.apellido)}, ${esc(r.nombre)}</b>
        <small>DNI ${esc(r.dni)} · ${fechaHora(r.creado_en)}${r.lat !== '' ? ' · 📍' : ''}</small>
        ${r.estado === 'error' ? `<small class="bad">${esc(r.error)} — tocá para reintentar</small>` : ''}
      </div>
      <span class="estado e-${r.estado}">${etiqueta[r.estado] || r.estado}</span>
    </div>`).join('');
  $('items').querySelectorAll('.item').forEach(el => el.onclick = async () => {
    const r = await DB.get(el.dataset.id);
    if (r && r.estado === 'error') {
      r.estado = 'pendiente'; r.intentos = 0; r.error = ''; await DB.put(r);
      await actualizarContadores(); renderLista(); sincronizar(true);
    }
  });
}

async function actualizarContadores() {
  const pend = (await DB.byEstado('pendiente')).length;
  const errs = (await DB.byEstado('error')).length;
  $('pend').textContent = pend === 1 ? '1 pendiente' : `${pend} pendientes`;
  if (errs) $('pend').textContent += ` · ${errs} con error`;
  $('cntLista').textContent = pend ? `(${pend}⏳)` : '';
  const u = localStorage.getItem('ultSync');
  $('ultSync').textContent = u ? '· última sync ' + hora(u) : '';
}
function pintarRed() {
  const on = navigator.onLine;
  $('red').textContent = on ? 'En línea' : 'Sin conexión';
  $('red').classList.toggle('off', !on);
}

// ===== Sincronización =====
let sincronizando = false, proximoIntento = 0, backoff = 0;
function blobABase64(blob) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1]);
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(blob);
  });
}
async function enviar(r) {
  const registro = { ...r, foto: undefined, thumb: undefined, estado: undefined, intentos: undefined, error: undefined };
  if (r.foto) registro.foto_b64 = await blobABase64(r.foto);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 90000);
  try {
    const resp = await fetch(API_URL, {
      method: 'POST', redirect: 'follow', signal: ctrl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // sin preflight CORS
      body: JSON.stringify({ token: TOKEN, registro })
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    return await resp.json();
  } finally { clearTimeout(t); }
}
async function sincronizar(forzar) {
  if (sincronizando) return;
  if (!forzar && Date.now() < proximoIntento) return;
  if (!API_URL.startsWith('https://')) { console.warn('Falta configurar API_URL'); return; }
  const pendientes = (await DB.byEstado('pendiente')).sort((a, b) => a.creado_en.localeCompare(b.creado_en));
  if (!pendientes.length) return;
  sincronizando = true;
  $('btnSync').textContent = '⟳ Subiendo…';
  let subidos = 0, fallóRed = false;
  try {
    for (const r of pendientes) {
      let res;
      try { res = await enviar(r); }
      catch (err) { fallóRed = true; break; }               // sin señal o timeout: se corta y se reintenta luego
      if (res.ok) {
        r.estado = 'subido'; r.subido_en = new Date().toISOString(); r.foto = null; r.error = '';
        await DB.put(r); subidos++;
        localStorage.setItem('ultSync', r.subido_en);
      } else if (res.fatal) {
        r.estado = 'error'; r.error = res.error || 'rechazado'; await DB.put(r);
      } else {
        r.intentos = (r.intentos || 0) + 1; r.error = res.error || ''; await DB.put(r);
        fallóRed = true; break;                              // servidor ocupado / error transitorio
      }
      await actualizarContadores();
    }
  } finally {
    sincronizando = false;
    $('btnSync').textContent = '⟳ Sincronizar';
    if (fallóRed) { backoff = Math.min((backoff || 15000) * 2, 10 * 60000); proximoIntento = Date.now() + backoff; }
    else { backoff = 0; proximoIntento = 0; }
    await actualizarContadores();
    if (!$('lista').classList.contains('oculto')) renderLista();
    if (subidos) toast(`☁️ ${subidos} ${subidos === 1 ? 'registro subido' : 'registros subidos'}`);
    else if (fallóRed && forzar) toast('Sin conexión con el servidor. Se reintenta solo.');
  }
}
$('btnSync').onclick = () => sincronizar(true);
window.addEventListener('online', () => { pintarRed(); sincronizar(true); });
window.addEventListener('offline', pintarRed);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(true); });
setInterval(() => sincronizar(false), SYNC_CADA_MS);

// ===== Inicio =====
(async function init() {
  if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) {} }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  pintarRed();
  mostrarVista();
  await actualizarContadores();
  sincronizar(true);
})();
