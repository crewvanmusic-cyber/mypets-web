/* ==========================================================================
   MyPets · DailyApps Studio
   Lógica de la aplicación, gestión de mascotas, recordatorios de vacunas e IA Gemini
   ========================================================================== */

const STORAGE_KEY = 'mypets_dailyapps_pets_v1';
const LOCAL_API_KEY_STORAGE = 'mypets_gemini_local_key';
const PROD_NETLIFY_ORIGIN = 'https://mypetsapp.netlify.app';
const MAX_PETS = 5;

// Definición oficial de vacunas por especie
const VACCINE_CATALOG = {
  perro: [
    {
      key: 'leptospirosis',
      name: 'Leptospirosis',
      frequencyLabel: 'Una vez al año',
      intervalMonths: 12,
      optional: false
    },
    {
      key: 'polivalente',
      name: 'Polivalente básica',
      frequencyLabel: 'Una cada 3 años (tras pauta inicial y refuerzo)',
      intervalMonths: 36,
      optional: false
    },
    {
      key: 'rabia',
      name: 'Rabia',
      frequencyLabel: 'Según legislación vigente',
      intervalMonths: 12,
      optional: false
    },
    {
      key: 'tos_perruna',
      name: 'Tos perruna (Opcional)',
      frequencyLabel: 'Opcional · Una vez al año',
      intervalMonths: 12,
      optional: true
    }
  ],
  gato: [
    {
      key: 'trivalente',
      name: 'Trivalente felina',
      frequencyLabel: 'Una vez cada 3 años',
      intervalMonths: 36,
      optional: false
    },
    {
      key: 'leucemia',
      name: 'Leucemia felina (FeLV)',
      frequencyLabel: 'Cada 2 o 3 años, según estado',
      intervalMonths: 30,
      optional: false
    },
    {
      key: 'rabia',
      name: 'Rabia',
      frequencyLabel: 'Según legislación vigente',
      intervalMonths: 12,
      optional: false
    }
  ]
};

// Coordenadas en el jardín (%) para hasta 5 mascotas sin solaparse
const YARD_POSITIONS = {
  perro: [
    { left: 26, top: 73 },
    { left: 43, top: 82 },
    { left: 17, top: 85 },
    { left: 52, top: 69 },
    { left: 36, top: 68 }
  ],
  gato: [
    { left: 73, top: 73 },
    { left: 58, top: 82 },
    { left: 84, top: 84 },
    { left: 48, top: 69 },
    { left: 66, top: 68 }
  ]
};

// Variaciones suaves de color de pelaje y collar para distinguir a cada mascota
const PET_PALETTES = [
  { coat: '#FBBF24', ear: '#92400E', muzzle: '#FEF3C7', collar: '#DC1C24' },
  { coat: '#D97706', ear: '#78350F', muzzle: '#FDE68A', collar: '#2563EB' },
  { coat: '#94A3B8', ear: '#475569', muzzle: '#F1F5F9', collar: '#16A34A' },
  { coat: '#FB923C', ear: '#C2410C', muzzle: '#FFEDD5', collar: '#9333EA' },
  { coat: '#A16207', ear: '#451A03', muzzle: '#FEF3C7', collar: '#EA580C' }
];

// Estado global
let pets = loadPets();
let wizardState = {
  editingPetId: null,
  step: 1,
  species: null
};
let activeProfilePetId = null;
let deferredInstallPrompt = null;
let chatHistory = [];

// ==========================================================================
// INICIALIZACIÓN Y DETECCIÓN DE ENTORNO (WEB / ANDROID GOOGLE PLAY)
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
  detectPackagedEnvironment();
  initSplashScreen();
  registerServiceWorker();
  setupInstallPrompt();
  bindEvents();
  renderYard();
});

function detectPackagedEnvironment() {
  const isCapacitor = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const isAndroidTwa = document.referrer && document.referrer.startsWith('android-app://');
  const isAndroidWebView = /; wv\)/i.test(navigator.userAgent || '');
  const isStandalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;

  if (isCapacitor || isAndroidTwa || isAndroidWebView || isStandalone) {
    document.body.classList.add('is-native-app');
  }
}

function getGeminiApiEndpoint() {
  const host = (window.location.hostname || '').toLowerCase();
  if (host.endsWith('netlify.app')) {
    return '/.netlify/functions/gemini';
  }
  return `${PROD_NETLIFY_ORIGIN}/.netlify/functions/gemini`;
}

function getLocalIsoDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function initSplashScreen() {
  const splash = document.getElementById('splash-screen');
  const appShell = document.getElementById('app-shell');

  const enterApp = () => {
    if (splash.classList.contains('fade-out')) return;
    splash.classList.add('fade-out');
    appShell.classList.remove('hidden');
  };

  setTimeout(enterApp, 2350);
  splash.addEventListener('click', enterApp);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

function setupInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const nativeBox = document.getElementById('native-pwa-install-box');
    if (nativeBox) nativeBox.classList.remove('hidden');
  });
}

function loadPets() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function savePets() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(pets));
}

