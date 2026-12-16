import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Verdict from "../components/Verdict";
import {
  angleDifference,
  bearingDegrees,
  distanceInMeters,
  getCompassHeading
} from "../geo";
import { findBestVisualMatch } from "../visualMatch";

const MAX_AR_DISTANCE_METERS = 150;
const MAX_VISUAL_FALLBACK_METERS = 500;
const MAX_SAFE_DISTANCE_METERS = 1000;
const CAMERA_FOV_DEGREES = 60;
const COLOR_HEX = {
  green: "#1d7f4a",
  yellow: "#e2a400",
  red: "#c23b2e",
  grey: "#5f6e75"
};

function getDemoPosition(sourceList) {
  // Demo mode places the user ~20 m south of the first source for indoor testing.
  if (!sourceList || sourceList.length === 0) {
    return { lat: 15.8495, lng: 74.4977, accuracy: 5 };
  }
  const first = sourceList[0];
  return {
    lat: first.lat - 0.00018,
    lng: first.lng,
    accuracy: 5
  };
}

function findNearbySources(sourceList, position, heading, maxMeters) {
  const nearby = [];
  if (!position) {
    return nearby;
  }
  for (let i = 0; i < sourceList.length; i++) {
    const source = sourceList[i];
    if (typeof source.lat !== "number" || typeof source.lng !== "number") {
      continue;
    }
    const distance = distanceInMeters(position.lat, position.lng, source.lat, source.lng);
    if (distance <= maxMeters) {
      const bearing = bearingDegrees(position.lat, position.lng, source.lat, source.lng);
      let relativeAngle = 0;
      let inView = false;
      if (heading !== null) {
        relativeAngle = angleDifference(bearing, heading);
        inView = Math.abs(relativeAngle) <= CAMERA_FOV_DEGREES / 2;
      }
      nearby.push({
        source: source,
        distance: Math.round(distance),
        bearing: bearing,
        relativeAngle: relativeAngle,
        leftPercent: 50 + (relativeAngle / CAMERA_FOV_DEGREES) * 100,
        inView: inView
      });
    }
  }
  nearby.sort(function (a, b) {
    return a.distance - b.distance;
  });
  return nearby;
}

function findNearestSafeSource(sourceList, position) {
  if (!position) {
    return null;
  }
  let best = null;
  for (let i = 0; i < sourceList.length; i++) {
    const source = sourceList[i];
    if (source.shownColor !== "green") {
      continue;
    }
    const distance = distanceInMeters(position.lat, position.lng, source.lat, source.lng);
    if (distance <= MAX_SAFE_DISTANCE_METERS) {
      if (!best || distance < best.distance) {
        best = {
          source: source,
          distance: Math.round(distance),
          bearing: bearingDegrees(position.lat, position.lng, source.lat, source.lng)
        };
      }
    }
  }
  return best;
}

