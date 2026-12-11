// =====================================================================
// Labelling prep, step 1: find Sentinel-1 / Sentinel-2 pairs over the
// study area taken within 1 day of each other (Aug-Nov 2022).
// The pairs are what hand labels are drawn on: radar for the model,
// optical (taken almost at the same time) for the labeller.
// Paste into the Code Editor and click Run; the list prints in the Console.
// =====================================================================

var region = ee.Geometry.Rectangle([67.2, 26.0, 68.4, 27.4]);   // Stage 1 study area
var START = '2022-08-15', END = '2022-12-01';
var MAX_DAYS = 1;          // largest S1-S2 gap allowed
var MAX_CLOUD = 40;        // tile-level cloud % (CLOUDY_PIXEL_PERCENTAGE)

var s1 = ee.ImageCollection('COPERNICUS/S1_GRD')
  .filterBounds(region).filterDate(START, END)
  .filter(ee.Filter.eq('instrumentMode', 'IW'))
  .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VH'));

var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(region)
  .filterDate(ee.Date(START).advance(-MAX_DAYS, 'day'), ee.Date(END).advance(MAX_DAYS, 'day'));

var regionArea = region.area(1000);
var s1info = s1.map(function (i) {
  return ee.Feature(null, {
    d: i.date().format('YYYY-MM-dd'),
    pass: i.get('orbitProperties_pass'),
    orbit: i.get('relativeOrbitNumber_start'),
    cov: i.geometry().intersection(region, 100).area(1000).divide(regionArea)
  });
});
var s2info = s2.map(function (i) {
  return ee.Feature(null, {
    d: i.date().format('YYYY-MM-dd'),
    cloud: i.get('CLOUDY_PIXEL_PERCENTAGE'),
    tile: i.get('MGRS_TILE')
  });
});

ee.Dictionary({s1: s1info.toList(500), s2: s2info.toList(500)}).evaluate(function (r, err) {
  if (err) { print('Error: ' + err); return; }
  // S1: group by date + orbit, sum coverage
  var s1g = {};
  r.s1.forEach(function (f) {
    var p = f.properties, k = p.d + '|' + p.pass + '|' + p.orbit;
    s1g[k] = s1g[k] || {d: p.d, pass: p.pass, orbit: p.orbit, cov: 0};
    s1g[k].cov += p.cov;
  });
  // S2: group by date, mean cloud over tiles
  var s2g = {};
  r.s2.forEach(function (f) {
    var p = f.properties;
    s2g[p.d] = s2g[p.d] || {d: p.d, clouds: [], tiles: {}};
    s2g[p.d].clouds.push(p.cloud); s2g[p.d].tiles[p.tile] = true;
  });
  var day = 86400000, pairs = [];
  Object.keys(s1g).forEach(function (k) {
    var a = s1g[k], ta = Date.parse(a.d);
    Object.keys(s2g).forEach(function (d2) {
      var b = s2g[d2], gap = Math.round((Date.parse(d2) - ta) / day);
      if (Math.abs(gap) > MAX_DAYS) return;
      var mc = b.clouds.reduce(function (s, c) { return s + c; }, 0) / b.clouds.length;
      if (mc > MAX_CLOUD) return;
      pairs.push({s1: a.d, pass: a.pass, orbit: a.orbit, cov: Math.min(1, a.cov), s2: d2, gap: gap,
                  cloud: mc, tiles: Object.keys(b.tiles).length});
    });
  });
  pairs.sort(function (x, y) { return x.s1 < y.s1 ? -1 : 1; });
  print('S1 acquisitions: ' + Object.keys(s1g).length + ' · S2 days: ' + Object.keys(s2g).length +
        ' · pairs within ' + MAX_DAYS + ' day(s), cloud <= ' + MAX_CLOUD + '%: ' + pairs.length);
  pairs.forEach(function (p) {
    print('PAIR ' + p.s1 + ' ' + p.pass + ' orbit ' + p.orbit + ' cover ' + Math.round(p.cov * 100) + '% | S2 ' +
          p.s2 + ' (gap ' + p.gap + ' d) cloud ' + p.cloud.toFixed(1) + '% tiles ' + p.tiles);
  });
});