// ==========================================================================
// VINCULACIÓN DE EVENTOS
// ==========================================================================
function bindEvents() {
  // Botones añadir mascota
  document.getElementById('empty-add-pet-btn').addEventListener('click', () => openWizard());
  document.getElementById('header-add-pet-btn').addEventListener('click', () => openWizard());

  // Cerrar wizard
  document.getElementById('close-wizard-btn').addEventListener('click', closeWizard);

  // Paso 1: Selección de especie
  document.querySelectorAll('.species-card').forEach((card) => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.species-card').forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
      wizardState.species = card.dataset.species;
      document.getElementById('step1-next-btn').disabled = false;
    });
  });

  document.getElementById('step1-next-btn').addEventListener('click', () => {
    if (!wizardState.species) return;
    renderVaccineInputs(wizardState.species, getEditingPet()?.vaccines || {});
    goToWizardStep(2);
  });

  // Paso 2: Datos y vacunas
  document.getElementById('step2-back-btn').addEventListener('click', () => goToWizardStep(1));
  document.getElementById('step2-next-btn').addEventListener('click', () => {
    const breed = document.getElementById('pet-breed').value.trim();
    const ageVal = document.getElementById('pet-age-value').value.trim();
    const weight = document.getElementById('pet-weight').value.trim();

    if (!breed) {
      alert('Por favor, indica la raza de tu mascota (o escribe Mestizo).');
      document.getElementById('pet-breed').focus();
      return;
    }
    if (!ageVal || Number(ageVal) < 0) {
      alert('Por favor, indica la edad de tu mascota.');
      document.getElementById('pet-age-value').focus();
      return;
    }
    if (!weight || Number(weight) <= 0) {
      alert('Por favor, indica el peso aproximado en kg.');
      document.getElementById('pet-weight').focus();
      return;
    }

    renderStep3Avatar(wizardState.species);
    goToWizardStep(3);
  });

  // Paso 3: Nombre del peludo y finalizar
  document.getElementById('step3-back-btn').addEventListener('click', () => goToWizardStep(2));
  document.getElementById('step3-finish-btn').addEventListener('click', handleFinishWizard);
  document.getElementById('pet-name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleFinishWizard();
    }
  });

  // Perfil de mascota
  document.getElementById('close-profile-btn').addEventListener('click', closeProfileModal);
  document.getElementById('edit-pet-btn').addEventListener('click', () => {
    const pet = pets.find((p) => p.id === activeProfilePetId);
    if (!pet) return;
    closeProfileModal();
    openWizard(pet);
  });
  document.getElementById('delete-pet-btn').addEventListener('click', () => {
    const pet = pets.find((p) => p.id === activeProfilePetId);
    if (!pet) return;
    if (confirm(`¿Seguro que quieres quitar a ${pet.name} del jardín?`)) {
      pets = pets.filter((p) => p.id !== pet.id);
      savePets();
      closeProfileModal();
      renderYard();
    }
  });

  // Botones IA dentro de la ficha de la mascota
  document.getElementById('generate-meal-plan-btn').addEventListener('click', handleGenerateMealPlan);
  document.getElementById('generate-vaccine-plan-btn').addEventListener('click', handleGenerateVaccinePlan);

  // Chat con Emi IA
  document.getElementById('emi-fab').addEventListener('click', openChatDrawer);
  document.getElementById('close-chat-btn').addEventListener('click', closeChatDrawer);
  document.getElementById('clear-chat-btn').addEventListener('click', resetChatConversation);

  document.getElementById('toggle-api-settings-btn').addEventListener('click', () => {
    const panel = document.getElementById('api-key-panel');
    panel.classList.toggle('hidden');
    document.getElementById('custom-gemini-key').value =
      localStorage.getItem(LOCAL_API_KEY_STORAGE) || '';
  });

  document.getElementById('save-gemini-key-btn').addEventListener('click', () => {
    const val = document.getElementById('custom-gemini-key').value.trim();
    if (val) {
      localStorage.setItem(LOCAL_API_KEY_STORAGE, val);
    } else {
      localStorage.removeItem(LOCAL_API_KEY_STORAGE);
    }
    document.getElementById('api-key-panel').classList.add('hidden');
    appendChatMessage('bot', '✅ Configuración de clave API actualizada.');
  });

  document.querySelectorAll('.quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const prompt = chip.dataset.prompt;
      sendUserChatMessage(prompt);
    });
  });

  document.getElementById('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    sendUserChatMessage(text);
  });

  // Modal instalar app en escritorio
  document.getElementById('open-install-btn').addEventListener('click', () => {
    document.getElementById('install-modal').classList.remove('hidden');
  });
  document.getElementById('close-install-btn').addEventListener('click', () => {
    document.getElementById('install-modal').classList.add('hidden');
  });

  document.querySelectorAll('.install-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.install-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const os = tab.dataset.os;
      document.getElementById('install-guide-ios').classList.toggle('hidden', os !== 'ios');
      document.getElementById('install-guide-android').classList.toggle('hidden', os !== 'android');
    });
  });

  document.getElementById('trigger-native-install-btn').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById('native-pwa-install-box').classList.add('hidden');
  });

  // Modales legales (Política de Privacidad y Aviso Veterinario/IA)
  document.getElementById('open-privacy-modal-btn').addEventListener('click', () => {
    document.getElementById('privacy-modal').classList.remove('hidden');
  });
  document.getElementById('close-privacy-btn').addEventListener('click', () => {
    document.getElementById('privacy-modal').classList.add('hidden');
  });

  document.getElementById('open-disclaimer-modal-btn').addEventListener('click', () => {
    document.getElementById('disclaimer-modal').classList.remove('hidden');
  });
  document.getElementById('close-disclaimer-btn').addEventListener('click', () => {
    document.getElementById('disclaimer-modal').classList.add('hidden');
  });
}

