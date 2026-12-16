require("dotenv").config();
const mongoose = require("mongoose");
const { Source, Report } = require("./models");

const BASE_LAT = 15.8497;
const BASE_LNG = 74.4977;

async function seed() {
  const mongoUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/jalsuraksha";
  await mongoose.connect(mongoUri);
  await Report.deleteMany({});
  await Source.deleteMany({});

  const now = Date.now();
  const fortyDaysAgo = new Date(now - 40 * 24 * 60 * 60 * 1000);
  const twoDaysAgo = new Date(now - 2 * 24 * 60 * 60 * 1000);
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000);

  const sources = await Source.insertMany([
    {
      name: "Village School Tap",
      type: "tap",
      village: "Hundekari",
      lat: BASE_LAT + 0.002,
      lng: BASE_LNG + 0.001,
      tds: 210,
      ph: 7.2,
      answers: { toilet: false, cracked: false, cloudy: false, stagnant: false, illness: false },
      color: "green",
      reasons: [],
      lastTestedAt: twoDaysAgo
    },
    {
      name: "Temple Borewell",
      type: "borewell",
      village: "Hundekari",
      lat: BASE_LAT - 0.003,
      lng: BASE_LNG + 0.002,
      tds: 620,
      ph: 7.4,
      answers: { toilet: false, cracked: true, cloudy: false, stagnant: false, illness: false },
      color: "yellow",
      reasons: ["TDS is above 500 ppm", "Cracked or dirty platform"],
      lastTestedAt: twoDaysAgo
    },
    {
      name: "East Tank Handpump",
      type: "handpump",
      village: "Hundekari",
      lat: BASE_LAT + 0.004,
      lng: BASE_LNG - 0.003,
      tds: 1180,
      ph: 6.2,
      answers: { toilet: true, cracked: true, cloudy: true, stagnant: false, illness: false },
      color: "red",
      reasons: [
        "TDS is above 1000 ppm",
        "pH is outside 6.5 to 8.5",
        "Toilet or septic tank within 15 m",
        "Cracked or dirty platform",
        "Cloudy or smelly water"
      ],
      lastTestedAt: twoDaysAgo
    },
    {
      name: "North Stepwell",
      type: "well",
      village: "Hundekari",
      lat: BASE_LAT - 0.005,
      lng: BASE_LNG - 0.004,
      tds: 190,
      ph: 7.1,
      answers: { toilet: false, cracked: false, cloudy: false, stagnant: false, illness: false },
      color: "green",
      reasons: [],
      lastTestedAt: fortyDaysAgo
    },
    {
      name: "South Farm Pond",
      type: "pond",
      village: "Hundekari",
      lat: BASE_LAT + 0.006,
      lng: BASE_LNG + 0.005,
      tds: 340,
      ph: 7.5,
      answers: { toilet: false, cracked: false, cloudy: false, stagnant: false, illness: false },
      color: "green",
      reasons: [],
      lastTestedAt: twoDaysAgo
    },
    {
      name: "River Ghat Standpost",
      type: "river",
      village: "Hundekari",
      lat: BASE_LAT - 0.002,
      lng: BASE_LNG - 0.002,
      tds: 540,
      ph: 7.0,
      answers: { toilet: false, cracked: false, cloudy: false, stagnant: false, illness: false },
      color: "yellow",
      reasons: ["TDS is above 500 ppm"],
      lastTestedAt: twoDaysAgo
    }
  ]);

  await Report.insertMany([
    { source: sources[0]._id, issue: "smell", createdAt: twoHoursAgo },
    { source: sources[0]._id, issue: "color", createdAt: twoHoursAgo }
  ]);

  console.log("Seeded 6 sources and 2 reports.");
  await mongoose.disconnect();
}

seed().catch(function (err) {
  console.error(err);
  process.exit(1);
});