function speakSelectedVerdict(source, t, lang) {
  if (!source || !window.speechSynthesis) {
    return;
  }
  const color = source.shownColor || "grey";
  const verdict = t.verdicts[color] || t.verdicts.grey;
  const utter = new SpeechSynthesisUtterance(source.name + ". " + verdict.label + ". " + verdict.advice);
  if (lang === "hi") {
    utter.lang = "hi-IN";
  } else if (lang === "mr") {
    utter.lang = "mr-IN";
  } else {
    utter.lang = "en-IN";
  }
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

export default function ArView({ t, lang }) {
  const navigate = useNavigate();
  const [arStarted, setArStarted] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [cameraError, setCameraError] = useState("");
  const [compassDenied, setCompassDenied] = useState(false);

  const [sourceList, setSourceList] = useState([]);
  const [position, setPosition] = useState(null);
  const [heading, setHeading] = useState(null);
  const [manualSelectedId, setManualSelectedId] = useState(null);
  const [visualMatch, setVisualMatch] = useState(null);
  const [lastSpokenId, setLastSpokenId] = useState(null);
  const [statusMsg, setStatusMsg] = useState("");

  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoHeading, setDemoHeading] = useState(0);

  async function loadSources() {
    try {
      const res = await fetch("/api/sources");
      const data = await res.json();
      if (Array.isArray(data)) {
        setSourceList(data);
      }
    } catch (err) {
      setStatusMsg("Could not load sources.");
    }
  }

  useEffect(function () {
    loadSources();
    const timer = setInterval(loadSources, 60000);
    return function () {
      clearInterval(timer);
    };
  }, []);

  useEffect(
    function () {
      const videoEl = document.getElementById("ar-video");
      if (videoEl && cameraStream) {
        videoEl.srcObject = cameraStream;
      }
      return function () {
        if (cameraStream) {
          const tracks = cameraStream.getTracks();
          for (let i = 0; i < tracks.length; i++) {
            tracks[i].stop();
          }
        }
      };
    },
    [cameraStream]
  );

  useEffect(
    function () {
      if (!arStarted || isDemoMode) {
        return;
      }
      let watchId = null;
      let hasFix = false;

      function onPositionSuccess(pos) {
        hasFix = true;
        setPosition({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy)
        });
      }

      function onPositionFallback() {
        if (hasFix) {
          return;
        }
        // Fall back to default coordinates so AR never hangs indoors or on desktop.
        setPosition({ lat: 15.8497, lng: 74.4977, accuracy: 999 });
        setStatusMsg(t.weakLocation);
      }

      const fallbackTimer = setTimeout(onPositionFallback, 5000);

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          onPositionSuccess,
          onPositionFallback,
          { enableHighAccuracy: false, maximumAge: 60000, timeout: 4500 }
        );
        watchId = navigator.geolocation.watchPosition(
          onPositionSuccess,
          function () {},
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
        );
      } else {
        onPositionFallback();
      }

      let lastHeading = null;
      function handleOrientation(event) {
        const nextHeading = getCompassHeading(event);
        if (nextHeading === null) {
          return;
        }
        // Ignore tiny compass jitter under 3 degrees so labels stay steady.
        if (lastHeading !== null && Math.abs(angleDifference(nextHeading, lastHeading)) < 3) {
          return;
        }
        lastHeading = nextHeading;
        setHeading(Math.round(nextHeading));
      }

      const eventName = "ondeviceorientationabsolute" in window
        ? "deviceorientationabsolute"
        : "deviceorientation";
      window.addEventListener(eventName, handleOrientation);

      return function () {
        clearTimeout(fallbackTimer);
        if (watchId !== null && navigator.geolocation) {
          navigator.geolocation.clearWatch(watchId);
        }
        window.removeEventListener(eventName, handleOrientation);
      };
    },
    [arStarted, isDemoMode]
  );

  async function handleStartAr() {
    setCameraError("");
    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
      try {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== "granted") {
          setCompassDenied(true);
        }
      } catch (err) {
        setCompassDenied(true);
      }
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(t.allowCamera);
      setArStarted(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" }
      });
      setCameraStream(stream);
      setArStarted(true);
    } catch (err) {
      setCameraError(t.allowCamera);
      setArStarted(true);
    }
  }

  async function handleReport(issue) {
    if (!selectedSource) {
      return;
    }
    setStatusMsg("");
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId: selectedSource._id, issue: issue })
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

  const activePosition = isDemoMode ? getDemoPosition(sourceList) : position;
  const activeHeading = isDemoMode ? demoHeading : heading;
  let nearbySources = findNearbySources(sourceList, activePosition, activeHeading, MAX_AR_DISTANCE_METERS);
  if (nearbySources.length === 0 && activePosition) {
    nearbySources = findNearbySources(sourceList, activePosition, activeHeading, MAX_VISUAL_FALLBACK_METERS);
  }
  const inViewSources = [];
  for (let i = 0; i < nearbySources.length; i++) {
    if (nearbySources[i].inView) {
      inViewSources.push(nearbySources[i]);
    }
  }

  useEffect(
    function () {
      if (!arStarted || isDemoMode || nearbySources.length === 0) {
        setVisualMatch(null);
        return;
      }
      const timer = setInterval(function () {
        const videoEl = document.getElementById("ar-video");
        const matched = findBestVisualMatch(videoEl, nearbySources);
        if (matched) {
          setVisualMatch({
            sourceId: matched.source._id,
            score: Math.round(matched.score * 100)
          });
        } else {
          setVisualMatch(null);
        }
      }, 800);
      return function () {
        clearInterval(timer);
      };
    },
    [arStarted, isDemoMode, nearbySources.length, activePosition]
  );

  let selectedItem = null;
  for (let i = 0; i < nearbySources.length; i++) {
    if (nearbySources[i].source._id === manualSelectedId) {
      selectedItem = nearbySources[i];
    }
  }
  if (!selectedItem && visualMatch) {
    for (let i = 0; i < nearbySources.length; i++) {
      if (nearbySources[i].source._id === visualMatch.sourceId) {
        selectedItem = nearbySources[i];
      }
    }
  }
  if (!selectedItem && inViewSources.length > 0) {
    selectedItem = inViewSources[0];
  }
  const selectedSource = selectedItem ? selectedItem.source : null;

  useEffect(
    function () {
      if (!selectedSource || selectedSource._id === lastSpokenId) {
        return;
      }
      setLastSpokenId(selectedSource._id);
      speakSelectedVerdict(selectedSource, t, lang);
      if (selectedSource.shownColor === "red" && navigator.vibrate) {
        navigator.vibrate([200, 100, 200]);
      }
    },
    [selectedSource, lastSpokenId, lang]
  );

  const safeTarget = selectedSource && selectedSource.shownColor !== "green"
    ? findNearestSafeSource(sourceList, activePosition)
    : null;
  const arrowAngle = safeTarget && activeHeading !== null
    ? Math.round(angleDifference(safeTarget.bearing, activeHeading))
    : 0;

  if (!arStarted) {
    return (
      <div className="card ar-start-card">
        <h2>{t.arNav}</h2>
        <p>{t.arPrompt}</p>
        <button type="button" className="ar-start-btn" onClick={handleStartAr}>
          {t.startAr}
        </button>
      </div>
    );
  }

  const showFallbackList =
    nearbySources.length > 0 &&
    (compassDenied || activeHeading === null || inViewSources.length === 0);

  return (
    <div className="ar-screen">
      <video id="ar-video" className="ar-video" autoPlay playsInline muted />

      <div className="ar-overlay">
        <div className="ar-top-bar">
          <button type="button" className="ar-exit-btn" onClick={function () { navigate("/"); }}>
            {t.closeAr}
          </button>
          <label className="ar-demo-toggle">
            <input
              type="checkbox"
              checked={isDemoMode}
              onChange={function (e) { setIsDemoMode(e.target.checked); }}
            />
            <span>{t.demoMode}</span>
          </label>
        </div>

        {activePosition && (
          <div className="ar-gps-pill">
            GPS: ±{activePosition.accuracy} m
            {activePosition.accuracy > 30 ? " - " + t.weakLocation : ""}
          </div>
        )}

        {visualMatch && (
          <div className="ar-gps-pill">
            {t.visualMatchLabel}: {visualMatch.score}%
          </div>
        )}

        {cameraError && <div className="ar-banner">{cameraError}</div>}
        {compassDenied && <div className="ar-banner">{t.allowMotion}</div>}

        {isDemoMode && (
          <div className="ar-demo-bar">
            <span>{t.demoHeading}: {demoHeading}°</span>
            <input
              type="range"
              min="0"
              max="359"
              value={demoHeading}
              onChange={function (e) { setDemoHeading(Number(e.target.value)); }}
            />
          </div>
        )}

        {inViewSources.map(function (item) {
          const color = item.source.shownColor || "grey";
          const isSelected = selectedSource && selectedSource._id === item.source._id;
          return (
            <button
              key={item.source._id}
              type="button"
              className={isSelected ? "ar-label selected" : "ar-label"}
              style={{ left: item.leftPercent + "%" }}
              onClick={function () { setManualSelectedId(item.source._id); }}
            >
              <span
                className="ar-label-dot"
                style={{ backgroundColor: COLOR_HEX[color] || COLOR_HEX.grey }}
              />
              <span>
                {item.source.name} ({item.distance} m)
              </span>
            </button>
          );
        })}

        {showFallbackList && (
          <div className="ar-fallback-list">
            <div className="ar-fallback-title">{t.nearbyFallbackTitle}</div>
            {nearbySources.map(function (item) {
              const color = item.source.shownColor || "grey";
              return (
                <button
                  key={item.source._id}
                  type="button"
                  className="ar-fallback-item"
                  onClick={function () { setManualSelectedId(item.source._id); }}
                >
                  <span
                    className="ar-label-dot"
                    style={{ backgroundColor: COLOR_HEX[color] || COLOR_HEX.grey }}
                  />
                  <span>
                    {item.source.name} - {item.distance} {t.metresAway}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {!activePosition && (
          <div className="ar-empty-box">
            <p>{t.gettingLocation}</p>
          </div>
        )}

        {activePosition && nearbySources.length === 0 && (
          <div className="ar-empty-box">
            <p>{t.noSourceNearby}</p>
            <button type="button" onClick={function () { navigate("/"); }}>
              {t.openMap}
            </button>
          </div>
        )}

        {selectedSource && (
          <div className="ar-bottom-card">
            {selectedSource.shownColor !== "green" && (
              <div className="ar-wayfind-row">
                {safeTarget ? (
                  <>
                    <span
                      className="ar-arrow"
                      style={{ transform: "rotate(" + arrowAngle + "deg)" }}
                    >
                      ↑
                    </span>
                    <span>
                      {t.nearestSafeWater}: {safeTarget.source.name}, {safeTarget.distance} m
                    </span>
                  </>
                ) : (
                  <span>{t.noSafeWater}</span>
                )}
              </div>
            )}
            <Verdict
              source={selectedSource}
              t={t}
              lang={lang}
              compact={true}
              onReport={handleReport}
              statusMsg={statusMsg}
            />
          </div>
        )}
      </div>
    </div>
  );
}