// ==========================================================================
// RENDERIZADO DEL JARDÍN Y MASCOTAS ANIMADAS
// ==========================================================================
function renderYard() {
  const layer = document.getElementById('yard-pets-layer');
  const emptyOverlay = document.getElementById('empty-yard-overlay');
  const counterBadge = document.getElementById('pet-counter-badge');
  const headerAddBtn = document.getElementById('header-add-pet-btn');

  counterBadge.textContent = `${pets.length} / ${MAX_PETS} mascotas`;

  if (pets.length === 0) {
    emptyOverlay.classList.remove('hidden');
    headerAddBtn.classList.add('hidden');
    layer.innerHTML = '';
    renderGlobalVaccineBanner();
    return;
  }

  emptyOverlay.classList.add('hidden');
  headerAddBtn.classList.remove('hidden');

  if (pets.length >= MAX_PETS) {
    headerAddBtn.textContent = '🏡 Jardín completo (5/5)';
    headerAddBtn.disabled = true;
  } else {
    headerAddBtn.textContent = `+ Añadir mascota (${pets.length}/5)`;
    headerAddBtn.disabled = false;
  }

  layer.innerHTML = '';
  let dogIdx = 0;
  let catIdx = 0;

  pets.forEach((pet, globalIndex) => {
    const posList = YARD_POSITIONS[pet.species] || YARD_POSITIONS.perro;
    const speciesIdx = pet.species === 'perro' ? dogIdx++ : catIdx++;
    const coords = posList[speciesIdx % posList.length];
    const palette = PET_PALETTES[globalIndex % PET_PALETTES.length];
    const alerts = evaluatePetVaccines(pet).filter((v) => v.status === 'soon' || v.status === 'overdue');

    const slotBtn = document.createElement('button');
    slotBtn.type = 'button';
    slotBtn.className = 'yard-pet-slot';
    slotBtn.style.left = `${coords.left}%`;
    slotBtn.style.top = `${coords.top}%`;
    slotBtn.setAttribute('aria-label', `Ver ficha de ${pet.name}`);

    const blinkDelay = (globalIndex * 0.9).toFixed(1);
    const breatheDelay = (globalIndex * 0.5).toFixed(1);

    slotBtn.innerHTML = `
      <div class="yard-pet-figure" style="animation-delay: ${breatheDelay}s;">
        ${buildYardPetSVG(pet.species, palette, blinkDelay)}
      </div>
      <div class="yard-pet-collar-tag" style="border-color: ${palette.collar};">
        <span class="collar-medal-dot"></span>
        <span>${escapeHtml(pet.name)}</span>
        ${alerts.length > 0 ? '<span class="collar-alert-badge" title="Vacuna próxima">!</span>' : ''}
      </div>
    `;

    slotBtn.addEventListener('click', () => openPetProfile(pet.id));
    layer.appendChild(slotBtn);
  });

  renderGlobalVaccineBanner();
}

