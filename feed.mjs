// Meta voertuigenfeed Kragt Bedrijfswagens. Draait dagelijks via GitHub Actions, schrijft docs/feed.csv.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

var CFG = {
  site: 'https://kragtbedrijfswagens.nl',
  prijsInclBtw: true,      // true = price incl. btw, false = price zoals de hoofdprijs op de site
  dubbeleOverslaan: true,  // zelfde merk, model, jaar, km en kleur: alleen de nieuwste advertentie
  maxFotos: 10,
  minDeel: 0.5,            // minder dan 50% van de vorige voorraad: oude feed blijft staan
  adres: { straat: 'Weerdhuisweg 11', plaats: 'Lemelerveld', regio: 'Overijssel', land: 'Netherlands',
           postcode: '8152 DN', lat: '52.4460823', lng: '6.3276883' }
};

var BODY = { mpv: 'MINIVAN', bestelauto: 'VAN', bestelbus: 'VAN', personenbus: 'VAN', bus: 'VAN',
  'koel-vriestransport': 'VAN', kipper: 'TRUCK', pickup: 'TRUCK', 'pick-up': 'TRUCK', vrachtwagen: 'TRUCK',
  chassis: 'TRUCK', suv: 'SUV', terreinwagen: 'SUV', hatchback: 'HATCHBACK', cabriolet: 'CONVERTIBLE',
  sedan: 'SEDAN', stationwagon: 'WAGON', stationwagen: 'WAGON', coupe: 'COUPE', 'coupé': 'COUPE' };

var ENT = { ndash: '-', mdash: '-', deg: '°', hellip: '...', bull: '•', middot: '·', eacute: 'é', euml: 'ë',
  egrave: 'è', ecirc: 'ê', iuml: 'ï', ouml: 'ö', uuml: 'ü', aacute: 'á', agrave: 'à', oacute: 'ó', ccedil: 'ç',
  lsquo: "'", ldquo: '"', rdquo: '"', sup2: '²', sup3: '³', frac12: '½', times: 'x', reg: '®', trade: '™', plusmn: '±' };

var VERPLICHT = ['vehicle_id', 'title', 'description', 'url', 'make', 'model', 'year', 'mileage.value',
  'mileage.unit', 'image[0].url', 'body_style', 'price', 'exterior_color', 'state_of_vehicle',
  'address.city', 'address.region', 'address.country', 'latitude', 'longitude'];

function kolommen() {
  var k = ['vehicle_id', 'title', 'description', 'url', 'make', 'model', 'year', 'mileage.value', 'mileage.unit'];
  for (var i = 0; i < CFG.maxFotos; i++) k.push('image[' + i + '].url');
  return k.concat(['transmission', 'body_style', 'fuel_type', 'price', 'exterior_color', 'state_of_vehicle',
    'availability', 'address.addr1', 'address.city', 'address.region', 'address.country', 'address.postal_code',
    'latitude', 'longitude', 'custom_label_0', 'custom_label_1', 'custom_label_2']);
}

/* ---------- lezen en omzetten (zonder Google-functies, dus los te testen) ---------- */

function voertuigUrls(xml) {
  var gezien = {}, uit = [], re = /<loc>\s*(https?:\/\/[^<\s]+\/aanbod\/[^\/<\s]+\/[^\/<\s]+\/\d+)\s*<\/loc>/g, m;
  while ((m = re.exec(xml))) if (!gezien[m[1]]) { gezien[m[1]] = 1; uit.push(m[1]); }
  return uit;
}

function idVan(url) { return url.split('/').pop(); }

function platteTekst(html) {
  return String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&euro;/g, '€').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&rsquo;/g, "'")
    .replace(/&([a-z]+\d?);/gi, function (h, n) { return ENT[n] || h; })
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/[ \t\r\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}

