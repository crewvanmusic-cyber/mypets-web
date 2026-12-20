# MyPets · DailyApps Studio (Web + Google Play) 🐾

Versión v4 preparada tanto para desplegar en **https://mypetsapp.netlify.app** como para empaquetar y publicar en **Google Play Store**.

## ✅ Mejoras incluidas en esta versión v4

1. **Conexión directa a IA desde Android:** `app.js` detecta automáticamente si se ejecuta dentro de la app Android y envía las peticiones a `https://mypetsapp.netlify.app/.netlify/functions/gemini` con CORS habilitado.
2. **Política de Privacidad y Aviso Veterinario/IA:** Incluye `privacidad.html` (lista para usar como URL pública `https://mypetsapp.netlify.app/privacidad.html` en Google Play Console) y modales legales integrados dentro de la app.
3. **Modo nativo automático:** Oculta el botón de «Instalar app en tu escritorio», el ajuste de API Key de desarrollo y los márgenes extra de Netlify cuando corre como app Android.
4. **Memoria de conversación en el chat con Emi:** Emi recuerda el contexto de los mensajes anteriores y permite limpiar el chat con un toque (`🧹`).
5. **Fecha local exacta e historial de vacunas:** Corrige el desfase horario UTC al marcar «✓ Puesta hoy» y guarda el historial de dosis puestas.
6. **Recursos gráficos para Google Play Console:** En `google-play-assets/` tienes el icono `512x512` sin transparencia y el gráfico de funciones `1024x500` listos para subir.

---

## 🚀 Paso 1: Actualizar la web en GitHub + Netlify

1. Sube todos los archivos de la carpeta `MyPets/` (excepto `google-play-assets/`) a tu repositorio en **GitHub** (incluyendo `privacidad.html`, `index.html`, `styles.css`, `app.js`, `manifest.json`, `sw.js`, `netlify.toml`, `.well-known/assetlinks.json` y `netlify/functions/gemini.js`).
2. Netlify desplegará automáticamente en `https://mypetsapp.netlify.app`.
3. Comprueba en el navegador que abre `https://mypetsapp.netlify.app/privacidad.html`.

---

## 📱 Paso 2: Generar el archivo `.aab` para Google Play

### Opción A: Con Capacitor (recomendado)
1. Crea un proyecto Capacitor (`npm init -y && npm install @capacitor/core @capacitor/cli @capacitor/android`).
2. Inicializa con ID de paquete `com.dailyappsstudio.mypets` y copia en `www/` los archivos web (`index.html`, `styles.css`, `app.js`, `privacidad.html`, `manifest.json`, `sw.js` y las imágenes `.png`/`.jpg`, **sin** la carpeta `netlify/`).
3. Ejecuta `npx cap add android && npx cap sync android` y abre `android/` en **Android Studio**.
4. Ve a **Build → Generate Signed Bundle / APK → Android App Bundle (`.aab`)** y fírmalo con tu keystore.

### Opción B: Con TWA / Bubblewrap (envolviendo `https://mypetsapp.netlify.app`)
1. Ejecuta `npx @bubblewrap/cli init --manifest https://mypetsapp.netlify.app/manifest.json` y `npx @bubblewrap/cli build`.
2. Copia la huella **SHA-256** de firma desde Google Play Console (*Configuración → Integridad de la app*), pégala en `.well-known/assetlinks.json` y súbelo a GitHub/Netlify para que la app abra a pantalla completa sin barra de navegador.