function buildYardPetSVG(species, palette, blinkDelay) {
  if (species === 'perro') {
    return `
      <svg viewBox="0 0 110 115" class="yard-pet-svg">
        <path d="M78 84 Q96 72 92 58" stroke="${palette.ear}" stroke-width="8" stroke-linecap="round" fill="none" />
        <ellipse cx="55" cy="82" rx="26" ry="24" fill="${palette.coat}" />
        <ellipse cx="55" cy="85" rx="14" ry="16" fill="${palette.muzzle}" />
        <rect x="39" y="92" width="11" height="16" rx="5.5" fill="${palette.coat}" stroke="${palette.ear}" stroke-width="1.2" />
        <rect x="60" y="92" width="11" height="16" rx="5.5" fill="${palette.coat}" stroke="${palette.ear}" stroke-width="1.2" />
        <path d="M35 63 Q55 71 75 63" stroke="${palette.collar}" stroke-width="6.5" stroke-linecap="round" fill="none" />
        <circle cx="55" cy="69" r="4.5" fill="#FACC15" stroke="#B45309" stroke-width="1.2" />
        <path d="M31 33 C17 36, 14 55, 22 64 C27 69, 34 62, 35 50 Z" fill="${palette.ear}" />
        <path d="M79 33 C93 36, 96 55, 88 64 C83 69, 76 62, 75 50 Z" fill="${palette.ear}" />
        <rect x="29" y="20" width="52" height="46" rx="22" fill="${palette.coat}" />
        <ellipse cx="55" cy="50" rx="16" ry="12" fill="${palette.muzzle}" />
        <g class="yard-pet-eyes" style="animation-delay: ${blinkDelay}s;">
          <circle cx="43" cy="39" r="4.2" fill="#0F172A" />
          <circle cx="44.4" cy="37.6" r="1.4" fill="#FFFFFF" />
          <circle cx="67" cy="39" r="4.2" fill="#0F172A" />
          <circle cx="68.4" cy="37.6" r="1.4" fill="#FFFFFF" />
        </g>
        <ellipse cx="55" cy="47" rx="5.2" ry="3.8" fill="#0F172A" />
        <path d="M47 54 Q55 60 63 54" stroke="#0F172A" stroke-width="2.2" stroke-linecap="round" fill="none" />
      </svg>
    `;
  }

  return `
    <svg viewBox="0 0 110 115" class="yard-pet-svg">
      <path d="M76 88 Q98 84 95 62 Q93 52 86 55" stroke="${palette.ear}" stroke-width="7" stroke-linecap="round" fill="none" />
      <ellipse cx="55" cy="83" rx="23" ry="23" fill="${palette.coat}" />
      <ellipse cx="55" cy="86" rx="12" ry="15" fill="${palette.muzzle}" />
      <rect x="41" y="93" width="10" height="15" rx="5" fill="${palette.muzzle}" stroke="${palette.ear}" stroke-width="1.2" />
      <rect x="59" y="93" width="10" height="15" rx="5" fill="${palette.muzzle}" stroke="${palette.ear}" stroke-width="1.2" />
      <path d="M37 63 Q55 70 73 63" stroke="${palette.collar}" stroke-width="6" stroke-linecap="round" fill="none" />
      <circle cx="55" cy="68" r="4.5" fill="#FACC15" stroke="#B45309" stroke-width="1.2" />
      <polygon points="31,16 47,32 30,44" fill="${palette.ear}" />
      <polygon points="34,22 44,32 34,40" fill="#FDBA74" />
      <polygon points="79,16 63,32 80,44" fill="${palette.ear}" />
      <polygon points="76,22 66,32 76,40" fill="#FDBA74" />
      <ellipse cx="55" cy="44" rx="27" ry="23" fill="${palette.coat}" />
      <g class="yard-pet-eyes" style="animation-delay: ${blinkDelay}s;">
        <ellipse cx="43" cy="42" rx="4.4" ry="5" fill="#10B981" />
        <ellipse cx="43" cy="42" rx="1.8" ry="3.8" fill="#0F172A" />
        <circle cx="44.2" cy="40" r="1.3" fill="#FFFFFF" />
        <ellipse cx="67" cy="42" rx="4.4" ry="5" fill="#10B981" />
        <ellipse cx="67" cy="42" rx="1.8" ry="3.8" fill="#0F172A" />
        <circle cx="68.2" cy="40" r="1.3" fill="#FFFFFF" />
      </g>
      <polygon points="52,48 58,48 55,52" fill="#FB7185" />
      <path d="M49 54 Q52 57 55 53 Q58 57 61 54" stroke="#0F172A" stroke-width="2" stroke-linecap="round" fill="none" />
      <g stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round">
        <line x1="22" y1="46" x2="36" y2="48" />
        <line x1="22" y1="52" x2="36" y2="51" />
        <line x1="74" y1="48" x2="88" y2="46" />
        <line x1="74" y1="51" x2="88" y2="52" />
      </g>
    </svg>
  `;
}

// ==========================================================================
// ASISTENTE DE AÑADIR / EDITAR MASCOTA (WIZARD 3 PASOS)
// ==========================================================================
function getEditingPet() {
  if (!wizardState.editingPetId) return null;
  return pets.find((p) => p.id === wizardState.editingPetId) || null;
}

function openWizard(petToEdit = null) {
  if (!petToEdit && pets.length >= MAX_PETS) {
    alert('Ya has alcanzado el máximo de 5 mascotas en tu jardín.');
    return;
  }

  wizardState = {
    editingPetId: petToEdit ? petToEdit.id : null,
    step: 1,
    species: petToEdit ? petToEdit.species : null
  };

  document.querySelectorAll('.species-card').forEach((card) => {
    card.classList.toggle('selected', petToEdit && card.dataset.species === petToEdit.species);
  });
  document.getElementById('step1-next-btn').disabled = !wizardState.species;

  document.getElementById('pet-breed').value = petToEdit ? petToEdit.breed : '';
  document.getElementById('pet-age-value').value = petToEdit ? petToEdit.ageValue : '';
  document.getElementById('pet-age-unit').value = petToEdit ? petToEdit.ageUnit : 'años';
  document.getElementById('pet-weight').value = petToEdit ? petToEdit.weight : '';
  document.getElementById('pet-health').value = petToEdit ? petToEdit.healthNotes : '';
  document.getElementById('pet-name-input').value = petToEdit ? petToEdit.name : '';

  goToWizardStep(1);
  document.getElementById('wizard-modal').classList.remove('hidden');
}

function closeWizard() {
  document.getElementById('wizard-modal').classList.add('hidden');
}

function goToWizardStep(stepNum) {
  wizardState.step = stepNum;
  [1, 2, 3].forEach((n) => {
    document.getElementById(`wizard-step-${n}`).classList.toggle('hidden', n !== stepNum);
  });

  const dots = document.querySelectorAll('#wizard-steps-dots .step-dot');
  dots.forEach((dot, idx) => {
    dot.classList.toggle('active', idx + 1 === stepNum);
  });
}

