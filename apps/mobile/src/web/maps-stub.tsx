// Μόνο για τον browser (npm run web): το react-native-maps δεν υποστηρίζει web, οπότε το metro.config.js
// το αντικαθιστά εδώ με χάρτη Leaflet + OpenStreetMap μέσα σε iframe (δωρεάν, χωρίς κλειδί).
// Υποστηρίζει ό,τι χρησιμοποιεί η εφαρμογή: initialRegion/region, Marker (coordinate, pinColor, title, onPress),
// onPress, onRegionChangeComplete, και ref: animateToRegion / animateCamera / fitToCoordinates.
// Στο κινητό δεν χρησιμοποιείται.
import {
  createContext,
  createElement,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type LatLng = { latitude: number; longitude: number };
type MarkerSpec = { id: string; coordinate: LatLng; pinColor?: string; title?: string; onPress?: () => void };

type Props = {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  initialRegion?: Region;
  region?: Region;
  onPress?: (e: { nativeEvent: { coordinate: LatLng } }) => void;
  onRegionChangeComplete?: (r: Region) => void;
} & Record<string, any>;

const Ctx = createContext<{ set: (m: MarkerSpec) => void; remove: (id: string) => void } | null>(null);

const HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>html,body,#m{margin:0;height:100%;width:100%}</style></head><body><div id="m"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([37.9838,23.7275],13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
var layer=L.layerGroup().addTo(map);var send=function(m){parent.postMessage(Object.assign({__cm:1},m),'*')};
map.on('click',function(e){send({type:'click',lat:e.latlng.lat,lng:e.latlng.lng})});
map.on('moveend',function(){var c=map.getCenter(),b=map.getBounds();send({type:'moveend',lat:c.lat,lng:c.lng,dlat:b.getNorth()-b.getSouth(),dlng:b.getEast()-b.getWest()})});
window.addEventListener('message',function(ev){var d=ev.data;if(!d||!d.__cm)return;
 map.invalidateSize(false);
 if(d.type==='view')map.setView([d.lat,d.lng],d.zoom,{animate:!!d.animate});
 if(d.type==='bounds')map.fitBounds([[d.s,d.w],[d.n,d.e]],{animate:!!d.animate,maxZoom:17});
 if(d.type==='fit'&&d.points.length)map.fitBounds(d.points,{padding:[30,30],maxZoom:16});
 if(d.type==='markers'){layer.clearLayers();d.markers.forEach(function(m){
  var mk=L.circleMarker([m.lat,m.lng],{radius:9,color:'#fff',weight:2,fillColor:m.color||'#E4572E',fillOpacity:1}).addTo(layer);
  if(m.title)mk.bindTooltip(m.title);
  mk.on('click',function(e){L.DomEvent.stopPropagation(e);send({type:'marker',id:m.id})});});}
});
send({type:'ready'});
</script></body></html>`;

const MapView = forwardRef<unknown, Props>(function MapView({ style, children, initialRegion, region, onPress, onRegionChangeComplete }, ref) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const [markers, setMarkers] = useState<Record<string, MarkerSpec>>({});
  const handlers = useRef({ onPress, onRegionChangeComplete, markers });
  handlers.current = { onPress, onRegionChangeComplete, markers };

  const post = useCallback((msg: object) => frame.current?.contentWindow?.postMessage({ __cm: 1, ...msg }, '*'), []);
  // Όλη η περιοχή να χωράει (fitBounds), όχι μόνο το κέντρο με ένα κατά προσέγγιση zoom
  const setView = useCallback(
    (r: Region, animate = false) =>
      post({
        type: 'bounds',
        s: r.latitude - r.latitudeDelta / 2,
        n: r.latitude + r.latitudeDelta / 2,
        w: r.longitude - r.longitudeDelta / 2,
        e: r.longitude + r.longitudeDelta / 2,
        animate,
      }),
    [post],
  );

  useImperativeHandle(
    ref,
    () => ({
      animateToRegion: (r: Region) => setView(r, true),
      animateCamera: (cam: { center?: LatLng; zoom?: number }) =>
        cam.center && post({ type: 'view', lat: cam.center.latitude, lng: cam.center.longitude, zoom: cam.zoom ?? 15, animate: true }),
      fitToCoordinates: (coords: LatLng[]) => post({ type: 'fit', points: coords.map((c) => [c.latitude, c.longitude]) }),
    }),
    [post, setView],
  );

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow || !ev.data?.__cm) return;
      const d = ev.data;
      const h = handlers.current;
      if (d.type === 'ready') setReady(true);
      else if (d.type === 'click') h.onPress?.({ nativeEvent: { coordinate: { latitude: d.lat, longitude: d.lng } } });
      else if (d.type === 'marker') h.markers[d.id]?.onPress?.();
      else if (d.type === 'moveend') h.onRegionChangeComplete?.({ latitude: d.lat, longitude: d.lng, latitudeDelta: d.dlat, longitudeDelta: d.dlng });
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // Αρχική θέση (και κάθε αλλαγή του ελεγχόμενου region)
  const start = region ?? initialRegion;
  useEffect(() => {
    if (ready && start) setView(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, region?.latitude, region?.longitude, region?.latitudeDelta]);

  useEffect(() => {
    if (!ready) return;
    post({
      type: 'markers',
      markers: Object.values(markers).map((m) => ({ id: m.id, lat: m.coordinate.latitude, lng: m.coordinate.longitude, color: m.pinColor, title: m.title })),
    });
  }, [ready, markers, post]);

  const ctx = useMemo(
    () => ({
      set: (m: MarkerSpec) => setMarkers((all) => ({ ...all, [m.id]: m })),
      remove: (id: string) =>
        setMarkers((all) => {
          const { [id]: _, ...rest } = all;
          return rest;
        }),
    }),
    [],
  );

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#dfe6dc' }, style]}>
      {createElement('iframe', { ref: frame, srcDoc: HTML, title: 'map', style: { border: 0, width: '100%', height: '100%' } })}
      <Ctx.Provider value={ctx}>{children}</Ctx.Provider>
    </View>
  );
});

export function Marker({ coordinate, pinColor, title, onPress }: { coordinate: LatLng; pinColor?: string; title?: string; onPress?: () => void }) {
  const ctx = useContext(Ctx);
  const id = useId();
  const press = useRef(onPress);
  press.current = onPress;
  useEffect(() => {
    ctx?.set({ id, coordinate, pinColor, title, onPress: () => press.current?.() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, id, coordinate.latitude, coordinate.longitude, pinColor, title]);
  useEffect(() => () => ctx?.remove(id), [ctx, id]);
  return null;
}

export const Callout = (_: Record<string, unknown>) => null;
export const PROVIDER_GOOGLE = 'google';
export default MapView;
