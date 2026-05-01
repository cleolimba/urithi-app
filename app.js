/* URITHI — App mobile (sans framework)
   + IA intelligente + décision + exploration + simulation
   + Mode équipe (sync onglets) + notes
   + Business Premium IA (gating)
*/

const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));

/* =======================
   1) IA + Base de connaissances + Mémoire
======================= */
const KNOWLEDGE_DB = [
  { key: "poterie", label: "Poterie", era: "Antiquité / civilisation ancienne", risk: "Moyen" },
  { key: "os", label: "Os", era: "Préhistoire / période funéraire", risk: "Élevé" },
  { key: "metal", label: "Métal", era: "Antiquité / âge des métaux", risk: "Faible" },
  { key: "pierre", label: "Pierre taillée", era: "Préhistoire / outillage", risk: "Faible" }
];

const AI_MEMORY_KEY = "urithi_ai_memory";
const aiMemory = JSON.parse(localStorage.getItem(AI_MEMORY_KEY) || "{}");
["poterie","os","metal","pierre"].forEach(k => { if (aiMemory[k] == null) aiMemory[k] = 1.0; });
const saveAiMemory = () => localStorage.setItem(AI_MEMORY_KEY, JSON.stringify(aiMemory));

function aiClassify(finding){
  const depth = parseFloat(String(finding.depth).replace(" m","")) || 2.0;
  const frag = finding.fragility || "Moyen";
  const zone = finding.zone || "";

  let scores = { poterie: 0.25, os: 0.25, metal: 0.25, pierre: 0.25 };

  // règles
  if (finding.type === "Métal") scores.metal += 0.45;
  if (finding.type === "Os") scores.os += 0.45;
  if (finding.type === "Pierre") scores.pierre += 0.35;
  if (finding.type === "Poterie") scores.poterie += 0.45;

  if (depth >= 2.5) scores.poterie += 0.15, scores.pierre += 0.10;
  if (depth <= 1.5) scores.os += 0.18;
  if (frag === "Élevé") scores.os += 0.20, scores.poterie += 0.10;
  if (zone.includes("Temple")) scores.poterie += 0.12, scores.metal += 0.08;

  // mémoire (apprentissage)
  Object.keys(scores).forEach(k => scores[k] *= aiMemory[k]);

  const entries = Object.entries(scores).sort((a,b)=>b[1]-a[1]);
  const [bestKey, bestScore] = entries[0];
  const sum = entries.reduce((s,[,v])=>s+v,0) || 1;
  const confidence = Math.round((bestScore / sum) * 100);

  const match = KNOWLEDGE_DB.find(x => x.key === bestKey);
  return {
    key: bestKey,
    label: match?.label ?? "Objet inconnu",
    era: match?.era ?? "Époque indéterminée",
    confidence,
    compare: match ? `Correspondance DB : ${match.label}` : "Aucune correspondance DB"
  };
}

function aiFeedback(correctKey){
  if (!aiMemory[correctKey]) aiMemory[correctKey] = 1.0;
  aiMemory[correctKey] = Math.min(2.5, aiMemory[correctKey] + 0.06);
  saveAiMemory();
}

/* =======================
   2) Décision + Simulation + Exploration intelligente
======================= */
function decisionEngine(finding){
  const depth = parseFloat(String(finding.depth).replace(" m","")) || 2.0;
  const frag = finding.fragility || "Moyen";
  const zone = finding.zone || "";
  const key = finding.ai?.key || "pierre";

  let casse = (frag === "Élevé") ? "⚠️ Danger élevé" : (frag === "Moyen" ? "⚠️ Danger moyen" : "✅ Danger faible");

  let action = "✅ Creuser recommandé";
  if (frag === "Élevé" && depth > 2.5) action = "⚠️ Creuser avec protocole délicat";
  if (zone.includes("Zone C") && key === "os") action = "🛑 Zone à éviter (risque / contamination)";
  if (depth > 4.0) action = "🛑 Éviter : profondeur trop élevée";

  return { casse, action };
}

