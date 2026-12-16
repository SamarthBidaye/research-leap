import React from "react";

export default function Verdict({ source, t, lang, compact, onReport, statusMsg }) {
  if (!source) {
    return null;
  }

  const color = source.shownColor || "grey";
  const verdict = t.verdicts[color] || t.verdicts.grey;
  const testedText = source.lastTestedAt
    ? new Date(source.lastTestedAt).toLocaleDateString()
    : t.neverTested;

  function handleSpeak() {
    if (!window.speechSynthesis) {
      return;
    }
    const spokenText = source.name + ". " + verdict.label + ". " + verdict.advice;
    const utter = new SpeechSynthesisUtterance(spokenText);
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

  const boxClass = compact
    ? "verdict-box verdict-compact verdict-" + color
    : "verdict-box verdict-" + color;

  return (
    <div className={boxClass}>
      <h3>{source.name}</h3>
      <div className="verdict-label">{verdict.label}</div>
      <p className="verdict-advice">{verdict.advice}</p>
      <p className="verdict-date">
        {t.lastTested}: {testedText}
      </p>

      <div className="btn-row">
        <button type="button" onClick={handleSpeak}>
          {t.listen}
        </button>
      </div>

      <div className="report-section">
        <div>{t.reportProblem}:</div>
        <div className="btn-row">
          <button type="button" onClick={function () { onReport("smell"); }}>
            {t.issues.smell}
          </button>
          <button type="button" onClick={function () { onReport("color"); }}>
            {t.issues.color}
          </button>
          <button type="button" onClick={function () { onReport("illness"); }}>
            {t.issues.illness}
          </button>
          <button type="button" onClick={function () { onReport("other"); }}>
            {t.issues.other}
          </button>
        </div>
      </div>

      {statusMsg && <p className="status-msg">{statusMsg}</p>}
    </div>
  );
}