function renderVaccineInputs(species, existingVaccines = {}) {
  const container = document.getElementById('dynamic-vaccines-inputs');
  const catalog = VACCINE_CATALOG[species] || [];
  const maxLocalDate = getLocalIsoDate();

  document.getElementById('step2-species-hint').textContent =
    species === 'perro'
      ? 'Datos y calendario de vacunación canina'
      : 'Datos y calendario de vacunación felina';

  container.innerHTML = catalog
    .map(
      (vac) => `
      <div class="vaccine-input-item">
        <div class="vaccine-item-top">
          <span class="vaccine-item-name">${vac.name}</span>
          <span class="vaccine-item-freq">${vac.frequencyLabel}</span>
        </div>
        <input
          type="date"
          data-vaccine-key="${vac.key}"
          value="${existingVaccines[vac.key] || ''}"
          max="${maxLocalDate}"
        />
      </div>
    `
    )
    .join('');
}

function renderStep3Avatar(species) {
  const preview = document.getElementById('step3-avatar-preview');
  const sourceSvg =
    species === 'perro'
      ? document.querySelector('#select-dog-card .species-face').cloneNode(true)
      : document.querySelector('#select-cat-card .species-face').cloneNode(true);
  sourceSvg.style.position = 'static';
  sourceSvg.style.opacity = '1';
  sourceSvg.style.transform = 'none';
  preview.innerHTML = '';
  preview.appendChild(sourceSvg);
}

function recordVaccineHistory(petObj, key, dateStr) {
  if (!dateStr) return;
  petObj.vaccineHistory = petObj.vaccineHistory || {};
  const list = Array.isArray(petObj.vaccineHistory[key]) ? petObj.vaccineHistory[key] : [];
  if (!list.includes(dateStr)) {
    list.push(dateStr);
    list.sort();
  }
  petObj.vaccineHistory[key] = list;
}

function handleFinishWizard() {
  const name = document.getElementById('pet-name-input').value.trim();
  if (!name) {
    alert('¡No olvides escribir el nombre de tu peludo!');
    document.getElementById('pet-name-input').focus();
    return;
  }

  const breed = document.getElementById('pet-breed').value.trim();
  const ageValue = document.getElementById('pet-age-value').value.trim();
  const ageUnit = document.getElementById('pet-age-unit').value;
  const weight = document.getElementById('pet-weight').value.trim();
  const healthNotes = document.getElementById('pet-health').value.trim() || 'Ninguna';

  const vaccines = {};
  document.querySelectorAll('#dynamic-vaccines-inputs input[type="date"]').forEach((inp) => {
    vaccines[inp.dataset.vaccineKey] = inp.value || '';
  });

  if (wizardState.editingPetId) {
    const idx = pets.findIndex((p) => p.id === wizardState.editingPetId);
    if (idx !== -1) {
      const updated = {
        ...pets[idx],
        species: wizardState.species,
        name,
        breed,
        ageValue,
        ageUnit,
        weight,
        healthNotes,
        vaccines
      };
      Object.entries(vaccines).forEach(([k, v]) => recordVaccineHistory(updated, k, v));
      pets[idx] = updated;
    }
  } else {
    const newPet = {
      id: 'pet_' + Date.now(),
      species: wizardState.species,
      name,
      breed,
      ageValue,
      ageUnit,
      weight,
      healthNotes,
      vaccines,
      vaccineHistory: {},
      mealPlanHtml: '',
      vaccinePlanHtml: ''
    };
    Object.entries(vaccines).forEach(([k, v]) => recordVaccineHistory(newPet, k, v));
    pets.push(newPet);
  }

  savePets();
  closeWizard();
  renderYard();
}

// ==========================================================================
// EVALUACIÓN DE VACUNAS Y RECORDATORIOS
// ==========================================================================
function addMonthsToDateStr(dateStr, months) {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setMonth(d.getMonth() + months);
  return d;
}

