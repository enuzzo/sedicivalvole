import {atlasMapPaint,createAtlasStyle} from '../atlas/atlas-model.js';
import {atlasRoadColor,blendMapColor} from '../atlas/atlas-cartography.js';

const get = name => ['get', name];
const among = (...classes) => ['in', get('class'), ['literal', classes]];

/**
 * The Atlas map with everything that competes with aircraft taken out: no fields, small streets, rail or province
 * borders, and one quiet tone each for built area, woods and water. `scheme` ("light" / "dark") follows the app.
 */
export function createAirAtlasStyle(palette, appearance = 'palette', labels = false, scheme) {
  const mode = appearance === 'natural' ? 'standard' : 'palette';
  const c = atlasMapPaint(palette, mode, scheme);
  const style = createAtlasStyle(palette, mode, scheme);
  const layer = id => style.layers.find(item => item.id === id);
  // Major roads need no casing at this scale: one pass less, and the network stays behind the traffic.
  style.layers = style.layers.filter(item => item.id !== 'atlas-roads-underlay');
  layer('atlas-landcover').filter = ['step', ['zoom'], among('wood','ice'), 11, among('wood','grass','wetland','sand','ice')];
  // From afar a city is one shape, so its quarters count as built area; close up only real land use does.
  layer('atlas-landuse').filter = ['step', ['zoom'], among('residential','quarter','suburb','neighbourhood','industrial','commercial','retail'), 11,
    ['!', among('quarter','suburb','neighbourhood')]];
  Object.assign(layer('atlas-waterways'), {minzoom:10, filter:['==', get('class'), 'river']});
  // River polygons do not expose reliable width. Retain them only at close zoom;
  // lakes and oceans remain visible throughout the radar overview.
  layer('atlas-water').filter = ['any', ['!=', get('class'), 'river'], ['>=', ['zoom'], 12]];
  const quiet = Object.fromEntries(['motorway','trunk','primary'].map(name => [name, blendMapColor(c[name], c.ground, 0.38)]));
  for (const road of style.layers.filter(item => item['source-layer'] === 'transportation')) {
    road.filter = among('motorway','trunk','primary');
    road.paint['line-color'] = atlasRoadColor({...c, ...quiet});
  }
  const country = layer('atlas-borders');
  country.id = 'radar-country-borders';
  const vector = (id, type, source, rest) => ({id, type, source:'openfreemap', 'source-layer':source, ...rest});
  style.layers.splice(style.layers.indexOf(country), 0,
    // Regions, not provinces; a disputed line is dashed at any level.
    vector('radar-regional-borders', 'line', 'boundary', {minzoom:6,
      filter:['all',['>',get('admin_level'),2],['<=',get('admin_level'),4],['!=',get('disputed'),1],['!=',get('maritime'),1]],
      paint:{'line-color':c.border,'line-width':1,'line-opacity':0.4}}),
    vector('radar-disputed-borders', 'line', 'boundary', {minzoom:4,
      filter:['all',['<=',get('admin_level'),4],['==',get('disputed'),1],['!=',get('maritime'),1]],
      paint:{'line-color':c.border,'line-width':1.2,'line-opacity':0.6,'line-dasharray':[4,3]}}),
    vector('radar-airport-ground', 'fill', 'aeroway', {filter:['==',['geometry-type'],'Polygon'],
      paint:{'fill-color':c.apron,'fill-opacity':1,'fill-antialias':false}}),
    vector('radar-runways', 'line', 'aeroway', {filter:['==',get('class'),'runway'],
      paint:{'line-color':c.runway,'line-width':['interpolate',['exponential',1.6],['zoom'],8,1.6,11,3,14,12]}}));
  for (const id of ['atlas-place-labels','atlas-water-names']) {
    layer(id).layout.visibility = labels ? 'visible' : 'none';
    layer(id).layout['text-padding'] = 18;
  }
  layer('atlas-place-labels').filter = ['step', ['zoom'], among('city'), 10, among('city','town'), 12, among('city','town','village')];
  style.layers.push(vector('radar-airports', 'symbol', 'aerodrome_label', {
    // Airfields without an IATA code are named only once the map is close enough to show them.
    filter:['step',['zoom'],['has','iata'],10,true],
    layout:{'text-field':['coalesce',get('iata'),get('icao'),get('name:latin'),get('name')],
      'text-font':['Noto Sans Regular'],'text-size':14,'text-letter-spacing':0.06,'text-padding':8,'text-max-width':9,
      'symbol-sort-key':['match',['coalesce',get('class'),''],'international',0,1]},
    paint:{'text-color':c.label,'text-halo-color':c.halo,'text-halo-width':1.8}}));
  // Measured track behind each aircraft: strongest at the aircraft, gone at its oldest point.
  style.sources['radar-trails'] = {type:'geojson',lineMetrics:true,data:{type:'FeatureCollection',features:[]}};
  const clear = c.moving.replace(/^rgb\((.*)\)$/, 'rgb($1 / 0)');
  style.layers.push({id:'radar-trails',type:'line',source:'radar-trails',layout:{'line-cap':'round','line-join':'round'},
    paint:{'line-width':2.5,'line-gradient':['interpolate',['linear'],['line-progress'],0,clear,1,c.moving]}});
  style.sources['radar-home-trail'] = {type:'geojson',data:{type:'FeatureCollection',features:[]}};
  for (const [id,color,width] of [['casing','#142f41',4],['line','#ffffff',2]]) {
    style.layers.push({id:`radar-home-trail-${id}`,type:'line',source:'radar-home-trail',
      paint:{'line-color':color,'line-width':width,'line-opacity':0.85,'line-dasharray':[2,3]}});
  }
  return style;
}

