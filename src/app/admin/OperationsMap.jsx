import { useEffect, useRef, useState } from 'react';
import { ImageOff, MapPin, X } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const hasPoint = row => Number.isFinite(row.latitude) && Number.isFinite(row.longitude) &&
  Math.abs(row.latitude) <= 90 && Math.abs(row.longitude) <= 180 && (row.latitude !== 0 || row.longitude !== 0);

export function MediaImage({ src, label, className = '', eager = false }) {
  const [failed, fail] = useState('');
  return src && failed !== src
    ? <img className={'media-image ' + className} src={src} alt={label} loading={eager ? 'eager' : 'lazy'}
        onError={() => fail(src)} referrerPolicy="no-referrer"/>
    : <span className={'media-image media-placeholder ' + className} role="img" aria-label={src ? 'Không tải được ảnh' : 'Chưa có ảnh'}>
        <ImageOff size={18}/><span>{src ? 'Ảnh lỗi' : 'Chưa có ảnh'}</span>
      </span>;
}

export function Gallery({ entries, label = 'Thư viện ảnh' }) {
  const dialog = useRef(null);
  const [selected, setSelected] = useState(null);
  useEffect(() => {
    if (selected && !dialog.current.open) dialog.current.showModal();
  },[selected]);
  return <section aria-label={label}>
    <div className="media-grid">{entries.map(entry => <figure key={entry.id} className="panel">
      <button type="button" className="media-open" disabled={!entry.image}
        onClick={() => setSelected(entry)} aria-label={'Xem ảnh: ' + entry.name}>
        <MediaImage src={entry.image} label={entry.name}/>
      </button>
      <figcaption><strong>{entry.name}</strong>{entry.caption && <small>{entry.caption}</small>}</figcaption>
    </figure>)}</div>
    <dialog ref={dialog} className="media-dialog" onClose={() => setSelected(null)} aria-label={selected?.name}>
      <button className="icon" aria-label="Đóng ảnh" onClick={() => dialog.current.close()}><X size={18}/></button>
      {selected && <MediaImage key={selected.id} src={selected.fullImage || selected.image} label={selected.name} eager/>}
    </dialog>
  </section>;
}

function drawMarker(layer, row, index, onSelect) {
  const element = document.createElement('span');
  element.textContent = String(index + 1);
  const marker = L.marker([row.latitude,row.longitude], {
    title:row.name,
    alt:row.name,
    icon:L.divIcon({ className:'map-number', html:element, iconSize:[28,28], iconAnchor:[14,14] })
  }).addTo(layer);
  marker.on('click',() => onSelect(row.id));
  const label = document.createElement('span');
  label.textContent = row.name;
  marker.bindTooltip(label,{direction:'top',offset:[0,-11]});
  return marker;
}

export function OperationsMap({ rows, label, allowTiles = false, onPick, routeLines, selectedId, onSelect }) {
  const host = useRef(null);
  const mapRef = useRef(null);
  const layer = useRef(null);
  const markers = useRef(new Map());
  const callbacks = useRef({});
  callbacks.current = { onPick, onSelect };
  const [localSelected,setLocalSelected] = useState(null);
  const [tileError,setTileError] = useState(false);
  const tileTemplate = allowTiles ? import.meta.env.VITE_ADMIN_MAP_TILES : import.meta.env.VITE_ADMIN_PRIVATE_MAP_TILES;
  const attribution = allowTiles ? import.meta.env.VITE_ADMIN_MAP_ATTRIBUTION : import.meta.env.VITE_ADMIN_PRIVATE_MAP_ATTRIBUTION;
  const tilesEnabled = Boolean(tileTemplate && attribution);
  const geometry = JSON.stringify(rows.map(row => ({id:row.id,name:row.name,latitude:row.latitude,longitude:row.longitude})));
  const chosen = selectedId ?? localSelected;
  const select = id => {
    setLocalSelected(id);
    callbacks.current.onSelect?.(id);
  };

  useEffect(() => {
    const map = L.map(host.current,{ scrollWheelZoom:false, maxZoom:18 }).setView([16.03,108.23],11);
    mapRef.current = map;
    layer.current = L.layerGroup().addTo(map);
    if (tilesEnabled) {
      const url = new URL(tileTemplate,window.location.origin);
      if (url.protocol === 'https:' || url.origin === window.location.origin) {
        const note = document.createElement('span');
        note.textContent = attribution;
        const isOsm = url.hostname === 'tile.openstreetmap.org';
        map.attributionControl.addAttribution(isOsm
          ? '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          : note.outerHTML);
        L.tileLayer(tileTemplate,{ maxZoom:18, keepBuffer:1 })
          .on('tileerror',() => setTileError(true)).addTo(map);
      }
    }
    map.on('click',event => callbacks.current.onPick?.(event.latlng.lat,event.latlng.lng));
    const observer = new ResizeObserver(() => map.invalidateSize({pan:false}));
    observer.observe(host.current);
    return () => { observer.disconnect(); map.remove(); mapRef.current = null; };
  },[tileTemplate,attribution,tilesEnabled]);

  useEffect(() => {
    const points = JSON.parse(geometry);
    layer.current.clearLayers();
    markers.current.clear();
    points.forEach((row,index) => {
      if (hasPoint(row)) markers.current.set(row.id,drawMarker(layer.current,row,index,select));
    });
    const visible = points.filter(hasPoint);
    if (visible.length) {
      mapRef.current.fitBounds(visible.map(row => [row.latitude,row.longitude]),{padding:[24,24],maxZoom:visible.length === 1 ? 16 : 15});
    }
    const lines = routeLines ?? points.slice(1).flatMap((row,index) =>
      hasPoint(row) && hasPoint(points[index]) ? [[[points[index].latitude,points[index].longitude],[row.latitude,row.longitude]]] : []);
    if (routeLines !== undefined) lines.forEach(path => {
      if (path.length > 1) L.polyline(path,{ color:'#0f766e', weight:3, dashArray:routeLines === null ? '5 7' : null }).addTo(layer.current);
    });
  },[geometry,routeLines,tileTemplate]);

  useEffect(() => {
    for (const [id,marker] of markers.current) {
      marker.getElement()?.classList.toggle('chosen',id === chosen);
      if (id === chosen) { mapRef.current.panInside(marker.getLatLng()); marker.openTooltip(); }
    }
  },[chosen,geometry]);

  return <section className="map-panel panel" aria-label={label}>
    <div className="map-canvas" ref={host} aria-label={label}/>
    <div className="map-foot"><MapPin size={17}/><span>
      {rows.filter(hasPoint).length} / {rows.length} mục có tọa độ.
      {onPick && ' Chọn một vị trí trên bản đồ để đặt ghim.'}
      {!tilesEnabled && ' Chế độ tọa độ · lớp bản đồ nền chưa được cấu hình.'}
      {tileError && ' Một phần lớp bản đồ nền chưa tải được.'}
    </span></div>
    {rows.length > 0 && <ul className="map-legend">
      {rows.map((row,index) => <li key={row.id}><button type="button" className={chosen === row.id ? 'chosen' : ''}
        aria-pressed={chosen === row.id} onClick={() => select(row.id)}>
        <b>{index + 1}</b> {row.name}
        <small>{hasPoint(row) ? [row.latitude.toFixed(5),row.longitude.toFixed(5)].join(', ') : 'Chưa có tọa độ'}</small>
      </button></li>)}
    </ul>}
  </section>;
}