function formatDateEs(dateObj) {
  if (!dateObj || isNaN(dateObj.getTime())) return 'Sin fecha';
  return dateObj.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function evaluatePetVaccines(pet) {
  const catalog = VACCINE_CATALOG[pet.species] || [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return catalog.map((vac) => {
    const lastStr = pet.vaccines?.[vac.key] || '';
    const historyList = pet.vaccineHistory?.[vac.key] || (lastStr ? [lastStr] : []);
    if (!lastStr) {
      return {
        ...vac,
        lastDateStr: '',
        historyCount: historyList.length,
        nextDate: null,
        daysRemaining: null,
        status: 'none',
        statusLabel: 'Sin registrar'
      };
    }

    const nextDate = addMonthsToDateStr(lastStr, vac.intervalMonths);
    const diffMs = nextDate.getTime() - today.getTime();
    const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    let status = 'ok';
    let statusLabel = 'Al día';

    if (daysRemaining < 0) {
      status = 'overdue';
      statusLabel = `Vencida hace ${Math.abs(daysRemaining)} d`;
    } else if (daysRemaining <= 30) {
      status = 'soon';
      statusLabel = `Renovar en ${daysRemaining} d`;
    }

    return {
      ...vac,
      lastDateStr: lastStr,
      historyCount: historyList.length,
      nextDate,
      daysRemaining,
      status,
      statusLabel
    };
  });
}

function renderGlobalVaccineBanner() {
  const banner = document.getElementById('global-vaccine-alert');
  const dueMessages = [];

  pets.forEach((pet) => {
    const evals = evaluatePetVaccines(pet);
    evals.forEach((v) => {
      if (v.status === 'overdue') {
        dueMessages.push(`<strong>${escapeHtml(pet.name)}</strong>: ${v.name} vencida`);
      } else if (v.status === 'soon') {
        dueMessages.push(`<strong>${escapeHtml(pet.name)}</strong>: ${v.name} en ${v.daysRemaining} días`);
      }
    });
  });

  if (dueMessages.length === 0) {
    banner.classList.add('hidden');
    return;
  }

  banner.innerHTML = `
    <span>🔔 <strong>Recordatorio de vacunas:</strong> ${dueMessages.join(' · ')}</span>
  `;
  banner.classList.remove('hidden');
}

// ==========================================================================
// FICHA DE LA MASCOTA (DIETA IA + CARTILLA DE VACUNACIÓN IA)
// ==========================================================================
function openPetProfile(petId) {
  const pet = pets.find((p) => p.id === petId);
  if (!pet) return;

  activeProfilePetId = petId;

  document.getElementById('profile-species-tag').textContent =
    pet.species === 'perro' ? '🐶 Perro' : '🐱 Gato';
  document.getElementById('profile-pet-name').textContent = pet.name;
  document.getElementById('profile-breed-line').textContent = pet.breed;
  document.getElementById('profile-age-val').textContent = `${pet.ageValue} ${pet.ageUnit}`;
  document.getElementById('profile-weight-val').textContent = `${pet.weight} kg`;
  document.getElementById('profile-health-val').textContent = pet.healthNotes || 'Ninguna';

  const avatarBox = document.getElementById('profile-avatar-box');
  const petIndex = pets.findIndex((p) => p.id === pet.id);
  const palette = PET_PALETTES[Math.max(0, petIndex) % PET_PALETTES.length];
  avatarBox.innerHTML = buildYardPetSVG(pet.species, palette, '0.2');

  const mealResult = document.getElementById('meal-plan-result');
  const mealBtn = document.getElementById('generate-meal-plan-btn');
  if (pet.mealPlanHtml) {
    mealResult.innerHTML = pet.mealPlanHtml;
    mealResult.classList.remove('hidden');
    mealBtn.textContent = '🔄 Regenerar planning de alimentación';
  } else {
    mealResult.classList.add('hidden');
    mealBtn.textContent = '✨ Crear planning de alimentación';
  }

  renderProfileVaccines(pet);

  const vaccineResult = document.getElementById('vaccine-plan-result');
  if (pet.vaccinePlanHtml) {
    vaccineResult.innerHTML = pet.vaccinePlanHtml;
    vaccineResult.classList.remove('hidden');
  } else {
    vaccineResult.classList.add('hidden');
  }

  document.getElementById('pet-profile-modal').classList.remove('hidden');
}

function closeProfileModal() {
  document.getElementById('pet-profile-modal').classList.add('hidden');
  activeProfilePetId = null;
}

function renderProfileVaccines(pet) {
  const alertsBox = document.getElementById('profile-vaccine-alerts');
  const listBox = document.getElementById('profile-vaccines-list');
  const evaluated = evaluatePetVaccines(pet);

  const urgent = evaluated.filter((v) => v.status === 'soon' || v.status === 'overdue');
  if (urgent.length > 0) {
    alertsBox.innerHTML = `
      🔔 <strong>¡Atención! Toca revisar vacunación:</strong><br />
      ${urgent
        .map((u) => `• <strong>${u.name}</strong> (${u.statusLabel}) — Próxima fecha: ${formatDateEs(u.nextDate)}`)
        .join('<br />')}
    `;
    alertsBox.classList.remove('hidden');
  } else {
    alertsBox.classList.add('hidden');
  }

  listBox.innerHTML = evaluated
    .map(
      (v) => `
      <div class="vaccine-record-card">
        <div class="vaccine-record-row">
          <span class="vaccine-record-title">${v.name}</span>
          <span class="vaccine-status-pill status-${v.status}">${v.statusLabel}</span>
        </div>
        <div class="vaccine-record-meta">
          <span>
            Última: <strong>${v.lastDateStr ? formatDateEs(new Date(v.lastDateStr + 'T00:00:00')) : 'No registrada'}</strong>
            ${v.nextDate ? ` · Próxima: <strong>${formatDateEs(v.nextDate)}</strong>` : ''}
            ${v.historyCount > 1 ? ` · (${v.historyCount} dosis)` : ''}
          </span>
          <button type="button" class="mark-today-btn" data-mark-vac="${v.key}">
            ✓ Puesta hoy
          </button>
        </div>
      </div>
    `
    )
    .join('');

  listBox.querySelectorAll('[data-mark-vac]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.markVac;
      const todayLocalStr = getLocalIsoDate();
      pet.vaccines = pet.vaccines || {};
      pet.vaccines[key] = todayLocalStr;
      recordVaccineHistory(pet, key, todayLocalStr);
      savePets();
      renderProfileVaccines(pet);
      renderYard();
    });
  });
}

