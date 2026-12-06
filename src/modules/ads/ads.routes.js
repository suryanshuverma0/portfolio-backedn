import express from "express";

import protectAdmin from "../../middleware/protectAdmin.middleware.js";
import validate from "../../middleware/validate.middleware.js";
import Ads from "./ads.model.js";
import { PLACEMENTS, GOOGLE_ADS_TXT_CERT_ID } from "./ads.constants.js";
import { adsSchema } from "./ads.validation.js";

/*
  Google AdSense configuration, edited in admin → Ads.

  GET  /public   what the site needs to render ads (no-cache, read per visit)
  GET  /ads.txt  the IAB ads.txt line; the frontend's vercel.json rewrites
                 https://www.suryanshuverma.com.np/ads.txt here
  GET  /         admin view
  PUT  /         admin save
*/

const router = express.Router();

const getDoc = async () => (await Ads.findOne({})) || Ads.create({});

const placementsView = (placements) =>
  Object.fromEntries(
    PLACEMENTS.map((key) => [
      key,
      { enabled: Boolean(placements?.[key]?.enabled), slotId: placements?.[key]?.slotId || "" },
    ]),
  );

const adminView = (doc) => ({
  enabled: doc.enabled,
  publisherId: doc.publisherId,
  placements: placementsView(doc.placements),
  updatedAt: doc.updatedAt,
  updatedBy: doc.updatedBy,
});

// Only what a visitor's browser needs: nothing is sent while ads are off,
// and a placement is listed only when it is on and has a slot.
const publicView = (doc) => {
  if (!doc?.enabled || !doc.publisherId) return { enabled: false };

  const placements = Object.fromEntries(
    PLACEMENTS.filter((key) => doc.placements?.[key]?.enabled && doc.placements[key].slotId).map((key) => [
      key,
      doc.placements[key].slotId,
    ]),
  );

  return { enabled: true, publisherId: doc.publisherId, placements };
};

const handle = (fn) => async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await fn(req, res) });
  } catch (error) {
    next(error);
  }
};

router.get(
  "/public",
  handle(async (req, res) => {
    res.set("Cache-Control", "no-cache");
    return publicView(await Ads.findOne({}).lean());
  }),
);

router.get("/ads.txt", async (req, res, next) => {
  try {
    const doc = await Ads.findOne({}).select("publisherId").lean();

    if (!doc?.publisherId) {
      return res.status(404).type("text/plain").send("ads.txt is not configured\n");
    }

    // ads.txt wants the pub- form, without the ca- prefix.
    const pub = doc.publisherId.replace(/^ca-/, "");

    res.set("Cache-Control", "public, max-age=3600");
    return res.status(200).type("text/plain").send(`google.com, ${pub}, DIRECT, ${GOOGLE_ADS_TXT_CERT_ID}\n`);
  } catch (error) {
    return next(error);
  }
});

router.get("/", protectAdmin, handle(async () => adminView(await getDoc())));

router.put(
  "/",
  protectAdmin,
  validate(adsSchema),
  handle(async (req) => {
    const doc = await getDoc();
    const { enabled, publisherId, placements } = req.validatedData;

    doc.enabled = enabled;
    doc.publisherId = publisherId;
    doc.placements = placements;
    doc.updatedBy = req.user?.email || "";

    await doc.save();
    return adminView(doc);
  }),
);

export default router;
