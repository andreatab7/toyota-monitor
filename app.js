const SUPABASE_URL = "https://xxykivcqxmqcjpplzlii.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_UnyW1hHgJfpzzVML8mCQ3A_PV__tKDA";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let tripsData = [];
let fuelingsData = [];

// Helper formattazione italiana (es. 100,00 / 1,749)
function fmtNum(val, decimals = 2) {
  if (val == null || isNaN(val)) return "—";
  return Number(val).toLocaleString("it-IT", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function toIsoDateLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function get12MonthsRange() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setFullYear(start.getFullYear() - 1);
  start.setDate(start.getDate() + 1); // domani di 1 anno fa
  return {
    fromIso: toIsoDateLocal(start),
    toIso: toIsoDateLocal(today),
    fromLabel: start.toLocaleDateString("it-IT"),
    toLabel: today.toLocaleDateString("it-IT")
  };
}

// Default data oggi sul form benzina
const dateInput = document.getElementById("fuel-date");
dateInput.value = toIsoDateLocal(new Date());

// Default date per range personalizzato
const customFromInput = document.getElementById("report-date-from");
const customToInput = document.getElementById("report-date-to");
const r12Default = get12MonthsRange();
customFromInput.value = r12Default.fromIso;
customToInput.value = r12Default.toIso;

// Navigazione tab
const titles = { fuel: "Rifornimenti", tables: "Tabelle Dati", report: "Report Statistico" };
document.querySelectorAll("nav button").forEach(btn => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll("nav button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
    document.getElementById(`tab-${tab}`).classList.add("active");
    document.getElementById("page-title").textContent = titles[tab];
    loadData();
  });
});

// Switch Tragitti / Rifornimenti
document.getElementById("btn-show-trips").addEventListener("click", () => {
  document.getElementById("btn-show-trips").classList.add("active");
  document.getElementById("btn-show-fuelings").classList.remove("active");
  document.getElementById("trips-table-wrap").style.display = "block";
  document.getElementById("fuelings-table-wrap").style.display = "none";
});
document.getElementById("btn-show-fuelings").addEventListener("click", () => {
  document.getElementById("btn-show-fuelings").classList.add("active");
  document.getElementById("btn-show-trips").classList.remove("active");
  document.getElementById("fuelings-table-wrap").style.display = "block";
  document.getElementById("trips-table-wrap").style.display = "none";
});

// Eventi filtri Report
document.getElementById("report-mode").addEventListener("change", () => {
  syncReportFilterControls();
  renderReport();
});
document.getElementById("report-option-select").addEventListener("change", renderReport);
customFromInput.addEventListener("change", renderReport);
customToInput.addEventListener("change", renderReport);

// Calcolo litri live
function updateLitersPreview() {
  const amt = parseFloat(document.getElementById("fuel-amount").value);
  const price = parseFloat(document.getElementById("fuel-price").value);
  const el = document.getElementById("liters-preview");
  if (amt > 0 && price > 0) {
    el.textContent = `Litri stimati: ${fmtNum(amt / price, 2)} L`;
  } else {
    el.textContent = "Litri stimati: —";
  }
}
document.getElementById("fuel-amount").addEventListener("input", updateLitersPreview);
document.getElementById("fuel-price").addEventListener("input", updateLitersPreview);

// Invio rifornimento (liters è generata lato DB, quindi non va nel payload)
document.getElementById("fuel-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById("fuel-status");
  statusEl.textContent = "Salvataggio...";
  statusEl.style.color = "#94a3b8";

  const payload = {
    fuel_date: document.getElementById("fuel-date").value,
    amount_eur: parseFloat(document.getElementById("fuel-amount").value),
    price_per_liter: parseFloat(document.getElementById("fuel-price").value),
    odometer_km: parseFloat(document.getElementById("fuel-odo").value),
    range_before_km: parseFloat(document.getElementById("fuel-range-before").value),
    range_after_km: parseFloat(document.getElementById("fuel-range-after").value)
  };

  const { error } = await sb.from("fuelings").insert([payload]);
  if (error) {
    statusEl.textContent = `Errore: ${error.message}`;
    statusEl.style.color = "#f87171";
  } else {
    statusEl.textContent = "Rifornimento salvato!";
    statusEl.style.color = "#22c55e";
    document.getElementById("fuel-amount").value = "";
    document.getElementById("fuel-price").value = "";
    document.getElementById("fuel-odo").value = "";
    document.getElementById("fuel-range-before").value = "";
    document.getElementById("fuel-range-after").value = "";
    updateLitersPreview();
    loadData();
  }
});

