import mongoose from "mongoose";

import { PLACEMENTS } from "./ads.constants.js";

const placementSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    slotId: { type: String, trim: true, default: "" },
  },
  { _id: false },
);

const placementsSchema = new mongoose.Schema(
  Object.fromEntries(PLACEMENTS.map((key) => [key, { type: placementSchema, default: () => ({}) }])),
  { _id: false },
);

// Single shared document, like Appearance and Settings.
const adsSchema = new mongoose.Schema(
  {
    // Master switch: when off, no AdSense script loads anywhere.
    enabled: { type: Boolean, default: false },

    // ca-pub-XXXXXXXXXXXXXXXX. Also drives /ads.txt, which is served as
    // soon as this is set (AdSense checks it during site review, before
    // ads are switched on).
    publisherId: { type: String, trim: true, default: "" },

    placements: { type: placementsSchema, default: () => ({}) },

    updatedBy: { type: String, default: "" },
  },
  { timestamps: true },
);

const Ads = mongoose.model("Ads", adsSchema);
export default Ads;
