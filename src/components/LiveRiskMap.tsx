import { useEffect, useRef, useState } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, LocateFixed, Layers, List, RefreshCw, ShieldCheck, ArrowRight, Route, Info, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import './live-risk-map.css';

export type MapCell = { y: number; x: number };
type Cluster = MapCell & { id: string; band: string; level: number };
const GRID = .02;
const DHAKA: L.LatLngTuple = [23.8103,90.4125];
const colors = ['#d8a5b4','#b76b87','#91405e'];
const categories = ['Harassment','Street harassment','Verbal harassment','Unsafe transport','Stalking','Online harassment','Physical threat','Other safety concern'];
const cellAt = (lat: number, lng: number): MapCell => ({y: Math.max(-4250,Math.min(4249,Math.floor(lat/GRID))),x: Math.max(-9000,Math.min(8999,Math.floor((((lng+180)%360+360)%360-180)/GRID)))});
const center = (c: MapCell): L.LatLngTuple => [(c.y+.5)*GRID,(c.x+.5)*GRID];
const bounds = (c: MapCell): L.LatLngBoundsExpression => [[c.y*GRID,c.x*GRID],[(c.y+1)*GRID,(c.x+1)*GRID]];

type MapLibreLeafletLayer = L.Layer & { getMaplibreMap: () => { on: (event: string, handler: (event: any) => void) => void } };
type MapLibreLeafletNamespace = typeof L & { maplibreGL: (options: { style: string }) => MapLibreLeafletLayer };
type MapLibraryWindow = Window & { maplibregl?: unknown; L?: MapLibreLeafletNamespace };
let mapLibrariesPromise: Promise<void> | null = null;

function loadMapScript(src: string, ready: () => boolean): Promise<void> {
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => ready()
      ? resolve()
      : reject(new Error('The map renderer loaded without its browser API.'));
    script.onerror = () => reject(new Error('Could not load the map renderer. Check your internet connection.'));
    document.head.appendChild(script);
  });
}

function ensureMapLibraries(): Promise<void> {
  const browser = window as unknown as MapLibraryWindow;
  // The Leaflet adapter expects the same Leaflet instance on window.L.
  const leafletRuntime = (L as unknown as { default?: typeof L }).default || L;
  browser.L = leafletRuntime as MapLibreLeafletNamespace;
  if (!mapLibrariesPromise) {
    mapLibrariesPromise = (async () => {
      await loadMapScript(
        'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js',
        () => Boolean(browser.maplibregl),
      );
      await loadMapScript(
        'https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.1.4/leaflet-maplibre-gl.js',
        () => typeof browser.L?.maplibreGL === 'function',
      );
    })().catch((error) => {
      mapLibrariesPromise = null;
      throw error;
    });
  }
  return mapLibrariesPromise;
}

