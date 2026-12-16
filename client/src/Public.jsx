import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import Verdict from "./components/Verdict";

const DEFAULT_POS = { lat: 15.8497, lng: 74.4977 };

function distanceKm(lat1, lng1, lat2, lng2) {
  const toRad = function (deg) {
    return (deg * Math.PI) / 180;
  };
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6371 * c;
}

function makePinIcon(color) {
  const safeColor = color || "grey";
  return L.divIcon({
    className: "pin-wrapper",
    html: '<div class="color-pin pin-' + safeColor + '"></div>',
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
}

function RecenterMap({ center }) {
  const map = useMap();

  useEffect(
    function () {
      if (center && typeof center[0] === "number" && typeof center[1] === "number") {
        // MapContainer only reads center on mount, so update view when target changes.
        map.setView(center, map.getZoom());
      }
    },
    [map, center[0], center[1]]
  );

  return null;
}

export default function Public({ t, lang }) {
  const [userPos, setUserPos] = useState(DEFAULT_POS);
  const [sources, setSources] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [statusMsg, setStatusMsg] = useState("");

  async function loadSources() {
    try {
      const res = await fetch("/api/sources");
      const data = await res.json();
      if (Array.isArray(data)) {
        setSources(data);
        if (data.length > 0 && !selectedId) {
          setSelectedId(data[0]._id);
        }
      }
    } catch (err) {
      setStatusMsg("Could not load sources.");
    }
  }

  useEffect(
    function () {
      loadSources();
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          function (pos) {
            setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          },
          function () {
            // Keep default coordinates when GPS is denied or unavailable.
          },
          { enableHighAccuracy: true, timeout: 10000 }
        );
      }
    },
    []
  );

  const withDist = [];
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    if (typeof s.lat !== "number" || typeof s.lng !== "number" || Number.isNaN(s.lat) || Number.isNaN(s.lng)) {
      continue;
    }
    const km = distanceKm(userPos.lat, userPos.lng, s.lat, s.lng);
    withDist.push({
      _id: s._id,
      name: s.name,
      type: s.type,
      village: s.village,
      lat: s.lat,
      lng: s.lng,
      shownColor: s.shownColor,
      lastTestedAt: s.lastTestedAt,
      needsVisit: s.needsVisit,
      distanceKm: km
    });
  }

  withDist.sort(function (a, b) {
    return a.distanceKm - b.distanceKm;
  });
  const nearest = withDist.slice(0, 20);

  let selected = null;
  for (let i = 0; i < nearest.length; i++) {
    if (nearest[i]._id === selectedId) {
      selected = nearest[i];
    }
  }
  if (!selected && nearest.length > 0) {
    selected = nearest[0];
  }

  function handleSpeak() {
    if (!selected || !window.speechSynthesis) {
      return;
    }
    const v = t.verdicts[selected.shownColor] || t.verdicts.grey;
    const utter = new SpeechSynthesisUtterance(selected.name + ". " + v.label + ". " + v.advice);
    utter.lang = lang === "hi" ? "hi-IN" : "en-IN";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  }

  async function handleReport(issue) {
    if (!selected) {
      return;
    }
    setStatusMsg("");
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId: selected._id, issue: issue })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.message || "Could not send report.");
        return;
      }
      setStatusMsg(t.reportThanks);
      await loadSources();
    } catch (err) {
      setStatusMsg("Network error while sending report.");
    }
  }

  const verdict = selected
    ? t.verdicts[selected.shownColor] || t.verdicts.grey
    : null;

  const mapCenter = selected
    ? [selected.lat, selected.lng]
    : [userPos.lat, userPos.lng];

  return (
    <div>
      <div className="public-header">
        <h2>{t.nearYou}</h2>
        <Link to="/ar" className="ar-link-btn">
          {t.arNav}
        </Link>
      </div>

      <div className="map-box">
        <MapContainer
          center={mapCenter}
          zoom={14}
          className="leaflet-map"
        >
          <RecenterMap center={mapCenter} />
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {nearest.map(function (s) {
            return (
              <Marker
                key={s._id}
                position={[s.lat, s.lng]}
                icon={makePinIcon(s.shownColor)}
                eventHandlers={{
                  click: function () {
                    setSelectedId(s._id);
                  }
                }}
              />
            );
          })}
        </MapContainer>
      </div>

      <ul className="source-list">
        {nearest.length === 0 && <li>{t.noSources}</li>}
        {nearest.map(function (s) {
          const isActive = selected && selected._id === s._id;
          return (
            <li
              key={s._id}
              className={isActive ? "source-item active" : "source-item"}
              onClick={function () {
                setSelectedId(s._id);
              }}
            >
              <span className={"dot pin-" + s.shownColor} />
              <strong>{s.name}</strong> ({s.type}) - {s.distanceKm.toFixed(2)} km
            </li>
          );
        })}
      </ul>

      <Verdict
        source={selected}
        t={t}
        lang={lang}
        compact={false}
        onReport={handleReport}
        statusMsg={statusMsg}
      />
    </div>
  );
}
