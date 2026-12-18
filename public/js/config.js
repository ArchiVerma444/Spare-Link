/* Public browser config. Nothing secret belongs here.
   Supabase dashboard → Project Settings → Data API: paste URL + anon key below.
   Contact details below are the real ones shown on every page. */
window.LINK_CONFIG = {
  SUPABASE_URL: 'https://YOUR_PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR_SUPABASE_ANON_KEY',

  CONTACT: {
    email: 'archiverma.tag@gmail.com',
    addressLines: ['Nagpur, Maharashtra, India'],
    mapLabel: 'Link · Nagpur',
    mapCenter: [21.1458, 79.0882], // Nagpur city centre
  },

  // Free MapTiler key → cloud.maptiler.com → Account → API Keys.
  // Client-side keys are normal for maps: restrict the key to your domain in
  // the MapTiler dashboard. Leave the placeholder to use keyless fallback maps.
  MAPTILER_KEY: 'YOUR_MAPTILER_KEY',

  // Real GitHub profiles, shown in the footer contact section on every page.
  SOCIAL: {
    github: 'https://github.com/archivermatag-tech',
    githubAlt: 'https://github.com/Archi114',
  },

  AREAS: ['Sadar', 'Dharampeth', 'Sitabuldi', 'Itwari', 'Kamptee Road'],

  // Approximate area centres used only to place listing dots on the map.
  AREA_COORDS: {
    'Sadar': [21.1520, 79.0820],
    'Dharampeth': [21.1310, 79.0620],
    'Sitabuldi': [21.1466, 79.0896],
    'Itwari': [21.1560, 79.1010],
    'Kamptee Road': [21.1700, 79.1100],
  },
};
