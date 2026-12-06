import { z } from "zod";

import { PLACEMENTS, PUBLISHER_ID_PATTERN, SLOT_ID_PATTERN } from "./ads.constants.js";

const placementSchema = z
  .object({
    enabled: z.boolean(),
    slotId: z
      .string()
      .trim()
      .regex(SLOT_ID_PATTERN, "Ad slot IDs are 10 digits (data-ad-slot in the AdSense code)")
      .or(z.literal("")),
  })
  .refine((value) => !value.enabled || value.slotId, {
    message: "Add the ad unit's slot ID before turning this placement on",
    path: ["slotId"],
  });

export const adsSchema = z
  .object({
    enabled: z.boolean(),
    publisherId: z
      .string()
      .trim()
      .regex(PUBLISHER_ID_PATTERN, "Publisher IDs look like ca-pub- followed by 16 digits")
      .or(z.literal("")),
    placements: z.object(Object.fromEntries(PLACEMENTS.map((key) => [key, placementSchema]))),
  })
  .strict()
  .refine((value) => !value.enabled || value.publisherId, {
    message: "Add your AdSense publisher ID before turning ads on",
    path: ["publisherId"],
  });