// Formattazione durata (minuti decimali -> mm:ss o h:mm:ss)
function fmtDuration(mins) {
  if (mins == null || isNaN(mins)) return "—";
  const totalSec = Math.round(mins * 60);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = n => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function fmtPct(ratio) {
  if (ratio == null || isNaN(ratio)) return "—";
  return `${fmtNum(ratio * 100, 1)}%`;
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function getFuelDate(f) {
  return f.fuel_date || f.date || f.created_at || "";
}

function getTripIsoDate(t) {
  if (!t.start_time) return "";
  return toIsoDateLocal(new Date(t.start_time));
}

function getFuelIsoDate(f) {
  const raw = getFuelDate(f);
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return toIsoDateLocal(new Date(raw));
}

// Popola e mostra il controllo a fianco del selettore principale
function syncReportFilterControls() {
  const mode = document.getElementById("report-mode").value;
  const selectEl = document.getElementById("report-option-select");
  const label12m = document.getElementById("report-12m-label");
  const customBox = document.getElementById("report-custom-dates");

  selectEl.style.display = "none";
  label12m.style.display = "none";
  customBox.style.display = "none";

  if (mode === "year") {
    const years = new Set();
    tripsData.forEach(t => { const d = getTripIsoDate(t); if (d) years.add(d.slice(0, 4)); });
    fuelingsData.forEach(f => { const d = getFuelIsoDate(f); if (d) years.add(d.slice(0, 4)); });
    const sortedYears = [...years].sort((a, b) => b.localeCompare(a));
    const prev = selectEl.value;
    selectEl.innerHTML = sortedYears.length
      ? sortedYears.map(y => `<option value="${y}">${y}</option>`).join("")
      : `<option value="">Nessun anno</option>`;
    if (sortedYears.includes(prev)) selectEl.value = prev;
    selectEl.style.display = "block";
  } else if (mode === "month") {
    const months = new Set();
    tripsData.forEach(t => { const d = getTripIsoDate(t); if (d) months.add(d.slice(0, 7)); });
    fuelingsData.forEach(f => { const d = getFuelIsoDate(f); if (d) months.add(d.slice(0, 7)); });
    const sortedMonths = [...months].sort((a, b) => b.localeCompare(a));
    const prev = selectEl.value;
    selectEl.innerHTML = sortedMonths.length
      ? sortedMonths.map(ym => {
          const [y, m] = ym.split("-");
          return `<option value="${ym}">${m}/${y}</option>`;
        }).join("")
      : `<option value="">Nessun mese</option>`;
    if (sortedMonths.includes(prev)) selectEl.value = prev;
    selectEl.style.display = "block";
  } else if (mode === "12m") {
    const r = get12MonthsRange();
    label12m.textContent = `${r.fromLabel} → ${r.toLabel}`;
    label12m.style.display = "block";
  } else if (mode === "custom") {
    customBox.style.display = "grid";
  }
}

function getFilteredReportDatasets() {
  const mode = document.getElementById("report-mode").value;
  const optVal = document.getElementById("report-option-select").value;

  if (mode === "all") {
    return { trips: tripsData, fuelings: fuelingsData };
  }
  if (mode === "year") {
    if (!optVal) return { trips: [], fuelings: [] };
    return {
      trips: tripsData.filter(t => getTripIsoDate(t).startsWith(optVal)),
      fuelings: fuelingsData.filter(f => getFuelIsoDate(f).startsWith(optVal))
    };
  }
  if (mode === "month") {
    if (!optVal) return { trips: [], fuelings: [] };
    return {
      trips: tripsData.filter(t => getTripIsoDate(t).startsWith(optVal)),
      fuelings: fuelingsData.filter(f => getFuelIsoDate(f).startsWith(optVal))
    };
  }
  if (mode === "12m") {
    const r = get12MonthsRange();
    return {
      trips: tripsData.filter(t => { const d = getTripIsoDate(t); return d >= r.fromIso && d <= r.toIso; }),
      fuelings: fuelingsData.filter(f => { const d = getFuelIsoDate(f); return d >= r.fromIso && d <= r.toIso; })
    };
  }
  if (mode === "custom") {
    const fromVal = customFromInput.value;
    const toVal = customToInput.value;
    return {
      trips: tripsData.filter(t => {
        const d = getTripIsoDate(t);
        if (!d) return false;
        if (fromVal && d < fromVal) return false;
        if (toVal && d > toVal) return false;
        return true;
      }),
      fuelings: fuelingsData.filter(f => {
        const d = getFuelIsoDate(f);
        if (!d) return false;
        if (fromVal && d < fromVal) return false;
        if (toVal && d > toVal) return false;
        return true;
      })
    };
  }
  return { trips: tripsData, fuelings: fuelingsData };
}

// Aggiorna banner ultimo rifornimento
function renderLastFueling() {
  const box = document.getElementById("last-fuel-box");
  if (!box) return;
  if (!fuelingsData.length) {
    box.innerHTML = `Ultimo rifornimento registrato: <strong style="color:var(--text);">nessuno</strong>`;
    return;
  }
  const last = fuelingsData[0];
  const rawDate = getFuelDate(last);
  const dateStr = rawDate ? new Date(rawDate).toLocaleDateString("it-IT") : "—";
  const autInfo = (last.range_before_km != null && last.range_after_km != null)
    ? ` · aut. ${fmtNum(last.range_before_km, 0)}→${fmtNum(last.range_after_km, 0)} km`
    : "";
  box.innerHTML = `Ultimo rifornimento registrato: <strong style="color:var(--text);">${dateStr}</strong> · ${fmtNum(last.amount_eur, 2)} € · ${fmtNum(last.odometer_km, 1)} km${autInfo}`;
}

// Caricamento dati da Supabase
async function loadData() {
  const box = document.getElementById("last-fuel-box");

  try {
    const [tripsRes, fuelRes] = await Promise.all([
      sb.from("trips").select("*").order("start_time", { ascending: false }),
      sb.from("fuelings").select("*")
    ]);

    if (tripsRes.error) {
      console.error("Errore trips:", tripsRes.error);
    } else if (tripsRes.data) {
      tripsData = tripsRes.data;
      renderTripsTable();
    }

    if (fuelRes.error) {
      console.error("Errore fuelings:", fuelRes.error);
      if (box) {
        box.innerHTML = `Ultimo rifornimento registrato: <strong style="color:#f87171;">errore lettura (${fuelRes.error.message})</strong>`;
      }
    } else if (fuelRes.data) {
      fuelingsData = [...fuelRes.data].sort((a, b) => {
        const dA = getFuelDate(a);
        const dB = getFuelDate(b);
        if (dB !== dA) return dB.localeCompare(dA);
        return (Number(b.odometer_km) || 0) - (Number(a.odometer_km) || 0);
      });
      renderFuelingsTable();
      renderLastFueling();
    }

    syncReportFilterControls();
    renderReport();
  } catch (err) {
    console.error("Errore loadData:", err);
    if (box) {
      box.innerHTML = `Ultimo rifornimento registrato: <strong style="color:#f87171;">errore di connessione</strong>`;
    }
  }
}

function renderTripsTable() {
  const tbody = document.getElementById("trips-tbody");
  tbody.innerHTML = tripsData.map(t => `
    <tr>
      <td>${fmtDateTime(t.start_time)}</td>
      <td>${fmtDuration(t.duration_minutes)}</td>
      <td>${fmtDuration(t.ev_time_minutes)}</td>
      <td>${fmtDuration(t.ice_time_minutes)}</td>
      <td>${fmtNum(t.distance_km || 0, 2)}</td>
      <td>${fmtNum(t.ev_distance_km || 0, 2)}</td>
      <td>${fmtNum(t.ice_distance_km || 0, 2)}</td>
      <td>${fmtPct(t.ev_time_pct)}</td>
      <td>${fmtPct(t.ev_distance_pct)}</td>
      <td>${t.score ?? "—"}</td>
    </tr>
  `).join("");
}

function renderFuelingsTable() {
  const tbody = document.getElementById("fuelings-tbody");
  tbody.innerHTML = fuelingsData.map(f => {
    const rawDate = getFuelDate(f);
    const liters = f.liters != null
      ? Number(f.liters)
      : (Number(f.price_per_liter) > 0 ? Number(f.amount_eur || 0) / Number(f.price_per_liter) : 0);
    return `
      <tr>
        <td>${rawDate ? new Date(rawDate).toLocaleDateString("it-IT") : "—"}</td>
        <td>€ ${fmtNum(f.amount_eur || 0, 2)}</td>
        <td>€ ${fmtNum(f.price_per_liter || 0, 3)}</td>
        <td>${fmtNum(liters, 2)} L</td>
        <td>${fmtNum(f.odometer_km || 0, 1)}</td>
        <td>${f.range_before_km != null ? fmtNum(f.range_before_km, 0) + " km" : "—"}</td>
        <td>${f.range_after_km != null ? fmtNum(f.range_after_km, 0) + " km" : "—"}</td>
      </tr>
    `;
  }).join("");
}

// Calcolo aderenza autonomia tra rifornimenti consecutivi
function computeRangeIntervals(sortedAsc) {
  const intervals = [];
  for (let i = 0; i < sortedAsc.length - 1; i++) {
    const prev = sortedAsc[i];
    const curr = sortedAsc[i + 1];

    const realKm = Number(curr.odometer_km) - Number(prev.odometer_km);
    const hasRanges = prev.range_after_km != null && curr.range_before_km != null;
    if (!hasRanges || realKm <= 0) continue;

    const expectedKm = Number(prev.range_after_km) - Number(curr.range_before_km);
    if (expectedKm <= 0) continue;

    intervals.push({
      fromDate: getFuelDate(prev),
      toDate: getFuelDate(curr),
      realKm,
      expectedKm,
      diffKm: realKm - expectedKm,
      ratio: realKm / expectedKm
    });
  }
  return intervals;
}

function renderReport() {
  const { trips: scopedTrips, fuelings: scopedFuelings } = getFilteredReportDatasets();

  const totalKm = scopedTrips.reduce((s, t) => s + (Number(t.distance_km) || 0), 0);
  const totalEvKm = scopedTrips.reduce((s, t) => s + (Number(t.ev_distance_km) || 0), 0);
  const totalMin = scopedTrips.reduce((s, t) => s + (Number(t.duration_minutes) || 0), 0);
  const totalEvMin = scopedTrips.reduce((s, t) => s + (Number(t.ev_time_minutes) || 0), 0);

  const evDistRatio = totalKm > 0 ? totalEvKm / totalKm : 0;
  const evTimeRatio = totalMin > 0 ? totalEvMin / totalMin : 0;

  const scores = scopedTrips.map(t => t.score).filter(s => s != null);
  const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;

  const totalSpent = scopedFuelings.reduce((s, f) => s + (Number(f.amount_eur) || 0), 0);
  const totalLiters = scopedFuelings.reduce((s, f) => {
    if (f.liters != null) return s + Number(f.liters);
    return s + (Number(f.price_per_liter) > 0 ? Number(f.amount_eur || 0) / Number(f.price_per_liter) : 0);
  }, 0);
  const avgPrice = totalLiters > 0 ? totalSpent / totalLiters : 0;

  const sortedAsc = [...scopedFuelings].sort((a, b) => Number(a.odometer_km) - Number(b.odometer_km));
  let kmPerLiter = null;
  if (sortedAsc.length >= 2) {
    const deltaKm = Number(sortedAsc[sortedAsc.length - 1].odometer_km) - Number(sortedAsc[0].odometer_km);
    const litersUsed = sortedAsc.slice(1).reduce((s, f) => {
      const l = f.liters != null
        ? Number(f.liters)
        : (Number(f.price_per_liter) > 0 ? Number(f.amount_eur || 0) / Number(f.price_per_liter) : 0);
      return s + l;
    }, 0);
    if (deltaKm > 0 && litersUsed > 0) kmPerLiter = deltaKm / litersUsed;
  }

  const intervals = computeRangeIntervals(sortedAsc);
  const totalRealIntervalKm = intervals.reduce((s, x) => s + x.realKm, 0);
  const totalExpectedIntervalKm = intervals.reduce((s, x) => s + x.expectedKm, 0);
  const overallRatio = totalExpectedIntervalKm > 0 ? totalRealIntervalKm / totalExpectedIntervalKm : null;
  const overallDiff = totalExpectedIntervalKm > 0 ? totalRealIntervalKm - totalExpectedIntervalKm : null;

  const intervalsHtml = intervals.length
    ? intervals.map(x => {
        const d1 = x.fromDate ? new Date(x.fromDate).toLocaleDateString("it-IT") : "—";
        const d2 = x.toDate ? new Date(x.toDate).toLocaleDateString("it-IT") : "—";
        const sign = x.diffKm >= 0 ? "+" : "";
        const color = x.ratio >= 1 ? "var(--ev)" : "var(--ice)";
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px solid var(--border);font-size:13px;">
            <div>
              <strong>${d1} → ${d2}</strong><br/>
              <span style="color:var(--muted);">Reali ${fmtNum(x.realKm, 0)} km / Attesi ${fmtNum(x.expectedKm, 0)} km</span>
            </div>
            <div style="text-align:right;color:${color};font-weight:700;">
              ${fmtNum(x.ratio * 100, 1)}%<br/>
              <span style="font-size:12px;">(${sign}${fmtNum(x.diffKm, 0)} km)</span>
            </div>
          </div>
        `;
      }).join("")
    : `<div style="font-size:13px;color:var(--muted);margin-top:6px;">Servono almeno 2 rifornimenti nel periodo selezionato per calcolare il confronto.</div>`;

  document.getElementById("report-content").innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><div class="label">Tragitti</div><div class="value">${scopedTrips.length}</div></div>
      <div class="kpi"><div class="label">Km totali</div><div class="value">${fmtNum(totalKm, 1)}</div></div>
      <div class="kpi"><div class="label">Tempo guida</div><div class="value">${fmtDuration(totalMin)}</div></div>
      <div class="kpi"><div class="label">Score medio</div><div class="value">${avgScore ? fmtNum(avgScore, 1) : "—"}</div></div>
    </div>

    <div class="card">
      <div class="label" style="font-size:13px;color:var(--muted);">Distanza EV vs Termico</div>
      <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:600;margin-top:4px;">
        <span style="color:var(--ev)">EV ${fmtNum(evDistRatio * 100, 1)}% (${fmtNum(totalEvKm, 1)} km)</span>
        <span style="color:var(--ice)">ICE ${fmtNum((1 - evDistRatio) * 100, 1)}%</span>
      </div>
      <div class="bar-bg"><div class="bar-fill" style="width:${(evDistRatio * 100).toFixed(1)}%"></div></div>

      <div class="label" style="font-size:13px;color:var(--muted);margin-top:14px;">Tempo EV vs Termico</div>
      <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:600;margin-top:4px;">
        <span style="color:var(--ev)">EV ${fmtNum(evTimeRatio * 100, 1)}%</span>
        <span style="color:var(--ice)">ICE ${fmtNum((1 - evTimeRatio) * 100, 1)}%</span>
      </div>
      <div class="bar-bg"><div class="bar-fill" style="width:${(evTimeRatio * 100).toFixed(1)}%"></div></div>
    </div>

    <div class="card">
      <div class="label" style="font-size:13px;color:var(--muted);">Aderenza autonomia indicata</div>
      <div style="font-size:20px;font-weight:700;margin-top:4px;">
        ${overallRatio != null
          ? `${fmtNum(overallRatio * 100, 1)}% <span style="font-size:13px;font-weight:600;color:${overallDiff >= 0 ? "var(--ev)" : "var(--ice)"};">(${overallDiff >= 0 ? "+" : ""}${fmtNum(overallDiff, 0)} km)</span>`
          : "—"}
      </div>
      ${intervalsHtml}
    </div>

    <div class="kpi-grid">
      <div class="kpi"><div class="label">Spesa benzina</div><div class="value">€ ${fmtNum(totalSpent, 2)}</div></div>
      <div class="kpi"><div class="label">Litri totali</div><div class="value">${fmtNum(totalLiters, 2)} L</div></div>
      <div class="kpi"><div class="label">Prezzo medio</div><div class="value">${avgPrice ? "€ " + fmtNum(avgPrice, 3) : "—"}</div></div>
      <div class="kpi"><div class="label">Consumo medio</div><div class="value">${kmPerLiter ? fmtNum(kmPerLiter, 2) + " km/L" : "—"}</div></div>
    </div>
  `;
}

// Primo caricamento in background
loadData();