const SYMBOL_SCALE = {A1:0.8,A2:0.88,A4:1.06,A5:1.14,A7:0.9,B1:0.86};
/** Symbol size from the broadcast weight class; an aircraft that sends none keeps the standard size. */
export const radarSymbolScale = plane => SYMBOL_SCALE[plane.category] ?? 1;

/** Length of the cast shadow in pixels: the higher the reported altitude, the further it falls. Unknown stays null. */
export function radarAltitudeShadow(plane) {
  if (plane.onGround) return 0;
  const feet = plane.altitudeFeet ?? plane.geometricAltitudeFeet;
  return Number.isFinite(feet) ? 1.5 + 10 * Math.min(1, Math.max(0, feet / 42000)) : null;
}

const value = (number, unit, digits = 0) => Number.isFinite(number)
  ? `${number.toLocaleString('en', {maximumFractionDigits: digits})} ${unit}` : 'Not available';
/** Labels retain the upstream measurement reference; no inferred flight plan. */
export function radarTelemetryRows(plane) {
  return [
    ['Pressure altitude', value(plane.altitudeFeet, 'ft')],
    ['Geometric altitude · WGS84', value(plane.geometricAltitudeFeet, 'ft')],
    ['Ground speed', value(plane.groundSpeedKnots, 'kt')],
    ['Indicated airspeed', value(plane.indicatedSpeedKnots, 'kt')],
    ['True airspeed', value(plane.trueSpeedKnots, 'kt')],
    ['Mach', value(plane.mach, '', 3).trim()],
    ['Ground track · true', value(plane.trackDegrees, '°', 1)],
    ['Heading · magnetic', value(plane.magneticHeadingDegrees, '°', 1)],
    ['Heading · true / provider derived', value(plane.trueHeadingDegrees, '°', 1)],
    ['Climb / descent · barometric', value(plane.verticalRate, 'ft/min')],
    ['Climb / descent · geometric', value(plane.geometricRate, 'ft/min')],
    ['Bank angle · negative left', value(plane.rollDegrees, '°', 1)],
    ['Selected altitude · MCP/FCU', value(plane.selectedAltitudeFeet, 'ft')],
    ['Altimeter setting', value(plane.altimeterHpa, 'hPa', 1)],
    ['Wind direction · calculated', value(plane.windDirectionDegrees, '°')],
    ['Wind speed · calculated', value(plane.windSpeedKnots, 'kt')],
    ['Outside temperature · calculated', value(plane.outsideTemperatureC, '°C')],
    ['Transponder squawk', plane.squawk ?? 'Not available'],
    ['Position source', ({adsb_icao:'ADS-B',adsb_icao_nt:'ADS-B non-transponder',adsr_icao:'ADS-R',tisb_icao:'TIS-B',adsc:'ADS-C',mlat:'MLAT · multilateration',other:'Other / unspecified',mode_s:'Mode S'})[plane.positionSource] ?? 'Not available'],
  ];
}
