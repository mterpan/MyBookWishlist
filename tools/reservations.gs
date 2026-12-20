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
 *
 * Gestion de la bibliothèque (réservée aux parents) : l'onglet « Bibliothèque »
 * garde les livres marqués « à la maison » ou retirés depuis la page. Il
 * l'emporte sur mahe.json. Pour obtenir le lien de gestion, lancer une fois la
 * fonction lienGestion depuis l'éditeur (bouton Exécuter) et lire le journal.
 */
const SHEET = 'Réservations';
// Liste de Maxence : onglet séparé et masqué, pour ne pas voir les surprises.
const SHEET_MAX = 'Réservations Maxence';
const SHEET_OWN = 'Bibliothèque';
const SHEET_OWN_MAX = 'Bibliothèque Maxence';
const SITE = 'https://mterpan.github.io/MyBookWishlist/';
// Livres ajoutés à la liste de Mahé depuis le tableau de repérage (un clic, mode gestion).
const SHEET_ADD = 'Ajouts Mahé';
const ADD_COLS = ['id', 'titre', 'auteurs', 'éditeur', 'année', 'isbn', 'résumé', 'coup de cœur', 'ajouté le'];

function addSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(SHEET_ADD);
  if (!s) {
    s = ss.insertSheet(SHEET_ADD);
    s.appendRow(ADD_COLS);
    s.setFrozenRows(1);
  }
  return s;
}

function added_() {
  return addSheet_().getDataRange().getValues().slice(1).filter(r => r[0]).map(r => ({
    id: String(r[0]), title: String(r[1]), authors: String(r[2]), publisher: String(r[3]),
    year: String(r[4]), isbn: String(r[5]).replace(/^'/, ''), synopsis: String(r[6]), fav: r[7] === true || r[7] === 'oui',
    addedAt: r[8] instanceof Date ? Utilities.formatDate(r[8], 'Indian/Reunion', 'yyyy-MM-dd') : String(r[8])
  }));
}

function lienGestion() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('ADMIN_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('ADMIN_KEY', key);
  }
  Logger.log('Lien de gestion de la liste de Mahé : ' + SITE + 'mahe.html?gestion=' + key);
  Logger.log('Lien de gestion de la liste de Maxence (masque aussi les réservations) : ' + SITE + 'maxence.html?gestion=' + key);
}

function isAdmin_(key) {
  const k = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  return !!k && String(key || '') === k;
}

function ownSheet_(list) {
  const name = list === 'maxence' ? SHEET_OWN_MAX : SHEET_OWN;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    s.appendRow(['id', 'titre', 'à la maison', 'modifié le']);
    s.setFrozenRows(1);
  }
  return s;
}

function owned_(s) {
  const o = {};
  s.getDataRange().getValues().slice(1).forEach(r => { if (r[0]) o[String(r[0])] = r[2] === true || r[2] === 'oui'; });
  return o;
}

function state_(list, noRes) {
  // noRes : la page de Maxence en mode gestion ne reçoit jamais les réservations
  if (list === 'maxence') return { ok: true, list: 'maxence', reserved: noRes ? [] : ids_(sheet_('maxence')), owned: owned_(ownSheet_('maxence')) };
  return { ok: true, reserved: ids_(sheet_()), owned: owned_(ownSheet_()), added: added_() };
}

function sheet_(list) {
  const name = list === 'maxence' ? SHEET_MAX : SHEET;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    s.appendRow(['id', 'titre', 'réservé le', 'prénom']);
    s.setFrozenRows(1);
    if (list === 'maxence') s.hideSheet();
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

function doGet(e) {
  const p = (e && e.parameter) || {};
  return out_(state_(p.list, !!p.noRes));
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (d.action === 'checkKey') return out_({ ok: isAdmin_(d.key) });
    const id = String(d.id || '');
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) return out_({ ok: false, error: 'id' });
    const list = d.list === 'maxence' ? 'maxence' : 'mahe';
    const s = sheet_(list);
    const all = ids_(s);
    const row = all.indexOf(id);
    if (d.action === 'reserve') {
      if (row >= 0) return out_(Object.assign(state_(list), { ok: false, error: 'already' }));
      s.appendRow([id, clean_(d.title, 200), new Date(), clean_(d.name, 60)]);
    } else if (d.action === 'unreserve') {
      if (row >= 0) s.deleteRow(row + 2);
    } else if (d.action === 'own') {
      if (!isAdmin_(d.key)) return out_({ ok: false, error: 'key' });
      const os = ownSheet_(list);
      const oids = os.getDataRange().getValues().slice(1).map(r => String(r[0]));
      const orow = oids.indexOf(id);
      const values = [id, clean_(d.title, 200), !!d.owned, new Date()];
      if (orow >= 0) os.getRange(orow + 2, 1, 1, 4).setValues([values]);
      else os.appendRow(values);
      // un livre arrivé à la maison n'a plus besoin de sa réservation
      if (d.owned && row >= 0) s.deleteRow(row + 2);
    } else if ((d.action === 'add' || d.action === 'unadd') && list === 'mahe') {
      if (!isAdmin_(d.key)) return out_({ ok: false, error: 'key' });
      const as = addSheet_();
      const aids = as.getDataRange().getValues().slice(1).map(r => String(r[0]));
      const arow = aids.indexOf(id);
      if (d.action === 'unadd') { if (arow >= 0) as.deleteRow(arow + 2); }
      else {
        const b = d.book || {};
        const values = [id, clean_(b.title, 200), clean_(b.authors, 200), clean_(b.publisher, 100), clean_(b.year, 10),
          "'" + String(b.isbn || '').replace(/[^0-9X]/gi, '').slice(0, 13), clean_(b.synopsis, 1500), !!b.fav, new Date()];
        if (arow >= 0) as.getRange(arow + 2, 1, 1, values.length).setValues([values]);
        else as.appendRow(values);
      }
    } else {
      return out_({ ok: false, error: 'action' });
    }
    return out_(state_(list, !!d.noRes));
  } finally {
    lock.releaseLock();
  }
}
