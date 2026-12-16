import React, { useEffect, useState } from "react";
import { extractSignatureFromFile, extractSignatureFromVideo } from "./visualMatch";

const MAX_ANGLE_PHOTOS = 5;

const STORAGE_KEY = "jalsuraksha_worker";

function loadSavedSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (parsed && parsed.token && parsed.worker) {
      return parsed;
    }
  } catch (err) {
    // Ignore invalid stored session.
  }
  return null;
}

function getPasswordStrength(pw) {
  if (!pw) {
    return { score: 0, key: "weak" };
  }
  let score = 0;
  if (pw.length >= 6) {
    score = score + 1;
  }
  if (pw.length >= 10) {
    score = score + 1;
  }
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) {
    score = score + 1;
  }
  if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) {
    score = score + 1;
  }
  if (score <= 1) {
    return { score: 1, key: "weak" };
  }
  if (score === 2) {
    return { score: 2, key: "fair" };
  }
  if (score === 3) {
    return { score: 3, key: "good" };
  }
  return { score: 4, key: "strong" };
}

function distanceMeters(lat1, lng1, lat2, lng2) {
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
  return 6371000 * c;
}

export default function Worker({ t }) {
  const [session, setSession] = useState(loadSavedSession);
  const [authMode, setAuthMode] = useState("login");
  const [workerName, setWorkerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authInfo, setAuthInfo] = useState("");

  const [sources, setSources] = useState([]);
  const [lat, setLat] = useState("15.8497");
  const [lng, setLng] = useState("74.4977");
  const [selectedSourceId, setSelectedSourceId] = useState("NEW");

  const [name, setName] = useState("");
  const [type, setType] = useState("borewell");
  const [village, setVillage] = useState("");
  const [tds, setTds] = useState("");
  const [ph, setPh] = useState("");
  const [visualSignatures, setVisualSignatures] = useState([]);
  const [photoThumbs, setPhotoThumbs] = useState([]);
  const [cameraStream, setCameraStream] = useState(null);
  const [answers, setAnswers] = useState({
    toilet: false,
    cracked: false,
    cloudy: false,
    stagnant: false,
    illness: false
  });
  const [resultMsg, setResultMsg] = useState("");

  async function fetchSources() {
    try {
      const res = await fetch("/api/sources");
      const data = await res.json();
      if (Array.isArray(data)) {
        setSources(data);
      }
    } catch (err) {
      setResultMsg("Could not load sources.");
    }
  }

  useEffect(
    function () {
      if (session) {
        fetchSources();
      }
    },
    [session]
  );

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError("");
    setAuthInfo("");

    if (authMode === "forgot") {
      try {
        const res = await fetch("/api/workers/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email, newPassword: password })
        });
        const data = await res.json();
        if (!res.ok) {
          setAuthError(data.message || "Could not reset password.");
          return;
        }
        setPassword("");
        setAuthMode("login");
        setAuthInfo(data.message || "Password updated. Please log in.");
      } catch (err) {
        setAuthError("Network error while resetting password.");
      }
      return;
    }

    const endpoint = authMode === "register" ? "/api/workers/register" : "/api/workers/login";
    const payload =
      authMode === "register"
        ? {
            name: workerName,
            email: email,
            password: password
          }
        : {
            email: email,
            password: password
          };

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.message || "Authentication failed.");
        return;
      }
      const nextSession = { token: data.token, worker: data.worker };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
      setSession(nextSession);
      setPassword("");
    } catch (err) {
      setAuthError("Network error during authentication.");
    }
  }

  function handleLogout() {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
    setResultMsg("");
    setAuthError("");
  }

  function handleCaptureGps() {
    setResultMsg("");
    if (!navigator.geolocation) {
      setResultMsg("Geolocation is not supported.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        setLat(String(pos.coords.latitude.toFixed(6)));
        setLng(String(pos.coords.longitude.toFixed(6)));
      },
      function () {
        setResultMsg("Could not read GPS location.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  useEffect(
    function () {
      const videoEl = document.getElementById("worker-cam-video");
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

  async function handleOpenCamera() {
    setResultMsg("");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setResultMsg("Camera is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" }
      });
      setCameraStream(stream);
    } catch (err) {
      setResultMsg("Could not open camera. Please allow camera access.");
    }
  }

  function handleCloseCamera() {
    setCameraStream(null);
  }

  function handleCaptureAngle() {
    if (visualSignatures.length >= MAX_ANGLE_PHOTOS) {
      return;
    }
    const videoEl = document.getElementById("worker-cam-video");
    const sig = extractSignatureFromVideo(videoEl);
    if (!sig) {
      return;
    }
    const thumbCanvas = document.createElement("canvas");
    thumbCanvas.width = 96;
    thumbCanvas.height = 96;
    thumbCanvas.getContext("2d").drawImage(videoEl, 0, 0, 96, 96);
    const thumbUrl = thumbCanvas.toDataURL("image/jpeg", 0.6);

    setVisualSignatures(visualSignatures.concat([sig]));
    setPhotoThumbs(photoThumbs.concat([thumbUrl]));
  }

  async function handlePhotoSelect(e) {
    const files = Array.from(e.target.files || []).slice(0, MAX_ANGLE_PHOTOS);
    if (files.length === 0) {
      return;
    }
    try {
      const nextSignatures = visualSignatures.slice();
      const nextThumbs = photoThumbs.slice();
      for (let i = 0; i < files.length; i++) {
        if (nextSignatures.length >= MAX_ANGLE_PHOTOS) {
          break;
        }
        const sig = await extractSignatureFromFile(files[i]);
        if (sig) {
          nextSignatures.push(sig);
          nextThumbs.push(URL.createObjectURL(files[i]));
        }
      }
      setVisualSignatures(nextSignatures);
      setPhotoThumbs(nextThumbs);
    } catch (err) {
      setResultMsg("Could not process selected photo.");
    }
  }

  function handleClearPhotos() {
    setVisualSignatures([]);
    setPhotoThumbs([]);
  }

  function toggleAnswer(key) {
    setAnswers({
      toilet: key === "toilet" ? !answers.toilet : answers.toilet,
      cracked: key === "cracked" ? !answers.cracked : answers.cracked,
      cloudy: key === "cloudy" ? !answers.cloudy : answers.cloudy,
      stagnant: key === "stagnant" ? !answers.stagnant : answers.stagnant,
      illness: key === "illness" ? !answers.illness : answers.illness
    });
  }

  async function handleSaveTest(e) {
    e.preventDefault();
    if (!session) {
      return;
    }
    setResultMsg("");
    try {
      let targetId = selectedSourceId;
      if (targetId === "NEW") {
        const createRes = await fetch("/api/sources", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify({
            name: name,
            type: type,
            village: village,
            lat: Number(lat),
            lng: Number(lng),
            visualSignatures: visualSignatures
          })
        });
        const created = await createRes.json();
        if (createRes.status === 401) {
          handleLogout();
          setAuthError(created.message || "Session expired. Please log in again.");
          return;
        }
        if (!createRes.ok) {
          setResultMsg(created.message || "Could not create source.");
          return;
        }
        targetId = created._id;
        setName("");
        setVillage("");
      } else if (visualSignatures.length > 0) {
        await fetch("/api/sources/" + targetId + "/photos", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.token
          },
          body: JSON.stringify({ visualSignatures: visualSignatures })
        });
      }

      const testRes = await fetch("/api/sources/" + targetId + "/test", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + session.token
        },
        body: JSON.stringify({
          tds: Number(tds),
          ph: Number(ph),
          answers: answers
        })
      });
      const tested = await testRes.json();
      if (testRes.status === 401) {
        handleLogout();
        setAuthError(tested.message || "Session expired. Please log in again.");
        return;
      }
      if (!testRes.ok) {
        setResultMsg(tested.message || "Could not save check.");
        return;
      }

      setVisualSignatures([]);
      setPhotoThumbs([]);
      setCameraStream(null);
      setResultMsg(t.savedResult + ": " + String(tested.color).toUpperCase());
      await fetchSources();
    } catch (err) {
      setResultMsg("Error saving check.");
    }
  }

  if (!session) {
    return (
      <form className="auth-card" onSubmit={handleAuthSubmit}>
        <div className="auth-header">
          <h2>{t.workerTitle}</h2>
          <p className="auth-subtitle">{t.authSubtitle}</p>
        </div>

        <div className="auth-tabs">
          <button
            type="button"
            className={authMode === "login" ? "tab-btn active" : "tab-btn"}
            onClick={function () {
              setAuthMode("login");
              setAuthError("");
              setAuthInfo("");
            }}
          >
            {t.loginTab}
          </button>
          <button
            type="button"
            className={authMode === "register" ? "tab-btn active" : "tab-btn"}
            onClick={function () {
              setAuthMode("register");
              setAuthError("");
              setAuthInfo("");
            }}
          >
            {t.registerTab}
          </button>
        </div>

        {authMode === "register" && (
          <div>
            <label>{t.workerName}</label>
            <input
              type="text"
              placeholder="e.g. Asha Patil"
              value={workerName}
              onChange={function (e) { setWorkerName(e.target.value); }}
              required
            />
          </div>
        )}

        <label>{t.email}</label>
        <input
          type="email"
          placeholder="worker@example.com"
          value={email}
          onChange={function (e) { setEmail(e.target.value); }}
          required
        />

        <label>{authMode === "forgot" ? t.newPassword : t.password}</label>
        <div className="password-wrap">
          <input
            type={showPassword ? "text" : "password"}
            placeholder="••••••••"
            value={password}
            onChange={function (e) { setPassword(e.target.value); }}
            required
          />
          <button
            type="button"
            className="eye-btn"
            aria-label={showPassword ? t.hidePassword : t.showPassword}
            title={showPassword ? t.hidePassword : t.showPassword}
            onClick={function () { setShowPassword(!showPassword); }}
          >
            {showPassword ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                <line x1="1" y1="1" x2="23" y2="23" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        </div>

        {(authMode === "register" || authMode === "forgot") && password.length > 0 && (function () {
          const strength = getPasswordStrength(password);
          const strengthText =
            strength.key === "strong"
              ? t.strengthStrong
              : strength.key === "good"
                ? t.strengthGood
                : strength.key === "fair"
                  ? t.strengthFair
                  : t.strengthWeak;
          return (
            <div className="strength-box">
              <div className="strength-bars">
                {[1, 2, 3, 4].map(function (idx) {
                  return (
                    <span
                      key={idx}
                      className={idx <= strength.score ? "strength-bar " + strength.key : "strength-bar"}
                    />
                  );
                })}
              </div>
              <div className="strength-text">
                {t.strengthLabel}: {strengthText}
              </div>
            </div>
          );
        })()}

        <button type="submit" className="auth-submit">
          {authMode === "register"
            ? t.registerBtn
            : authMode === "forgot"
              ? t.resetBtn
              : t.loginBtn}
        </button>

        <div className="auth-footer">
          {authMode === "login" && (
            <button
              type="button"
              className="link-btn"
              onClick={function () {
                setAuthMode("forgot");
                setAuthError("");
                setAuthInfo("");
                setPassword("");
              }}
            >
              {t.forgotLink}
            </button>
          )}
          {authMode === "forgot" && (
            <button
              type="button"
              className="link-btn"
              onClick={function () {
                setAuthMode("login");
                setAuthError("");
                setAuthInfo("");
                setPassword("");
              }}
            >
              {t.backToLogin}
            </button>
          )}
        </div>

        {authError && <div className="auth-alert auth-error">{authError}</div>}
        {authInfo && <div className="auth-alert auth-success">{authInfo}</div>}
      </form>
    );
  }

  const numLat = Number(lat);
  const numLng = Number(lng);
  const nearbySources = [];
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    const dist = distanceMeters(numLat, numLng, s.lat, s.lng);
    if (!Number.isNaN(dist) && dist <= 150) {
      nearbySources.push(s);
    }
  }

  const needsVisitList = [];
  for (let i = 0; i < sources.length; i++) {
    if (sources[i].needsVisit) {
      needsVisitList.push(sources[i]);
    }
  }

  return (
    <div>
      <div className="card btn-row" style={{ justifyContent: "space-between" }}>
        <span>
          {t.loggedInAs}: <strong>{session.worker.name}</strong> ({session.worker.email})
        </span>
        <button type="button" onClick={handleLogout}>
          {t.logoutBtn}
        </button>
      </div>

      <h2>{t.workerTitle}</h2>

      <form className="card" onSubmit={handleSaveTest}>
        <div className="btn-row">
          <button type="button" onClick={handleCaptureGps}>
            {t.captureGps}
          </button>
        </div>

        <div className="coord-row">
          <div>
            <label>{t.lat}</label>
            <input
              type="number"
              step="any"
              value={lat}
              onChange={function (e) { setLat(e.target.value); }}
              required
            />
          </div>
          <div>
            <label>{t.lng}</label>
            <input
              type="number"
              step="any"
              value={lng}
              onChange={function (e) { setLng(e.target.value); }}
              required
            />
          </div>
        </div>

        <label>{t.chooseSource}</label>
        <select
          value={selectedSourceId}
          onChange={function (e) { setSelectedSourceId(e.target.value); }}
        >
          <option value="NEW">{t.newSourceOption}</option>
          {nearbySources.map(function (s) {
            return (
              <option key={s._id} value={s._id}>
                {s.name} ({s.type})
              </option>
            );
          })}
        </select>

        {selectedSourceId === "NEW" && (
          <div className="new-source-fields">
            <label>{t.sourceName}</label>
            <input
              type="text"
              value={name}
              onChange={function (e) { setName(e.target.value); }}
              required
            />

            <label>{t.sourceType}</label>
            <select
              value={type}
              onChange={function (e) { setType(e.target.value); }}
            >
              <option value="pond">pond</option>
              <option value="well">well</option>
              <option value="borewell">borewell</option>
              <option value="tap">tap</option>
              <option value="handpump">handpump</option>
              <option value="river">river</option>
            </select>

            <label>{t.village}</label>
            <input
              type="text"
              value={village}
              onChange={function (e) { setVillage(e.target.value); }}
              required
            />
          </div>
        )}

        <label>{t.tds}</label>
        <input
          type="number"
          value={tds}
          onChange={function (e) { setTds(e.target.value); }}
          required
        />

        <label>{t.ph}</label>
        <input
          type="number"
          step="0.1"
          value={ph}
          onChange={function (e) { setPh(e.target.value); }}
          required
        />

        <label>{t.photosLabel}</label>
        <div className="btn-row">
          {!cameraStream ? (
            <button type="button" onClick={handleOpenCamera}>
              {t.openCamera}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCaptureAngle}
                disabled={visualSignatures.length >= MAX_ANGLE_PHOTOS}
              >
                {t.captureAngle} ({visualSignatures.length}/{MAX_ANGLE_PHOTOS})
              </button>
              <button type="button" className="tab-btn" onClick={handleCloseCamera}>
                {t.closeCamera}
              </button>
            </>
          )}
          {visualSignatures.length > 0 && (
            <button type="button" className="tab-btn" onClick={handleClearPhotos}>
              {t.clearPhotos}
            </button>
          )}
        </div>

        {cameraStream && (
          <div className="worker-cam-box">
            <video id="worker-cam-video" className="worker-cam-video" autoPlay playsInline muted />
          </div>
        )}

        <input
          type="file"
          accept="image/*"
          multiple
          onChange={handlePhotoSelect}
          style={{ marginTop: "8px" }}
        />

        {photoThumbs.length > 0 && (
          <div className="photo-thumbs">
            {photoThumbs.map(function (src, index) {
              return (
                <div key={index} className="photo-thumb-item">
                  <img src={src} alt={"Angle " + (index + 1)} />
                </div>
              );
            })}
          </div>
        )}

        {visualSignatures.length > 0 && (
          <p className="status-msg">
            {visualSignatures.length} {t.photosReady}
          </p>
        )}

        <div className="checks-box">
          {Object.keys(t.questions).map(function (key) {
            return (
              <label key={key} className="check-row">
                <input
                  type="checkbox"
                  checked={Boolean(answers[key])}
                  onChange={function () { toggleAnswer(key); }}
                />
                <span>{t.questions[key]}</span>
              </label>
            );
          })}
        </div>

        <button type="submit">{t.saveTest}</button>
        {resultMsg && <p className="status-msg">{resultMsg}</p>}
      </form>

      <div className="card">
        <h3>{t.needsVisitTitle}</h3>
        {needsVisitList.length === 0 && <p>-</p>}
        <ul>
          {needsVisitList.map(function (s) {
            return (
              <li key={s._id}>
                <strong>{s.name}</strong> ({s.village}) - {s.reportsLast48h} reports
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
