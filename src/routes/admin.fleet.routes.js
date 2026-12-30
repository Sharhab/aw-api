const router = require("express").Router();
const axios = require("axios");
const mongoose = require("mongoose");
const FleetBike = require("../models/FleetBike");
const { auth } = require("../middleware/auth");
const { requireRole } = require("../middleware/requireRole");
const { tenantScope } = require("../middleware/tenantScop");

router.use(auth);
router.use(requireRole("tenant_admin", "super_admin"));
router.use(tenantScope);

function traccarClient() {
  const baseURL = String(process.env.TRACCAR_URL || "").replace(/\/$/, "");
  const token = String(process.env.TRACCAR_API_TOKEN || "");
  if (!baseURL || !token) {
    const error = new Error("GPS tracking service is not configured. Set TRACCAR_URL and TRACCAR_API_TOKEN.");
    error.statusCode = 503;
    throw error;
  }
  return axios.create({
    baseURL: baseURL + "/api",
    timeout: 12000,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
  });
}

function safeTraccarError(error) {
  const message = error?.response?.data?.message || error?.response?.data || error?.message;
  return typeof message === "string" ? message : "GPS tracking service request failed";
}

// List physical fleet bikes for the selected tenant.
router.get("/", async (req, res, next) => {
  try {
    if (!req.tenantId) return res.status(400).json({ message: "Missing tenant scope (x-tenant-id)" });
    const bikes = await FleetBike.find({ tenantId: req.tenantId }).sort({ createdAt: -1 }).lean();
    res.json(bikes);
  } catch (error) { next(error); }
});

// Register a physical motorcycle and provision its GPS device in Traccar.
router.post("/", async (req, res, next) => {
  let created;
  let traccarDevice;
  try {
    const body = req.body || {};
    const fleetCode = String(body.fleetCode || "").trim().toUpperCase();
    const registrationNumber = String(body.registrationNumber || "").trim().toUpperCase();
    const trackerImei = String(body.trackerImei || "").trim();
    if (!fleetCode || !registrationNumber || !/^\d{14,17}$/.test(trackerImei)) {
      return res.status(400).json({ message: "Fleet ID, registration number and a valid tracker IMEI (14–17 digits) are required." });
    }

    const client = traccarClient();
    created = await FleetBike.create({
      tenantId: req.tenantId,
      fleetCode,
      registrationNumber,
      makeModel: String(body.makeModel || "").trim(),
      color: String(body.color || "").trim(),
      trackerImei,
      simNumber: String(body.simNumber || "").trim(),
      assignedRiderName: String(body.assignedRiderName || "").trim(),
      assignedRiderPhone: String(body.assignedRiderPhone || "").trim(),
      status: ["active", "maintenance", "inactive", "stolen"].includes(body.status) ? body.status : "active",
      notes: String(body.notes || "").trim(),
    });

    try {
      const response = await client.post("/devices", {
        name: fleetCode + " — " + registrationNumber,
        uniqueId: trackerImei,
        category: "motorcycle",
        attributes: { fleetCode, tenantId: String(req.tenantId), registrationNumber },
      });
      traccarDevice = response.data;
      created = await FleetBike.findByIdAndUpdate(
        created._id,
        { traccarDeviceId: Number(traccarDevice.id) },
        { new: true }
      ).lean();
    } catch (error) {
      await FleetBike.findByIdAndDelete(created._id);
      if (error?.response?.status === 409) {
        return res.status(409).json({ message: "This tracker IMEI is already registered in the GPS tracking server." });
      }
      throw error;
    }
    res.status(201).json(created);
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: "Fleet ID, registration number or tracker IMEI already exists for this tenant." });
    if (error?.response || error?.statusCode === 503) {
      return res.status(error.statusCode || 502).json({ message: safeTraccarError(error) });
    }
    next(error);
  }
});

// Update fleet metadata. Tracker identity is immutable after provisioning.
router.put("/:id", async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid bike ID" });
    const body = req.body || {};
    const updates = {};
    for (const key of ["fleetCode", "registrationNumber", "makeModel", "color", "simNumber", "assignedRiderName", "assignedRiderPhone", "notes"]) {
      if (body[key] !== undefined) updates[key] = String(body[key]).trim();
    }
    if (body.status !== undefined) {
      if (!["active", "maintenance", "inactive", "stolen"].includes(body.status)) return res.status(400).json({ message: "Invalid fleet status" });
      updates.status = body.status;
    }
    const bike = await FleetBike.findOneAndUpdate(
      { _id: req.params.id, tenantId: req.tenantId }, updates, { new: true, runValidators: true }
    ).lean();
    if (!bike) return res.status(404).json({ message: "Fleet bike not found" });
    res.json(bike);
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: "Fleet ID or registration number already exists." });
    next(error);
  }
});

// Soft-deactivate a physical bike; retain tracking and audit history.
router.delete("/:id", async (req, res, next) => {
  try {
    const bike = await FleetBike.findOneAndUpdate(
      { _id: req.params.id, tenantId: req.tenantId },
      { status: "inactive" },
      { new: true }
    ).lean();
    if (!bike) return res.status(404).json({ message: "Fleet bike not found" });
    res.json({ ok: true, bike });
  } catch (error) { next(error); }
});

// Latest GPS positions for this tenant's registered physical bikes.
router.get("/tracking/live", async (req, res, next) => {
  try {
    const bikes = await FleetBike.find({ tenantId: req.tenantId, traccarDeviceId: { $ne: null } }).lean();
    if (!bikes.length) return res.json([]);
    const client = traccarClient();
    const [positionsResponse, devicesResponse] = await Promise.all([
      client.get("/positions"),
      client.get("/devices"),
    ]);
    const positions = Array.isArray(positionsResponse.data) ? positionsResponse.data : [];
    const devices = Array.isArray(devicesResponse.data) ? devicesResponse.data : [];
    const deviceById = new Map(devices.map((device) => [Number(device.id), device]));
    const positionById = new Map(positions.map((position) => [Number(position.deviceId), position]));
    const result = bikes.map((bike) => {
      const position = positionById.get(Number(bike.traccarDeviceId)) || null;
      const device = deviceById.get(Number(bike.traccarDeviceId)) || null;
      return {
        ...bike,
        tracker: {
          online: Boolean(device?.status === "online"),
          lastUpdate: device?.lastUpdate || position?.fixTime || null,
          position: position ? {
            latitude: position.latitude,
            longitude: position.longitude,
            speedKnots: position.speed,
            course: position.course,
            fixTime: position.fixTime,
            ignition: position.attributes?.ignition ?? null,
            batteryLevel: position.attributes?.batteryLevel ?? null,
            address: position.address || "",
          } : null,
        },
      };
    });
    res.json(result);
  } catch (error) {
    if (error?.response || error?.statusCode === 503) return res.status(error.statusCode || 502).json({ message: safeTraccarError(error) });
    next(error);
  }
});

module.exports = router;