// ==========================================================================
// INTEGRACIÓN CON GEMINI API (NETLIFY PROD + ANDROID CAPACITOR/TWA)
// ==========================================================================
async function callGeminiAI(prompt, systemInstruction, history = []) {
  const endpoint = getGeminiApiEndpoint();

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, systemInstruction, history })
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.reply) {
      return data.reply;
    }
    if (data && data.message && data.error !== 'MISSING_API_KEY') {
      throw new Error(data.message);
    }
  } catch (err) {
    // Si hay clave local configurada en desarrollo, se prueba como respaldo
    const hasLocalKey = Boolean((localStorage.getItem(LOCAL_API_KEY_STORAGE) || '').trim());
    if (!hasLocalKey) {
      throw new Error(
        err && err.message && !err.message.includes('Failed to fetch')
          ? err.message
          : 'No se pudo conectar con Emi IA en este momento. Comprueba tu conexión a Internet.'
      );
    }
  }

  // Fallback opcional solo para pruebas locales con clave propia
  const localKey = (localStorage.getItem(LOCAL_API_KEY_STORAGE) || '').trim();
  if (localKey) {
    const models = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'];
    let lastErr = 'Error al consultar Gemini API.';
    const contents = [
      ...history.map((turn) => ({
        role: turn.role === 'model' ? 'model' : 'user',
        parts: [{ text: turn.text }]
      })),
      { role: 'user', parts: [{ text: prompt }] }
    ];

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        localKey
      )}`;
      const directRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
        })
      });

      const directData = await directRes.json();
      if (directRes.ok) {
        return directData?.candidates?.[0]?.content?.parts?.[0]?.text || 'Sin respuesta.';
      }
      lastErr = directData?.error?.message || lastErr;
      if (directRes.status !== 404) break;
    }
    throw new Error(lastErr);
  }

  throw new Error('No se pudo conectar con Emi IA. Inténtalo de nuevo en unos segundos.');
}

async function handleGenerateMealPlan() {
  const pet = pets.find((p) => p.id === activeProfilePetId);
  if (!pet) return;

  const btn = document.getElementById('generate-meal-plan-btn');
  const box = document.getElementById('meal-plan-result');

  btn.disabled = true;
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="ai-loading-box">
      <span class="spinner-dot"></span>
      <span>Emi está diseñando el menú semanal, lista de la compra y recetas para ${escapeHtml(pet.name)}...</span>
    </div>
  `;

  const prompt = `
Crea un planning de alimentación semanal completo (Lunes a Domingo) para esta mascota:
- Nombre: ${pet.name}
- Especie: ${pet.species}
- Raza: ${pet.breed}
- Edad: ${pet.ageValue} ${pet.ageUnit}
- Peso: ${pet.weight} kg
- Enfermedades, alergias o intolerancias: ${pet.healthNotes || 'Ninguna'}

Organiza la respuesta exactamente en estas 3 secciones claras en español:
1. 📅 Planning Semanal (Lunes a Domingo) con cantidades aproximadas según su peso (${pet.weight} kg).
2. 🛒 Lista de la compra semanal (ingredientes seguros y libres de sus alergias/intolerancias).
3. 🍲 2 Recetas caseras saludables paso a paso adaptadas a ${pet.name}.
  `.trim();

  const systemInstruction =
    'Eres Emi, nutricionista veterinario IA de MyPets (DailyApps Studio). Genera planes seguros, equilibrados y estrictamente libres de cualquier ingrediente al que la mascota tenga alergia o intolerancia.';

  try {
    const rawReply = await callGeminiAI(prompt, systemInstruction);
    const formatted = formatMarkdownToHtml(rawReply);
    pet.mealPlanHtml = formatted;
    savePets();
    box.innerHTML = formatted;
    btn.textContent = '🔄 Regenerar planning de alimentación';
  } catch (err) {
    box.innerHTML = `<p style="color:#b91c1c; font-weight:700;">⚠️ ${escapeHtml(err.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}

async function handleGenerateVaccinePlan() {
  const pet = pets.find((p) => p.id === activeProfilePetId);
  if (!pet) return;

  const btn = document.getElementById('generate-vaccine-plan-btn');
  const box = document.getElementById('vaccine-plan-result');

  btn.disabled = true;
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="ai-loading-box">
      <span class="spinner-dot"></span>
      <span>Emi IA está calculando la cartilla y calendario de vacunación de ${escapeHtml(pet.name)}...</span>
    </div>
  `;

  const evals = evaluatePetVaccines(pet)
    .map(
      (v) =>
        `- ${v.name} (${v.frequencyLabel}): última dosis = ${v.lastDateStr || 'No registrada'}, próxima estimada = ${
          v.nextDate ? formatDateEs(v.nextDate) : 'Pendiente'
        } (${v.statusLabel})`
    )
    .join('\n');

  const prompt = `
Genera un planning personalizado de vacunación y prevención veterinaria para:
- Nombre: ${pet.name}
- Especie: ${pet.species}
- Raza: ${pet.breed}
- Edad: ${pet.ageValue} ${pet.ageUnit}
- Peso: ${pet.weight} kg
- Enfermedades/alergias: ${pet.healthNotes || 'Ninguna'}
- Estado actual de sus vacunas:
${evals}

Incluye:
1. 🔔 Prioridades y recordatorios próximos (qué vacuna toca renovar antes y cuándo).
2. 📋 Explicación clara de cada vacuna según su pauta (anual, trienal, legislación de rabia o refuerzos).
3. 🛡️ Recomendaciones preventivas adicionales según su edad y raza.
  `.trim();

  const systemInstruction =
    'Eres Emi, asistente veterinario IA de MyPets (DailyApps Studio). Elabora calendarios de vacunación claros, rigurosos y fáciles de seguir para dueños de mascotas.';

  try {
    const rawReply = await callGeminiAI(prompt, systemInstruction);
    const formatted = formatMarkdownToHtml(rawReply);
    pet.vaccinePlanHtml = formatted;
    savePets();
    box.innerHTML = formatted;
  } catch (err) {
    box.innerHTML = `<p style="color:#b91c1c; font-weight:700;">⚠️ ${escapeHtml(err.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}

// ==========================================================================
// CHAT CON EMI IA (CON MEMORIA DE CONVERSACIÓN)
// ==========================================================================
function openChatDrawer() {
  document.getElementById('emi-chat-modal').classList.remove('hidden');
  setTimeout(() => document.getElementById('chat-input').focus(), 150);
}

function closeChatDrawer() {
  document.getElementById('emi-chat-modal').classList.add('hidden');
}

function resetChatConversation() {
  chatHistory = [];
  const list = document.getElementById('chat-messages');
  list.innerHTML = `
    <div class="chat-msg bot">
      <div class="msg-bubble">
        ¡Conversación reiniciada! 🐾 ¿En qué puedo ayudarte hoy con tus peludos?
      </div>
    </div>
  `;
}

function buildPetsContextSummary() {
  if (pets.length === 0) {
    return 'El usuario aún no ha añadido mascotas a su jardín de MyPets.';
  }
  return pets
    .map((p) => {
      const vacs = evaluatePetVaccines(p)
        .map((v) => `${v.name}: ${v.statusLabel}`)
        .join(', ');
      return `• ${p.name} (${p.species}, raza ${p.breed}, ${p.ageValue} ${p.ageUnit}, ${p.weight} kg, salud/alergias: ${p.healthNotes}, vacunas: [${vacs}])`;
    })
    .join('\n');
}

async function sendUserChatMessage(userText) {
  appendChatMessage('user', escapeHtml(userText));

  const sendBtn = document.getElementById('chat-send-btn');
  sendBtn.disabled = true;

  const loadingBubble = appendChatMessage(
    'bot',
    '<div class="ai-loading-box"><span class="spinner-dot"></span><span>Emi está escribiendo...</span></div>'
  );

  const systemInstruction = `
Eres Emi, el simpático robot asistente de la aplicación MyPets creada por DailyApps Studio.
Responde siempre en español cercano, empático y útil.
Mascotas registradas actualmente en el jardín del usuario:
${buildPetsContextSummary()}
  `.trim();

  const historySnapshot = chatHistory.slice(-8);

  try {
    const reply = await callGeminiAI(userText, systemInstruction, historySnapshot);
    chatHistory.push({ role: 'user', text: userText });
    chatHistory.push({ role: 'model', text: reply });
    if (chatHistory.length > 12) {
      chatHistory = chatHistory.slice(-12);
    }
    loadingBubble.innerHTML = formatMarkdownToHtml(reply);
  } catch (err) {
    loadingBubble.innerHTML = `<span style="color:#b91c1c; font-weight:700;">⚠️ ${escapeHtml(err.message)}</span>`;
  } finally {
    sendBtn.disabled = false;
    scrollChatToBottom();
  }
}

function appendChatMessage(sender, htmlContent) {
  const list = document.getElementById('chat-messages');
  const row = document.createElement('div');
  row.className = `chat-msg ${sender}`;
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.innerHTML = htmlContent;
  row.appendChild(bubble);
  list.appendChild(row);
  scrollChatToBottom();
  return bubble;
}

function scrollChatToBottom() {
  const list = document.getElementById('chat-messages');
  list.scrollTop = list.scrollHeight;
}

// ==========================================================================
// UTILIDADES DE FORMATO SEGURO
// ==========================================================================
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMarkdownToHtml(mdText) {
  const safe = escapeHtml(mdText);
  const lines = safe.split('\n');
  let html = '';
  let inList = false;

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      return;
    }

    const formattedLine = line
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');

    if (formattedLine.startsWith('### ') || formattedLine.startsWith('## ') || formattedLine.startsWith('# ')) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      html += `<h4>${formattedLine.replace(/^#+\s*/, '')}</h4>`;
    } else if (/^[-*•]\s+/.test(formattedLine)) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      html += `<li>${formattedLine.replace(/^[-*•]\s+/, '')}</li>`;
    } else if (/^\d+\.\s+/.test(formattedLine)) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      html += `<p><strong>${formattedLine}</strong></p>`;
    } else {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      html += `<p>${formattedLine}</p>`;
    }
  });

  if (inList) {
    html += '</ul>';
  }

  return html;
}