function simulateDig(finding){
  const depth = parseFloat(String(finding.depth).replace(" m","")) || 2.0;
  const frag = finding.fragility || "Moyen";

  let success = 0.78;
  if (frag === "Élevé") success -= 0.25;
  if (frag === "Moyen") success -= 0.10;
  if (depth > 3.5) success -= 0.15;

  success = Math.max(0.05, Math.min(0.95, success));
  const risk = success < 0.45 ? "🛑 Risque élevé" : success < 0.65 ? "⚠️ Risque moyen" : "✅ Risque faible";

  return { success: Math.round(success * 100), risk };
}

function explorationSuggestions(history){
  const zones = { "Zone A — Temple":0, "Zone B — Tranchée":0, "Zone C — Plateau":0 };
  history.forEach(h => { if (zones[h.zone] != null) zones[h.zone] += 1; });

  // bonus pour objets “riches”
  history.forEach(h => {
    if ((h.type === "Métal" || h.type === "Poterie") && zones[h.zone] != null) zones[h.zone] += 0.5;
  });

  const sorted = Object.entries(zones).sort((a,b)=>b[1]-a[1]);
  const best = sorted[0]?.[0] || "—";
  const worst = sorted[2]?.[0] || "—";
  return {
    best: `🌍 ${best} : forte probabilité de découverte`,
    worst: `🔻 ${worst} : zone moins prioritaire`
  };
}

/* =======================
   3) Mode équipe (Sync onglets)
   BroadcastChannel = sync temps réel entre onglets/fenêtres même site [1](https://github.com/maurya-sachin/Frontend-Master-Prep-Series/blob/main/13-pwa/caching-01-strategies.md)[2](https://blog.angular-university.io/angular-service-worker/)
======================= */
const bc = ("BroadcastChannel" in window) ? new BroadcastChannel("urithi-sync") : null;

function broadcast(type, payload){
  bc?.postMessage({ type, payload });
}

bc && (bc.onmessage = (event) => {
  const { type, payload } = event.data || {};
  if (type === "history:add"){
    if (!state.history.some(h => h.id === payload.id)){
      state.history.unshift(payload);
      saveHistory();
      renderAll();
      toast("🔄 Sync équipe : nouvelle découverte reçue");
    }
  }
  if (type === "note:set"){
    const obj = state.history.find(h => h.id === payload.id);
    if (obj){
      obj.note = payload.note;
      saveHistory();
      renderAll();
      toast("👥 Sync équipe : note mise à jour");
    }
  }
});

/* =======================
   4) App State
======================= */
const state = {
  connected: true,
  scanning: false,
  scanProgress: 0,
  selectedId: null,
  plan: "sub",
  premiumIA: localStorage.getItem("urithi_premium_ia") === "1",
  profile: {
    name: localStorage.getItem("urithi_name") || "",
    email: localStorage.getItem("urithi_email") || ""
  },
  history: loadHistory()
};

function loadHistory(){
  try{
    const raw = localStorage.getItem("urithi_history");
    return raw ? JSON.parse(raw) : [];
  }catch{
    return [];
  }
}
function saveHistory(){
  localStorage.setItem("urithi_history", JSON.stringify(state.history));
}

function toast(msg){
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._id);
  toast._id = setTimeout(()=> t.classList.remove("show"), 2200);
}

/* ---------- Navigation ---------- */
function go(screen){
  $$(".screen").forEach(sc => sc.classList.toggle("active", sc.dataset.screen === screen));
  $$(".tab").forEach(tb => tb.classList.toggle("active", tb.dataset.nav === screen));
  renderAll();
}

function wireNavigation(){
  $$(".tab").forEach(btn => btn.addEventListener("click", ()=> go(btn.dataset.nav)));
  $$("[data-nav]").forEach(btn => btn.addEventListener("click", ()=> go(btn.dataset.nav)));
}

/* ---------- Helpers ---------- */
function rand(min, max){ return Math.random()*(max-min)+min; }
function pick(arr){ return arr[Math.floor(Math.random()*arr.length)]; }
function nowLabel(){
  const d = new Date();
  const dd = String(d.getDate()).padStart(2,"0");
  const mm = String(d.getMonth()+1).padStart(2,"0");
  const yy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2,"0");
  const mi = String(d.getMinutes()).padStart(2,"0");
  return `${dd}/${mm}/${yy} ${hh}:${mi}`;
}