function MapCanvas({ clusters = [], selected, onSelect, picker = false, onPick, focus }: {clusters?: Cluster[]; selected?: MapCell | null; onSelect?: (c: Cluster) => void; picker?: boolean; onPick?: (c: MapCell) => void; focus?: Cluster | null}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<L.LayerGroup | null>(null);
  const cb = useRef({onSelect,onPick}); cb.current = {onSelect,onPick};
  const alive = useRef(false);
  const [message,setMessage] = useState('');
  const [locating,setLocating] = useState(false);
  const [tileIssue,setTileIssue] = useState(false);
  useEffect(() => {
    if (!container.current) return;
    alive.current = true;
    let disposed = false;
    let m: L.Map | null = null;
    let observer: ResizeObserver | null = null;
    const initialize = async () => {
      try {
        await ensureMapLibraries();
        if (disposed || !container.current) return;
        m = L.map(container.current, {zoomControl:true,minZoom:3,maxZoom:18,scrollWheelZoom:false,worldCopyJump:true}).setView(DHAKA,11);
        map.current = m;
        // OpenFreeMap vector tiles replace the blocked volunteer-run OSM raster endpoint.
        // This public service requires no API key; its own style supplies attribution.
        const maplibreLayer = (L as MapLibreLeafletNamespace).maplibreGL({
          style:'https://tiles.openfreemap.org/styles/liberty',
        });
        maplibreLayer.addTo(m);
        const glMap = maplibreLayer.getMaplibreMap();
        let tileErrors = 0;
        glMap.on('load',() => {
          if(alive.current) { tileErrors = 0; setTileIssue(false); }
        });
        glMap.on('error',(event: any) => {
          if(!alive.current) return;
          const message = String(event?.error?.message || '');
          if(event?.sourceId || /tile|style|glyph|sprite|network|fetch/i.test(message)) {
            tileErrors += 1;
            if(tileErrors >= 3) setTileIssue(true);
          }
        });
        layers.current = L.layerGroup().addTo(m);
        if (picker) m.on('click',(e: L.LeafletMouseEvent) => cb.current.onPick?.(cellAt(e.latlng.lat,e.latlng.lng)));
        observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => m?.invalidateSize({pan:false})) : null;
        observer?.observe(container.current);
      } catch (error) {
        if(!disposed && alive.current) {
          setTileIssue(true);
          setMessage((error as Error).message || 'The map service could not be loaded. Check your internet connection.');
        }
      }
    };
    void initialize();
    return () => {
      disposed = true;
      alive.current = false;
      observer?.disconnect();
      m?.remove();
      map.current = null;
      layers.current = null;
    };
  },[picker]);
  useEffect(() => {
    const group = layers.current; if (!group) return;
    group.clearLayers();
    if (picker && selected) L.rectangle(bounds(selected),{color:'#8e4b65',weight:2,fillOpacity:.22,interactive:false}).addTo(group);
    if (!picker) clusters.forEach(c => {
      const active = selected?.y === c.y && selected?.x === c.x;
      const rect = L.rectangle(bounds(c),{color:colors[c.level-1] || colors[0],weight:active?3:1.5,fillOpacity:active ? .50 : .24+c.level*.09});
      rect.bindTooltip(`${c.band} reporting accounts`);
      rect.on('click',()=>cb.current.onSelect?.(c));
      rect.addTo(group);
      L.circleMarker(center(c),{radius:7+c.level*3,color:'#fff',weight:2,fillColor:colors[c.level-1],fillOpacity:.95}).on('click',()=>cb.current.onSelect?.(c)).addTo(group);
    });
  },[clusters,selected,picker]);
  useEffect(()=>{if(focus) map.current?.fitBounds(bounds(focus),{padding:[24,24],maxZoom:13,animate:false});},[focus]);
  const locate = () => {
    if (!navigator.geolocation || !window.isSecureContext) {setMessage('Location needs browser permission and HTTPS or localhost. You can move the map manually.');return;}
    setLocating(true);setMessage('');
    navigator.geolocation.getCurrentPosition(p=>{
      if(!alive.current)return;
      const c=cellAt(p.coords.latitude,p.coords.longitude);
      map.current?.setView(center(c),12,{animate:false});setLocating(false);setMessage('Map centered on your approximate area.');
    },()=>{if(!alive.current)return;setLocating(false);setMessage('Location unavailable or denied. Move the map manually.');},{enableHighAccuracy:false,timeout:12000,maximumAge:60000});
  };
  return <div className="sv4-map-shell">
    <div className="sv4-map-canvas" ref={container} aria-label={picker?'Choose an approximate incident area':'Interactive community report map'}/>
    <div className="sv4-map-actions">
      <button type="button" onClick={locate} disabled={locating} title="Center on approximate location"><LocateFixed size={18}/>{locating?'Locating…':'My area'}</button>
      <button type="button" onClick={()=>{map.current?.setView(DHAKA,11,{animate:false});setMessage('');}}><RefreshCw size={16}/> Reset</button>
      {picker && <button type="button" onClick={()=>{const p=map.current?.getCenter();if(p)onPick?.(cellAt(p.lat,p.lng));}}><MapPin size={17}/> Select map center</button>}
    </div>
    {tileIssue && <p className="sv4-map-notice" role="status">Map tiles could not load. Check internet access; report data is separate.</p>}
    {message && <p className="sv4-map-notice" role="status">{message}</p>}
  </div>;
}

export function IncidentAreaPicker({value,onChange}: {value: MapCell | null; onChange:(value: MapCell | null)=>void}) {
  const [open,setOpen] = useState(false);
  return <section className="sv4-picker">
    <div className="sv4-picker-head"><span className="sv4-icon"><MapPin size={20}/></span><div><strong>Approximate map area (optional)</strong><p>Choose where the incident happened. Only a roughly 2 km grid area is saved, not a GPS pin.</p></div><button type="button" className="sv4-outline" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Close map':value?'Change area':'Choose area'}</button></div>
    {open && <><MapCanvas picker selected={value} onPick={onChange}/><p className="sv4-muted">Tap an area or use “Select map center”. My area only moves the map; it does not select or save a location. Map tiles are provided by OpenFreeMap using OpenMapTiles and OpenStreetMap data. The provider receives requests for the approximate area being viewed.</p></>}
    {value && <div className="sv4-picked"><ShieldCheck size={18}/> Approximate area selected <button type="button" onClick={()=>onChange(null)}>Clear</button></div>}
  </section>;
}

