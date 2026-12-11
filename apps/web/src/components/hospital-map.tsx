'use client';

import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { HospitalResult } from '@/lib/types';

function markerIcon(active: boolean) {
  const background = active ? '#0f5f59' : '#137c74';
  return L.divIcon({
    className: '',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50% 50% 50% 0;background:${background};transform:rotate(-45deg);box-shadow:0 2px 6px rgba(23,50,77,0.35);border:2px solid white;"><span style="transform:rotate(45deg);color:white;font-size:14px;font-weight:700;">+</span></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -28],
  });
}

function Recenter({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [map, center, zoom]);
  return null;
}

export function HospitalMap({
  center,
  zoom = 13,
  results,
  selectedId,
  onSelect,
}: {
  center: [number, number];
  zoom?: number;
  results: HospitalResult[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const attribution =
    process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ||
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

  const icons = useMemo(() => {
    const cache = new Map<string, L.DivIcon>();
    return (active: boolean) => {
      const key = active ? 'active' : 'idle';
      if (!cache.has(key)) cache.set(key, markerIcon(active));
      return cache.get(key)!;
    };
  }, []);

  return (
    <MapContainer center={center} zoom={zoom} scrollWheelZoom className="h-full w-full">
      <TileLayer url={tileUrl} attribution={attribution} />
      <Recenter center={center} zoom={zoom} />
      {results.map((hospital) => (
        <Marker
          key={hospital.id}
          position={[hospital.lat, hospital.lng]}
          icon={icons(hospital.id === selectedId)}
          eventHandlers={{ click: () => onSelect(hospital.id) }}
        >
          <Popup>
            <strong>{hospital.name}</strong>
            {hospital.address ? (
              <>
                <br />
                <span>{hospital.address}</span>
              </>
            ) : null}
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