/* ---------- Findings ---------- */
function makeFinding(){
  const types = [
    {type:"Métal", icon:"🧲"},
    {type:"Os", icon:"🦴"},
    {type:"Pierre", icon:"🗿"},
    {type:"Poterie", icon:"🏺"}
  ];

  const t = pick(types);
  const depth = (Math.round(rand(0.5, 4.5)*2)/2).toFixed(1);
  const frag = pick(["Faible","Moyen","Élevé"]);
  const zone = $("#zone") ? $("#zone").value : "Zone B — Tranchée";

  let x = rand(60, 260), y = rand(60, 200);
  if(zone.includes("A")) { x = rand(60, 160); y = rand(60, 160); }
  if(zone.includes("B")) { x = rand(110, 220); y = rand(90, 210); }
  if(zone.includes("C")) { x = rand(160, 270); y = rand(60, 170); }

  const id = `f_${Date.now()}_${Math.floor(Math.random()*1000)}`;
  const f = {
    id,
    date: nowLabel(),
    type: t.type,
    icon: t.icon,
    depth: `${depth} m`,
    fragility: frag,
    x: Math.round(x),
    y: Math.round(y),
    zone,
    note: ""
  };

  // IA + décision + simulation
  f.ai = aiClassify(f);
  f.decision = decisionEngine(f);
  f.sim = simulateDig(f);

  // suggestion (simple) -> devient “pro” si premiumIA
  f.suggestion = suggestionFor(f);

  return f;
}

function suggestionFor(f){
  if (!f.ai) return "Analyse en attente…";
  if (!state.premiumIA){
    return `Objet détecté : ${f.ai.label} probable (mode gratuit).`;
  }
  return `Objet détecté : ${f.ai.label} probable — ${f.ai.era} — confiance ${f.ai.confidence}%`;
}

/* ---------- Scan ---------- */
let scanTimer = null;

function startScan(){
  if(state.scanning) return;
  state.scanning = true;
  state.scanProgress = 0;
  toast("Scan démarré.");
  updateLive("Scan en cours", "Balayage du terrain…");

  scanTimer = setInterval(()=>{
    state.scanProgress = Math.min(100, state.scanProgress + Math.floor(rand(6, 14)));

    if([30, 60, 90].some(p => state.scanProgress >= p && !state.history.some(h=>h._p===p))){
      const f = makeFinding();
      f._p = [30,60,90].find(p=>state.scanProgress>=p) || null;
      state.history.unshift(f);
      state.selectedId = f.id;
      saveHistory();

      // sync équipe (onglets)
      broadcast("history:add", f);

      toast(`Objet détecté : ${f.type} (${f.depth})`);
      updateLive("Scan en cours", `Objet détecté (${f.type}) à ${f.depth}`);
    }

    if(state.scanProgress >= 100){
      stopScan(true);
    }

    renderAll();
  }, 420);
}

function stopScan(auto=false){
  if(!state.scanning) return;
  clearInterval(scanTimer);
  scanTimer = null;
  state.scanning = false;
  toast(auto ? "Scan terminé." : "Scan arrêté.");
  updateLive("Arrêté", auto ? "Balayage terminé." : "Scan stoppé.");
  renderAll();
}

function updateLive(stateTxt, msg){
  const s = $("#liveState");
  const m = $("#liveMsg");
  if(s) s.textContent = stateTxt;
  if(m) m.textContent = msg;
}

function renderScanUI(){
  $("#scanBar").style.width = `${state.scanProgress}%`;
  $("#scanPct").textContent = `${state.scanProgress}%`;

  if(state.scanning){
    $("#scanState").textContent = "Scan : en cours…";
    $("#scanHint").textContent = "URITHI collecte les signaux et marque les points détectés.";
    $("#btnStartScan").disabled = true;
    $("#btnControlStart").disabled = true;
    $("#btnControlStop").disabled = false;
  }else{
    $("#scanState").textContent = "Scan : arrêté";
    $("#scanHint").textContent = "Appuie sur “Démarrer scan” pour simuler un balayage du terrain.";
    $("#btnStartScan").disabled = false;
    $("#btnControlStart").disabled = false;
    $("#btnControlStop").disabled = true;
  }
}

