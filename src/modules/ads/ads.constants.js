// Where an ad unit can appear on the public site. Each one gets its own
// AdSense ad unit (slot ID) so its earnings show separately in AdSense.
// Kept in step with PLACEMENTS in the frontend's src/lib/adsense.js.
export const PLACEMENTS = ["blogPost", "blogList", "project", "home"];

// AdSense publisher ID as shown in AdSense → Account → Account information.
export const PUBLISHER_ID_PATTERN = /^ca-pub-\d{16}$/;

// A display ad unit's data-ad-slot value.
export const SLOT_ID_PATTERN = /^\d{10}$/;

// Google's certification authority ID for ads.txt — the same for every
// AdSense publisher.
export const GOOGLE_ADS_TXT_CERT_ID = "f08c47fec0942fa0";
