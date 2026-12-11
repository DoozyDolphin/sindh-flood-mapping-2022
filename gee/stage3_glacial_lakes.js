// =====================================================================
// Stage 3 (first pass): glacial lake inventory and growth, Gilgit-Baltistan,
// late summer 2019-2025, Sentinel-2.
// For each year: a cloud-masked Aug 1 - Oct 15 median; water = NDWI > 0.25 and MNDWI > 0
// (silty glacial lakes have low MNDWI, e.g. Borith 0.13), flat (slope < 12 deg), high (>= 2,500 m), not bright snow/ice.
// Lakes = connected water patches >= 0.01 km^2 in any year. Output: one CSV row
// per lake with its area in every year, plus centroid, elevation and growth.
// Paste into the Code Editor, click Run, then start the export in the Tasks tab.
// =====================================================================

var GB = ee.Geometry.Rectangle([72.5, 34.5, 77.8, 37.1]);           // Gilgit-Baltistan (approx.)
var TEST = ee.Geometry.Rectangle([74.45, 36.30, 74.95, 36.55]);     // Hunza: Shishper / Passu / Borith area
var YEARS = [2019, 2020, 2021, 2022, 2023, 2024, 2025];
var NDWI_T = 0.25, MNDWI_T = 0.0, MAX_SLOPE = 12, MIN_ELEV = 2500;
var MIN_LAKE_PX = 100;                                               // 100 px x 100 m^2 = 0.01 km^2

var dem = ee.ImageCollection('COPERNICUS/DEM/GLO30').select('DEM').mosaic()
  .setDefaultProjection('EPSG:4326', null, 30);
var slope = ee.Terrain.slope(dem);
var terrainOK = slope.lt(MAX_SLOPE).and(dem.gte(MIN_ELEV));

function yearWater(y) {
  var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED').filterBounds(GB)
    .filterDate(y + '-08-01', y + '-10-16')
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 60))
    .map(function (i) {
      var scl = i.select('SCL');
      var clear = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10));   // no cloud / shadow / cirrus
      return i.updateMask(clear).divide(10000);
    });
  var m = s2.median();
  var ndwi = m.normalizedDifference(['B3', 'B8']);
  var mndwi = m.normalizedDifference(['B3', 'B11']);
  var notSnow = m.select('B2').lt(0.25);                             // snow and ice are bright in blue
  var observed = m.select('B3').mask();                              // at least one clear look
  return ndwi.gt(NDWI_T).and(mndwi.gt(MNDWI_T)).and(notSnow).and(terrainOK)
    .unmask(0).updateMask(observed).rename('w' + y);
}

var yearly = ee.Image.cat(YEARS.map(yearWater));
var everWater = yearly.reduce(ee.Reducer.max()).unmask(0);
var lakePx = everWater.selfMask().connectedPixelCount(MIN_LAKE_PX + 1, true);
var lakes = everWater.updateMask(lakePx.gte(MIN_LAKE_PX)).selfMask();

function inventory(region) {
  var vec = lakes.reduceToVectors({geometry: region, scale: 10, geometryType: 'polygon',
                                   eightConnected: true, maxPixels: 1e10, tileScale: 16, bestEffort: false});
  var areas = yearly.unmask(0).multiply(ee.Image.pixelArea()).divide(1e6)
    .reduceRegions({collection: vec, reducer: ee.Reducer.sum(), scale: 10, tileScale: 16});  // km2 per year
  areas = dem.rename('elev').reduceRegions({collection: areas, reducer: ee.Reducer.mean().setOutputs(['elev']),
                                            scale: 30, tileScale: 16});
  return areas.map(function (f) {
    var c = f.geometry().centroid(10).coordinates();
    var a0 = ee.Number(f.get('w2019')), a1 = ee.Number(f.get('w2025'));
    return f.set({lon: c.get(0), lat: c.get(1), max_km2: ee.List(YEARS.map(function (y) { return f.get('w' + y); })).reduce(ee.Reducer.max()),
                  growth_km2: a1.subtract(a0), growth_pct: a1.subtract(a0).divide(a0.max(0.001)).multiply(100)});
  });
}

// --- quick check on the Hunza test box (prints in the Console) ---
var test = inventory(TEST).filter(ee.Filter.gt('max_km2', 0.05)).sort('max_km2', false);
print('Hunza test box: lakes >= 0.05 km2', test.size());
print('Largest lakes in the test box (areas per year, km2):', test.limit(8).select(['lon', 'lat', 'w2019', 'w2022', 'w2025', 'growth_km2']));
Map.centerObject(TEST, 11);
Map.addLayer(yearly.select('w2025').selfMask(), {palette: ['00e5ff']}, 'Water 2025');
Map.addLayer(lakes, {palette: ['ff3366']}, 'Lakes (any year)', false);

// --- full Gilgit-Baltistan export ---
Export.table.toDrive({
  collection: inventory(GB),
  description: 'gb_glacial_lakes_2019_2025',
  folder: 'glacial_lakes',
  fileFormat: 'CSV',
  selectors: ['lon', 'lat', 'elev', 'w2019', 'w2020', 'w2021', 'w2022', 'w2023', 'w2024', 'w2025', 'max_km2', 'growth_km2', 'growth_pct']
});
