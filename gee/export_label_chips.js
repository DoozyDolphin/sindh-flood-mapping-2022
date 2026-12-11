// =====================================================================
// Labelling prep, step 2: pick stratified 512 x 512 px chips (5.12 km at
// 10 m) inside the comparison box and export them for hand labelling.
// For each Sentinel-1 / Sentinel-2 pair (same day or 1 day apart) one
// GeoTIFF holds only the chosen cells (everything else masked), plus one
// CSV lists every chosen cell with its stratum.
// Strata come from the Stage 2 comparison map (U-Net vs change detection).
// =====================================================================

var BOX  = ee.Geometry.Rectangle([67.5, 26.35, 68.0, 27.2]);
var COMP = ee.Image('projects/sage-sunrise-517221-d4/assets/sindh_unet_vs_threshold_2022').select(0);
// 1 dry, 2 both flooded, 3 U-Net only, 4 threshold only, 5 permanent water

var PAIRS = [   // S1 date, S1 pass, S2 date (from find_s1_s2_pairs.js)
  {s1: '2022-08-30', pass: 'DESCENDING', s2: '2022-08-31', seed: 1},
  {s1: '2022-09-08', pass: 'ASCENDING',  s2: '2022-09-08', seed: 2},
  {s1: '2022-09-23', pass: 'DESCENDING', s2: '2022-09-23', seed: 3},
  {s1: '2022-10-05', pass: 'DESCENDING', s2: '2022-10-05', seed: 4}
];
var QUOTA = {open_flood: 5, riverbed: 5, foothills: 5, mixed_crops: 6, dry: 4};   // per pair
var MAX_CLOUD = 0.02;        // max share of cloud / shadow pixels in a chip

var UTM = ee.Projection('EPSG:32642');
var CELL = 5120;             // 512 px x 10 m
var cells = BOX.coveringGrid(UTM, CELL);        // cells on the edge are dropped below (f_valid)

// Fractions of each comparison category per cell (from the Stage 2 map)
var fr = ee.Image.cat([
  COMP.eq(1).rename('f_dry'), COMP.eq(2).rename('f_both'), COMP.eq(3).rename('f_unet'),
  COMP.eq(5).rename('f_perm'), COMP.gt(0).unmask(0).rename('f_valid')
]);
cells = fr.reduceRegions({collection: cells, reducer: ee.Reducer.mean(), scale: 30, crs: UTM})
  .filter(ee.Filter.gt('f_valid', 0.99))                                  // fully inside the mapped area
  .map(function (f) { return f.set('cell', f.id()); });

var strata = {
  open_flood:  ee.Filter.gt('f_both', 0.4),
  riverbed:    ee.Filter.and(ee.Filter.gt('f_perm', 0.03), ee.Filter.gt('f_unet', 0.05)),
  foothills:   ee.Filter.and(ee.Filter.gt('f_unet', 0.08), ee.Filter.lt('f_perm', 0.03), ee.Filter.lt('f_both', 0.1)),
  mixed_crops: ee.Filter.and(ee.Filter.gt('f_both', 0.05), ee.Filter.lte('f_both', 0.4), ee.Filter.lt('f_perm', 0.03)),
  dry:         ee.Filter.gt('f_dry', 0.85)
};
print('Cells in the box:', cells.size());
Object.keys(strata).forEach(function (k) { print('Candidate cells, ' + k + ':', cells.filter(strata[k]).size()); });

var allChosen = ee.FeatureCollection([]);

PAIRS.forEach(function (p) {
  var s1 = ee.ImageCollection('COPERNICUS/S1_GRD').filterBounds(BOX)
    .filterDate(p.s1, ee.Date(p.s1).advance(1, 'day'))
    .filter(ee.Filter.eq('instrumentMode', 'IW'))
    .filter(ee.Filter.eq('orbitProperties_pass', p.pass))
    .select(['VV', 'VH']).mosaic();
  var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED').filterBounds(BOX)
    .filterDate(p.s2, ee.Date(p.s2).advance(1, 'day')).mosaic();
  var scl = s2.select('SCL');
  var cloudy = scl.eq(3).or(scl.eq(8)).or(scl.eq(9)).or(scl.eq(10)).unmask(1);
  var s1valid = s1.select('VV').mask().unmask(0);

  var withQ = ee.Image.cat([cloudy.rename('cloud'), s1valid.rename('s1_valid')])
    .reduceRegions({collection: cells, reducer: ee.Reducer.mean(), scale: 60, crs: UTM})
    .filter(ee.Filter.lt('cloud', MAX_CLOUD)).filter(ee.Filter.gt('s1_valid', 0.99));

  var chosen = ee.FeatureCollection([]);
  Object.keys(QUOTA).forEach(function (k) {
    var pick = withQ.filter(strata[k]).randomColumn('rnd', p.seed).sort('rnd').limit(QUOTA[k])
      .map(function (f) { return f.set('stratum', k); });
    chosen = chosen.merge(pick);
  });
  chosen = chosen.distinct('cell').map(function (f) {
    return f.set({s1_date: p.s1, s1_pass: p.pass, s2_date: p.s2, chip_id: ee.String(p.s1).cat('_').cat(f.get('cell'))});
  });
  allChosen = allChosen.merge(chosen);
  print(p.s1 + ' chips chosen:', chosen.size(), chosen.aggregate_histogram('stratum'));

  var mask = ee.Image(0).paint(chosen, 1).selfMask();
  var stack = ee.Image.cat([
    s1.select('VV').multiply(100).rename('VV_x100'),
    s1.select('VH').multiply(100).rename('VH_x100'),
    s2.select(['B2', 'B3', 'B4', 'B8', 'B11', 'SCL']),
    COMP.eq(5).unmask(0).rename('perm')
  ]).toInt16().updateMask(mask).unmask(-32768);

  Export.image.toDrive({
    image: stack,
    description: 'sindh_label_scene_' + p.s1.replace(/-/g, ''),
    folder: 'flood_labelling',
    region: chosen.geometry().bounds(1),
    crs: 'EPSG:32642',
    crsTransform: [10, 0, 0, 0, -10, 0],      // pixel edges on the 5,120 m cell grid
    maxPixels: 1e10,
    formatOptions: {noData: -32768}
  });

  Map.addLayer(chosen.style({color: 'FFFF00', fillColor: '00000000', width: 1}), {}, 'Chips ' + p.s1, false);
});

Export.table.toDrive({
  collection: allChosen,
  description: 'sindh_label_chips_index',
  folder: 'flood_labelling',
  fileFormat: 'CSV',
  selectors: ['chip_id', 'cell', 'stratum', 's1_date', 's1_pass', 's2_date',
              'f_dry', 'f_both', 'f_unet', 'f_perm', 'cloud', '.geo']
});

Map.centerObject(BOX, 9);
Map.addLayer(COMP.eq(2).selfMask(), {palette: ['1f4e9c']}, 'Both flooded (Stage 2)', false);
print('Five export tasks are ready in the Tasks tab (4 scenes + 1 index).');