/* ---------- Dashboard ---------- */
function renderDashboard(){
  $("#kpiToday").textContent = String(state.history.length);
  const last = state.history[0];
  $("#kpiLast").textContent = last ? `${last.type} • ${last.depth}` : "Aucun";

  const pill = $("#connPill");
  const dot = pill.querySelector(".dot");
  const txt = $("#connText");

  if(state.connected){
    dot.classList.remove("dot--danger");
    dot.classList.add("dot--ok");
    txt.textContent = "Connecté";
  }else{
    dot.classList.remove("dot--ok");
    dot.classList.add("dot--danger");
    txt.textContent = "Non connecté";
  }

  // Exploration intelligente
  const ex = explorationSuggestions(state.history);
  const zb = $("#zoneBest"), zw = $("#zoneWorst");
  if (zb) zb.textContent = ex.best;
  if (zw) zw.textContent = ex.worst;
}

/* ---------- Map ---------- */
function renderMap(){
  const g = $("#markers");
  if(!g) return;
  g.innerHTML = "";

  state.history.slice(0,8).forEach((h, idx)=>{
    const pin = document.createElementNS("http://www.w3.org/2000/svg", "g");
    pin.setAttribute("transform", `translate(${h.x} ${h.y})`);
    pin.setAttribute("data-id", h.id);
    pin.style.cursor = "pointer";

    const c1 = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c1.setAttribute("r", "8");
    c1.setAttribute("fill", "#FF5C6C");
    const c2 = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c2.setAttribute("r", "14");
    c2.setAttribute("fill", "#FF5C6C");
    c2.setAttribute("opacity", ".18");

    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("y", "4");
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("font-size", "10");
    t.setAttribute("font-weight", "900");
    t.setAttribute("fill", "#140c09");
    t.textContent = String(idx+1);

    pin.appendChild(c2);
    pin.appendChild(c1);
    pin.appendChild(t);

    pin.addEventListener("click", ()=>{
      state.selectedId = h.id;
      renderAnalysis();
      toast(`Ouvert : ${h.type}`);
      go("analysis");
    });

    g.appendChild(pin);
  });
}

/* ---------- History ---------- */
function renderHistory(){
  const list = $("#historyList");
  if(!list) return;

  if(state.history.length === 0){
    list.innerHTML = `<div class="muted">Aucune découverte pour l’instant. Lance un scan.</div>`;
    return;
  }

  list.innerHTML = "";
  state.history.forEach(h=>{
    const row = document.createElement("div");
    row.className = "item";

    const extra = state.premiumIA && h.ai ? ` • IA: ${h.ai.label} (${h.ai.confidence}%)` : "";
    const noteFlag = h.note ? " 📝" : "";

    row.innerHTML = `
      <div class="badgeicon">${h.icon}</div>
      <div>
        <div class="item__title">${h.type} • ${h.depth}${noteFlag}${extra}</div>
        <div class="item__sub">${h.date} — ${h.zone} — Fragilité : ${h.fragility}</div>
      </div>
      <div class="item__pill">Voir</div>
    `;

    row.addEventListener("click", ()=>{
      state.selectedId = h.id;
      renderAnalysis();
      toast("Analyse mise à jour.");
      go("analysis");
    });

    list.appendChild(row);
  });
}

/* ---------- Analyse ---------- */
function renderAnalysis(){
  const obj = state.history.find(h=>h.id === state.selectedId);
  const aType = $("#aType"), aDepth = $("#aDepth"), aFrag = $("#aFrag");

  if(!obj){
    aType.textContent = "—";
    aDepth.textContent = "—";
    aFrag.textContent = "—";
    $("#aSuggest").querySelector(".suggest__text").textContent =
      "Sélectionne un objet depuis la carte ou l’historique.";
    return;
  }

  aType.textContent = obj.type;
  aDepth.textContent = obj.depth;
  aFrag.textContent = obj.fragility;
  $("#aSuggest").querySelector(".suggest__text").textContent = obj.suggestion;

  // IA
  const ai = obj.ai;
  if ($("#aAiLabel")) $("#aAiLabel").textContent = state.premiumIA ? `${ai.label} probable` : "🔒 Premium IA requis";
  if ($("#aEra")) $("#aEra").textContent = state.premiumIA ? ai.era : "—";
  if ($("#aConf")) $("#aConf").textContent = state.premiumIA ? `${ai.confidence}%` : "—";

  // décision + simulation
  const dec = obj.decision;
  if ($("#aDecision")) $("#aDecision").textContent = state.premiumIA ? dec.action : "🔒 Active Premium IA pour la décision";
  if ($("#aBreakRisk")) $("#aBreakRisk").textContent = state.premiumIA ? dec.casse : "";

  const sim = obj.sim;
  if ($("#aSim")) $("#aSim").textContent = state.premiumIA ? `${sim.success}% de réussite — ${sim.risk}` : "🔒 Premium IA pour simulation";

  // note
  const noteEl = $("#aNote");
  if (noteEl) noteEl.value = obj.note || "";

  // hint premium
  const ph = $("#premiumHint");
  if (ph){
    ph.textContent = state.premiumIA ? "✅ Premium IA activé : analyses avancées" : "Astuce : active Premium IA dans Paiement pour débloquer IA complète.";
  }
}