export function LiveRiskMap({onStartJourney}: {onStartJourney:()=>void}) {
  const [period,setPeriod] = useState('7d');
  const [category,setCategory] = useState('all');
  const [mode,setMode] = useState<'map'|'list'>('map');
  const [clusters,setClusters] = useState<Cluster[]>([]);
  const [selected,setSelected] = useState<Cluster|null>(null);
  const [focus,setFocus] = useState<Cluster|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0);
  const [info,setInfo] = useState(true);
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    setLoading(true);setError('');setClusters([]);setSelected(null);setFocus(null);
    apiRequest<{clusters:Cluster[]}>(`/map/clusters?period=${period}&category=${encodeURIComponent(category)}`,{signal:controller.signal})
      .then(data=>{if(active)setClusters(data.clusters);})
      .catch(e=>{if(active)setError((e as Error).message);})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;controller.abort();};
  },[period,category,refresh]);
  return <div className="sv4-page">
    <header className="sv4-hero"><div><span className="sv4-eyebrow"><MapPin size={16}/> Community awareness</span><h1>Risk map</h1><p>Explore verified community reports by approximate area.</p></div><button className="sv4-outline" type="button" onClick={()=>setInfo(!info)}><Info size={17}/> How it works</button></header>
    <div className="sv4-toolbar"><div className="sv4-segment" aria-label="Map view"><button type="button" aria-pressed={mode==='map'} onClick={()=>setMode('map')}><Layers size={17}/> Map density</button><button type="button" aria-pressed={mode==='list'} onClick={()=>setMode('list')}><List size={17}/> Areas</button></div><div className="sv4-segment" aria-label="Report time range">{[['7d','7 days'],['30d','30 days'],['all','All time']].map(([v,t])=><button key={v} type="button" aria-pressed={period===v} onClick={()=>setPeriod(v)}>{t}</button>)}</div><label className="sv4-filter">Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label><button className="sv4-outline" type="button" onClick={()=>setRefresh(n=>n+1)} disabled={loading}><RefreshCw size={16}/> Refresh</button></div>
    <div className="sv4-layout"><main className="sv4-main">
      {mode==='map'?<MapCanvas clusters={clusters} selected={selected} onSelect={setSelected} focus={focus}/>:<div className="sv4-area-list">{clusters.map((c,i)=><button type="button" key={c.id} onClick={()=>{setSelected(c);setFocus(c);setMode('map');}}><span className="sv4-icon"><MapPin size={19}/></span><span><strong>Community area {i+1}</strong><small>{c.band} reporting accounts</small></span><ArrowRight size={18}/></button>)}</div>}
      <div className="sv4-status" role="status">{loading?'Loading verified report areas…':error?`Unable to load areas: ${error}`:clusters.length?`${clusters.length} displayed community areas`:'No eligible verified report areas for these filters yet.'}</div>
      <div className="sv4-legend">{colors.map((c,i)=><span key={c}><i style={{background:c}}/>{['3–5','6–10','11+'][i]} accounts</span>)}<span>Density, not a safety score</span></div>
    </main><aside className="sv4-aside">
      {info&&<section className="sv4-card sv4-explain"><button type="button" className="sv4-close" aria-label="Close explanation" onClick={()=>setInfo(false)}><X size={18}/></button><span className="sv4-icon"><ShieldCheck size={21}/></span><h2>What this map shows</h2><p>Only verified reports with a selected area are included. At least three distinct reporting accounts must qualify in a grid cell. Missing clusters do not mean an area is safe.</p><small>Time filters refer to report submission dates. No individual pins or report descriptions appear here.</small></section>}
      <section className="sv4-card"><span className="sv4-icon"><MapPin size={20}/></span><h2>{selected?'Selected area':'Area overview'}</h2>{selected?<><div className="sv4-number">{selected.band}</div><p>Distinct reporting accounts in this approximate area.</p></>:<p>Select a shaded area to see its report density. No fabricated reports are displayed.</p>}</section>
      <section className="sv4-card sv4-journey"><span className="sv4-icon"><Route size={21}/></span><h2>Planning a journey?</h2><p>Set up your check-in with someone you trust.</p><button type="button" onClick={onStartJourney}>Safe Journey <ArrowRight size={17}/></button></section>
    </aside></div>
    <p className="sv4-footer"><ShieldCheck size={16}/> Approximate areas only. Map tile requests reveal your viewed area and IP to the tile provider. GPS is optional and never sent to the report API as exact coordinates.</p>
  </div>;
}
