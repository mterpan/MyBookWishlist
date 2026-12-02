/**
 * Réservations de la liste de Mahé.
 *
 * À coller dans un Google Sheet : Extensions > Apps Script, puis
 * Déployer > Nouveau déploiement > Application Web
 *   - Exécuter en tant que : moi
 *   - Qui a accès : tout le monde
 * L'URL obtenue (…/exec) est celle que lit la page mahe.html.
 *
 * Chaque réservation est une ligne de l'onglet « Réservations ».
 * Supprimer une ligne à la main annule la réservation.
 */
const SHEET = 'Réservations';

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(SHEET);
  if (!s) {
    s = ss.insertSheet(SHEET);
    s.appendRow(['id', 'titre', 'réservé le', 'prénom']);
    s.setFrozenRows(1);
  }
  return s;
}

function ids_(s) {
  return s.getDataRange().getValues().slice(1).map(r => String(r[0])).filter(Boolean);
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Empêche qu'un texte saisi soit interprété comme une formule dans le tableau.
function clean_(v, max) {
  const t = String(v || '').slice(0, max).trim();
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function doGet() {
  return out_({ ok: true, reserved: ids_(sheet_()) });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const id = String(d.id || '');
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) return out_({ ok: false, error: 'id' });
    const s = sheet_();
    const all = ids_(s);
    const row = all.indexOf(id);
    if (d.action === 'reserve') {
      if (row >= 0) return out_({ ok: false, error: 'already', reserved: all });
      s.appendRow([id, clean_(d.title, 200), new Date(), clean_(d.name, 60)]);
    } else if (d.action === 'unreserve') {
      if (row >= 0) s.deleteRow(row + 2);
    } else {
      return out_({ ok: false, error: 'action' });
    }
    return out_({ ok: true, reserved: ids_(s) });
  } finally {
    lock.releaseLock();
  }
}
