/**
 * Environment variable validator & capability reporter.
 * Never exposes secret keys to the client; reports which integrations are active.
 */

export function getEnvConfig() {
  return {
    port: Number(process.env.PORT) || 5000,
    jwtSecret: process.env.JWT_SECRET || 'ridetrail_dev_secret_change_in_production',
    jwtRefreshSecret:
      process.env.JWT_REFRESH_SECRET ||
      `${process.env.JWT_SECRET || 'ridetrail_dev_secret'}_refresh`,
    mongodbUri: process.env.MONGODB_URI?.trim() || '',
    orsApiKey: process.env.ORS_API_KEY?.trim() || '',
    googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || '',
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
    googleServerKey:
      process.env.GOOGLE_SERVER_KEY?.trim() ||
      process.env.GOOGLE_PLACES_API_KEY?.trim() ||
      '',
    cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || '',
    cloudinaryApiKey: process.env.CLOUDINARY_API_KEY?.trim() || '',
    cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || '',
    clientOrigin: process.env.CLIENT_ORIGIN?.trim() || '',
  };
}

export function validateStartupEnv() {
  const cfg = getEnvConfig();
  const warnings = [];

  if (!process.env.JWT_SECRET) {
    warnings.push('JWT_SECRET is not set in server/.env (using development fallback secret).');
  }
  if (!cfg.mongodbUri) {
    warnings.push(
      'MONGODB_URI is not set in server/.env — using persistent local JSON store (server/src/data/local-db.json).'
    );
  }
  if (!cfg.googleServerKey) {
    warnings.push(
      'GOOGLE_SERVER_KEY is not set in server/.env — hybrid mode will use Overpass/Nominatim/OSRM fallback.'
    );
  }
  if (!cfg.orsApiKey && !cfg.googleServerKey) {
    warnings.push(
      'ORS_API_KEY is not set in server/.env — routing proxy will use public OSRM API automatically.'
    );
  }
  if (!cfg.googleClientId) {
    warnings.push(
      'GOOGLE_CLIENT_ID is not set in server/.env — Google Sign-In will report missing configuration until added.'
    );
  }
  if (!cfg.geminiApiKey) {
    warnings.push(
      'GEMINI_API_KEY is not set in server/.env — AI Ride Co-Pilot uses built-in route logic fallback.'
    );
  }
  if (!cfg.cloudinaryCloudName || !cfg.cloudinaryApiKey || !cfg.cloudinaryApiSecret) {
    warnings.push(
      'CLOUDINARY_* credentials are not set — uploaded media will be stored persistently in server/uploads/.'
    );
  }

  if (warnings.length > 0) {
    console.warn('\n⚠ RideTrail Environment Configuration Notes:');
    warnings.forEach((w) => console.warn(`  • ${w}`));
    console.warn('');
  }

  return {
    warnings,
    status: {
      mongodb: Boolean(cfg.mongodbUri),
      googleRoutes: Boolean(cfg.googleServerKey),
      googlePlaces: Boolean(cfg.googleServerKey),
      openRouteService: Boolean(cfg.orsApiKey),
      osrmFallback: true,
      googleOAuth: Boolean(cfg.googleClientId),
      aiCopilotGemini: Boolean(cfg.geminiApiKey),
      overpassPlaces: true,
      openMeteoWeather: true,
      cloudinaryStorage: Boolean(
        cfg.cloudinaryCloudName && cfg.cloudinaryApiKey && cfg.cloudinaryApiSecret
      ),
      localMediaStorage: true,
    },
  };
}