/* ---------- Paiement ---------- */
function wirePayment(){
  $$(".plan").forEach(p=>{
    p.addEventListener("click", ()=>{
      $$(".plan").forEach(x=>x.classList.remove("active"));
      p.classList.add("active");
      state.plan = p.dataset.plan;

      const label = state.plan === "sub" ? "Abonnement mensuel"
                  : state.plan === "one" ? "Achat d’analyse"
                  : "Location robot";
      $("#paySummary").textContent = `Sélection : ${label}`;
    });
  });

  $("#btnPay").addEventListener("click", ()=>{
    // démo : activer Premium IA
    localStorage.setItem("urithi_premium_ia", "1");
    state.premiumIA = true;
    toast("✅ Paiement simulé — Premium IA activé");
    renderAll();
  });
}

/* ---------- Notes + apprentissage ---------- */
function wireAnalysisActions(){
  document.addEventListener("click", (e)=>{
    const saveBtn = e.target.closest("#btnSaveNote");
    if (saveBtn){
      const obj = state.history.find(h=>h.id === state.selectedId);
      if (!obj) return;
      obj.note = ($("#aNote")?.value || "").trim();
      saveHistory();
      broadcast("note:set", { id: obj.id, note: obj.note });
      toast("📝 Note enregistrée");
      renderAll();
      return;
    }

    const corr = e.target.closest(".ai-correct");
    if (corr){
      const key = corr.dataset.correct;
      aiFeedback(key);
      toast(`🧠 IA entraînée : correction = ${key}`);
      return;
    }
  });
}

/* ---------- Profil ---------- */
function wireProfile(){
  $("#pName").value = state.profile.name;
  $("#pEmail").value = state.profile.email;

  $("#btnSaveProfile").addEventListener("click", ()=>{
    state.profile.name = $("#pName").value.trim();
    state.profile.email = $("#pEmail").value.trim();
    localStorage.setItem("urithi_name", state.profile.name);
    localStorage.setItem("urithi_email", state.profile.email);
    toast("Profil enregistré ✅");
  });
}

/* ---------- Contrôle UI ---------- */
function wireControl(){
  const depth = $("#depth");
  const depthTxt = $("#depthTxt");
  if(depth){
    depth.addEventListener("input", ()=>{
      depthTxt.textContent = `${Number(depth.value).toFixed(1)} m`;
    });
    depthTxt.textContent = `${Number(depth.value).toFixed(1)} m`;
  }

  $("#btnControlStart").addEventListener("click", startScan);
  $("#btnControlStop").addEventListener("click", ()=> stopScan(false));
}

/* ---------- Dashboard boutons ---------- */
function wireDashboard(){
  $("#btnStartScan").addEventListener("click", startScan);
}

/* ---------- Help ---------- */
function wireHelp(){
  $("#btnHelp").addEventListener("click", ()=>{
    toast("URITHI : lance un scan → IA + décision + simulation + notes équipe.");
  });
}

/* ---------- Render all ---------- */
function renderAll(){
  renderDashboard();
  renderScanUI();
  renderHistory();
  renderMap();
  renderAnalysis();
}

/* ---------- Init ---------- */
function init(){
  wireNavigation();
  wireDashboard();
  wireControl();
  wirePayment();
  wireProfile();
  wireHelp();
  wireAnalysisActions();

  renderAll();
  $("#btnControlStop").disabled = true;
}
init();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js");
}