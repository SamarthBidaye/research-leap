const express = require("express");
const { Source, Report } = require("../models");
const { getColor } = require("../score");
const { requireWorkerAuth } = require("../middleware/auth");

const router = express.Router();

function buildSourcePayload(sourceDoc, reportsLast48h) {
  const sourcePayload = sourceDoc.toObject();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  let isOld = true;
  if (sourcePayload.lastTestedAt) {
    const age = Date.now() - new Date(sourcePayload.lastTestedAt).getTime();
    if (age <= thirtyDaysMs) {
      isOld = false;
    }
  }

  let shownColor = sourcePayload.color || "grey";
  if (isOld) {
    shownColor = "grey";
  }

  const needsVisit = reportsLast48h >= 3;
  if (needsVisit && (shownColor === "green" || shownColor === "grey")) {
    shownColor = "yellow";
  }

  sourcePayload.reportsLast48h = reportsLast48h;
  sourcePayload.shownColor = shownColor;
  sourcePayload.needsVisit = needsVisit;
  return sourcePayload;
}

async function getReportCountsLast48h() {
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const reports = await Report.find({ createdAt: { $gte: cutoff } });
  const counts = {};
  for (let i = 0; i < reports.length; i++) {
    const idStr = String(reports[i].source);
    if (!counts[idStr]) {
      counts[idStr] = 0;
    }
    counts[idStr] = counts[idStr] + 1;
  }
  return counts;
}

router.get("/sources", async function (req, res) {
  try {
    const sources = await Source.find();
    const counts = await getReportCountsLast48h();
    const result = [];
    for (let i = 0; i < sources.length; i++) {
      const idStr = String(sources[i]._id);
      result.push(buildSourcePayload(sources[i], counts[idStr] || 0));
    }
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ message: "Failed to load sources" });
  }
});

router.get("/sources/:id", async function (req, res) {
  try {
    const sourceDoc = await Source.findById(req.params.id);
    if (!sourceDoc) {
      return res.status(404).json({ message: "Source not found" });
    }
    const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const reportsLast48h = await Report.countDocuments({
      source: sourceDoc._id,
      createdAt: { $gte: cutoff }
    });
    return res.json(buildSourcePayload(sourceDoc, reportsLast48h));
  } catch (err) {
    return res.status(400).json({ message: "Invalid source id" });
  }
});

router.post("/sources", requireWorkerAuth, async function (req, res) {
  try {
    const name = req.body.name;
    const type = req.body.type;
    const village = req.body.village;
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);

    if (!name || !type || !village || Number.isNaN(lat) || Number.isNaN(lng)) {
      return res.status(400).json({ message: "Missing or invalid source fields" });
    }
    const created = await Source.create({
      name: name,
      type: type,
      village: village,
      lat: lat,
      lng: lng,
      color: "grey",
      reasons: [],
      visualSignatures: Array.isArray(req.body.visualSignatures)
        ? req.body.visualSignatures.slice(0, 5)
        : []
    });
    return res.status(201).json(buildSourcePayload(created, 0));
  } catch (err) {
    return res.status(500).json({ message: "Failed to create source" });
  }
});

router.put("/sources/:id/test", requireWorkerAuth, async function (req, res) {
  try {
    const sourceDoc = await Source.findById(req.params.id);
    if (!sourceDoc) {
      return res.status(404).json({ message: "Source not found" });
    }

    const tds = Number(req.body.tds);
    const ph = Number(req.body.ph);
    if (Number.isNaN(tds) || Number.isNaN(ph)) {
      return res.status(400).json({ message: "TDS and pH must be numbers" });
    }

    const rawAnswers = req.body.answers || {};
    const answers = {
      toilet: Boolean(rawAnswers.toilet),
      cracked: Boolean(rawAnswers.cracked),
      cloudy: Boolean(rawAnswers.cloudy),
      stagnant: Boolean(rawAnswers.stagnant),
      illness: Boolean(rawAnswers.illness)
    };

    const scored = getColor(tds, ph, answers);
    sourceDoc.tds = tds;
    sourceDoc.ph = ph;
    sourceDoc.answers = answers;
    sourceDoc.color = scored.color;
    sourceDoc.reasons = scored.reasons;
    sourceDoc.lastTestedAt = new Date();
    await sourceDoc.save();

    return res.json({ color: scored.color, reasons: scored.reasons });
  } catch (err) {
    return res.status(400).json({ message: "Failed to save test" });
  }
});

router.put("/sources/:id/photos", requireWorkerAuth, async function (req, res) {
  try {
    const sourceDoc = await Source.findById(req.params.id);
    if (!sourceDoc) {
      return res.status(404).json({ message: "Source not found" });
    }
    if (!Array.isArray(req.body.visualSignatures)) {
      return res.status(400).json({ message: "visualSignatures array is required" });
    }
    sourceDoc.visualSignatures = req.body.visualSignatures.slice(0, 5);
    await sourceDoc.save();
    return res.json({ ok: true, count: sourceDoc.visualSignatures.length });
  } catch (err) {
    return res.status(400).json({ message: "Failed to save photos" });
  }
});

module.exports = router;
