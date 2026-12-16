require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { connectDatabase } = require("./database/db");
const workerRoutes = require("./routes/workers");
const sourceRoutes = require("./routes/sources");
const reportRoutes = require("./routes/reports");

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api", workerRoutes);
app.use("/api", sourceRoutes);
app.use("/api", reportRoutes);

const PORT = process.env.PORT || 5000;

connectDatabase()
  .then(function () {
    app.listen(PORT, function () {
      console.log("Server running on port " + PORT);
    });
  })
  .catch(function (err) {
    console.error("Mongo connection error:", err.message);
  });