function euro(n) { return '€ ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function getal(s) { var d = String(s || '').replace(/,.*$/, '').replace(/[^\d]/g, ''); return d ? +d : 0; }
function hoofdletter(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }

function veld(html, label) {
  var re = new RegExp('<span class="col-6">\\s*' + label.replace(/[.()]/g, '\\$&') + '\\s*</span>\\s*<strong[^>]*>([\\s\\S]*?)</strong>');
  var m = re.exec(html);
  return m ? platteTekst(m[1]) : '';
}

function titelVan(naam, merk, jaar) {
  var t = platteTekst(naam).split(/\||\*| - |!/)[0].replace(/direct leverbaar.*$|uit voorraad.*$/i, '').replace(/\s+/g, ' ').trim();
  var w = t.split(' ');
  if (w.length > 2 && w[w.length - 1].toLowerCase() === merk.toLowerCase()) w.pop();
  return (w.join(' ') + ' (' + jaar + ')').slice(0, 500);
}

function omschrijvingVan(html, kort) {
  var tekst = platteTekst(kort || '');
  var m = /section-content justify-content-start"[^>]*>([\s\S]*?)<\/section>/.exec(html);
  if (m) {
    var vol = platteTekst(m[1]);
    var kaal = function (s) { return s.replace(/[^a-z0-9]/gi, '').slice(0, 30).toLowerCase(); };
    if (vol.length >= tekst.length && kaal(tekst) && kaal(vol).indexOf(kaal(tekst)) === 0) tekst = vol;
  }
  return tekst
    .replace(/Wij proberen bij elke advertentie[\s\S]*$/i, '')
    .replace(/Tot ziens bij Kragt[^\n]*/gi, '')
    .replace(/(https?:\/\/|www\.)\S+/gi, '')
    .replace(/\n{2,}/g, '\n').trim();
}

function naarRij(html, url) {
  var re = /<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g, m, car = null, kruimel = '';
  while ((m = re.exec(html))) {
    var graph;
    try { var j = JSON.parse(m[1]); graph = j['@graph'] || [j]; } catch (e) { continue; }
    graph.forEach(function (x) {
      var t = [].concat(x['@type']);
      if (t.indexOf('Car') >= 0 || t.indexOf('Vehicle') >= 0) car = x;
      if (t.indexOf('BreadcrumbList') >= 0) (x.itemListElement || []).forEach(function (i) { if (i.position === 2) kruimel = i.name; });
    });
  }
  if (!car) return { fout: 'geen voertuigdata op de pagina' };
  var offer = [].concat(car.offers || {})[0];
  if (offer.availability && !/InStock/i.test(offer.availability)) return { fout: 'niet meer beschikbaar', weg: true };

  var merk = platteTekst((car.brand && car.brand.name) || car.brand || ''), model = platteTekst(car.model || '');
  var jaar = String(car.vehicleModelDate || ''), km = Math.round(+(car.mileageFromOdometer || {}).value);
  var hoofd = +offer.price || 0;
  var incl = getal(veld(html, 'Prijs incl. BTW')), excl = getal(veld(html, 'Prijs excl. BTW'));
  var zonderBtw = (offer.priceSpecification || {}).valueAddedTaxIncluded === false;
  var prijs = hoofd;
  if (CFG.prijsInclBtw && zonderBtw) {
    if (!incl) return { fout: 'prijs incl. btw niet gevonden' };
    prijs = incl;
  }
  var brandstof = platteTekst(car.fuelType || ''), bak = platteTekst(car.vehicleTransmission || '');
  var carros = platteTekst(car.bodyType || ''), kleur = hoofdletter(platteTekst(car.color || ''));
  var body = BODY[carros.toLowerCase()] || 'OTHER';
  var fuel = /elektr/i.test(brandstof) && !/hybr/i.test(brandstof) ? 'ELECTRIC' : /hybr/i.test(brandstof) ? 'HYBRID'
    : /diesel/i.test(brandstof) ? 'DIESEL' : /benzine/i.test(brandstof) ? 'GASOLINE' : 'OTHER';
  var prijsTekst = incl && excl ? euro(incl) + ' incl. btw (' + euro(excl) + ' excl. btw)'
    : euro(hoofd) + (zonderBtw ? ' excl. btw' : '');
  var feiten = ['Bouwjaar ' + jaar, String(km).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' km', brandstof, bak, carros, prijsTekst]
    .filter(String).join(', ') + '.';

  var r = {
    'vehicle_id': idVan(url), 'title': titelVan(car.name || merk + ' ' + model, merk, jaar),
    'description': (feiten + '\n' + omschrijvingVan(html, car.description)).trim().slice(0, 4990),
    'url': url, 'make': merk, 'model': model, 'year': /^\d{4}$/.test(jaar) ? jaar : '',
    'mileage.value': km >= 0 ? String(km) : '', 'mileage.unit': 'KM',
    'transmission': /automaat/i.test(bak) ? 'Automatic' : /hand/i.test(bak) ? 'Manual' : '',
    'body_style': body, 'fuel_type': fuel, 'price': prijs > 0 ? prijs.toFixed(2) + ' EUR' : '',
    'exterior_color': kleur, 'state_of_vehicle': /New/i.test(car.itemCondition || '') ? 'New' : 'Used',
    'availability': 'available', 'address.addr1': CFG.adres.straat, 'address.city': CFG.adres.plaats,
    'address.region': CFG.adres.regio, 'address.country': CFG.adres.land, 'address.postal_code': CFG.adres.postcode,
    'latitude': CFG.adres.lat, 'longitude': CFG.adres.lng,
    'custom_label_0': /bedrijfswagen/i.test(kruimel) ? 'Bedrijfswagen' : 'Personenauto',
    'custom_label_1': incl && excl ? 'BTW' : 'Marge',
    'custom_label_2': prijs < 10000 ? 'tot 10.000' : prijs < 20000 ? '10.000-20.000' : prijs < 30000 ? '20.000-30.000' : 'vanaf 30.000'
  };
  [].concat(car.image || []).slice(0, CFG.maxFotos).forEach(function (u, i) { r['image[' + i + '].url'] = u; });
  var mist = VERPLICHT.filter(function (k) { return !r[k]; });
  return mist.length ? { fout: 'ontbreekt: ' + mist.join(', ') } : { rij: r };
}

function zonderDubbele(rijen, log) {
  if (!CFG.dubbeleOverslaan) return rijen;
  var beste = {};
  var sleutel = function (r) {
    return +r['mileage.value'] < 1000 ? r.vehicle_id
      : [r.make, r.model, r.year, r['mileage.value'], r.exterior_color].join('|').toLowerCase();
  };
  rijen.forEach(function (r) { var k = sleutel(r); if (!beste[k] || +r.vehicle_id > +beste[k].vehicle_id) beste[k] = r; });
  return rijen.filter(function (r) {
    var b = beste[sleutel(r)];
    if (b !== r) log.push(r.vehicle_id + ' overgeslagen: dubbel met ' + b.vehicle_id);
    return b === r;
  });
}

/* ---------- ophalen en wegschrijven ---------- */

const UIT = process.env.FEED_OUT || 'docs/feed.csv';
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

async function haal(url) {
  for (let poging = 0; poging < 3; poging++) {
    if (poging) await wacht(3000);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (r.status === 200) return { html: await r.text() };
      if (r.status === 404 || r.status === 410) return { weg: true };
    } catch (e) { /* opnieuw proberen */ }
  }
  return null;
}

