import React, { useState } from "react";
import { Link, Route, Routes } from "react-router-dom";
import Public from "./Public";
import Worker from "./Worker";
import ArView from "./pages/ArView";
import { TEXT } from "./text";

export default function App() {
  const [lang, setLang] = useState("en");
  const t = TEXT[lang];

  function toggleLang() {
    if (lang === "en") {
      setLang("hi");
    } else if (lang === "hi") {
      setLang("mr");
    } else {
      setLang("en");
    }
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <span className="brand">{t.appTitle}</span>
        <nav className="nav-links">
          <Link to="/">{t.publicNav}</Link>
          <Link to="/ar">{t.arNav}</Link>
          <Link to="/worker">{t.workerNav}</Link>
          <button type="button" onClick={toggleLang}>
            {t.langToggle}
          </button>
        </nav>
      </header>
      <main className="main-content">
        <Routes>
          <Route path="/" element={<Public t={t} lang={lang} />} />
          <Route path="/ar" element={<ArView t={t} lang={lang} />} />
          <Route path="/worker" element={<Worker t={t} />} />
        </Routes>
      </main>
    </div>
  );
}
