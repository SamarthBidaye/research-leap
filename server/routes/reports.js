const express = require("express");
const { Source, Report } = require("../models");

const router = express.Router();
const recentReportTimes = {};

router.post("/reports", async function (req, res) {
  try {
    const sourceId = req.body.sourceId;
    const issue = req.body.issue;
    const allowedIssues = ["smell", "color", "illness", "other"];

    if (!sourceId || allowedIssues.indexOf(issue) === -1) {
      return res.status(400).json({ message: "Valid sourceId and issue are required" });
    }

    const sourceDoc = await Source.findById(sourceId);
    if (!sourceDoc) {
      return res.status(404).json({ message: "Source not found" });
    }

    const ip = req.ip || "unknown";
    const key = ip + ":" + String(sourceId);
    const lastTime = recentReportTimes[key] || 0;
    const tenMinutesMs = 10 * 60 * 1000;

    if (Date.now() - lastTime < tenMinutesMs) {
      return res.status(429).json({ message: "Please wait 10 minutes before reporting again" });
    }

    recentReportTimes[key] = Date.now();
    await Report.create({ source: sourceDoc._id, issue: issue });
    return res.status(201).json({ ok: true });
  } catch (err) {
    return res.status(400).json({ message: "Failed to submit report" });
  }
});

module.exports = router;