function csvLezen(t) {
  const uit = []; let rij = [], cel = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += c; }
    else if (c === '"') q = true;
    else if (c === ',') { rij.push(cel); cel = ''; }
    else if (c === '\n') { rij.push(cel); uit.push(rij); rij = []; cel = ''; }
    else if (c !== '\r') cel += c;
  }
  return uit;
}

const kop = kolommen(), log = [], oud = {};
if (existsSync(UIT)) {
  const w = csvLezen(readFileSync(UIT, 'utf8'));
  if (w.length && w[0].join() === kop.join()) w.slice(1).forEach((x) => {
    const o = Object.fromEntries(kop.map((k, i) => [k, x[i]])); oud[o.vehicle_id] = o;
  });
}
const oudAantal = Object.keys(oud).length;

const sm = await haal(CFG.site + '/sitemap.xml');
if (!sm || !sm.html) throw new Error('Sitemap niet bereikbaar, de vorige feed blijft staan.');
const urls = voertuigUrls(sm.html);
let rijen = [];
for (let i = 0; i < urls.length; i += 5) {
  const deel = urls.slice(i, i + 5), res = await Promise.all(deel.map(haal));
  deel.forEach((u, n) => {
    const id = idVan(u), p = res[n];
    if (p && p.weg) return log.push(id + ' overgeslagen: pagina bestaat niet meer');
    if (!p) {
      if (oud[id]) { rijen.push(oud[id]); log.push(id + ' laadde niet, gegevens van vorige keer gebruikt'); }
      else log.push(id + ' overgeslagen: pagina laadde niet');
      return;
    }
    const r = naarRij(p.html, u);
    if (r.rij) rijen.push(r.rij); else log.push(id + ' overgeslagen: ' + r.fout);
  });
  await wacht(300);
}
rijen = zonderDubbele(rijen, log);
if (!rijen.length || rijen.length < oudAantal * CFG.minDeel)
  throw new Error(`Slechts ${rijen.length} voertuigen gevonden (vorige keer ${oudAantal}), de vorige feed blijft staan.`);

const cel = (v) => '"' + String(v || '').replace(/\s*\n\s*/g, ' ').replace(/"/g, '""') + '"';
mkdirSync(UIT.includes('/') ? UIT.slice(0, UIT.lastIndexOf('/')) : '.', { recursive: true });
writeFileSync(UIT, [kop, ...rijen.map((r) => kop.map((k) => r[k]))].map((r) => r.map(cel).join(',')).join('\n') + '\n');
console.log(`OK: ${rijen.length} voertuigen van ${urls.length} op de site`);
log.forEach((l) => console.log(' - ' + l));
