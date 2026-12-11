import express from 'express';
import { getEnvConfig } from '../config/env.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { moderateText } from '../utils/moderation.js';

const router = express.Router();

const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

/**
 * Built-in deterministic Ride Co-Pilot fallback when GEMINI_API_KEY is not configured.
 * Inspects live route state, remaining fuel, stops, weather, and sunset to provide
 * concise rider-safe responses + 1-tap confirmation actions.
 */
function buildFallbackCopilotResponse(question, ctx = {}) {
  const q = question.toLowerCase();
  const remainingKm = Number(ctx.remainingKm ?? ctx.distanceKm ?? 0);
  const fuelRangeKm = Number(ctx.fuelRangeKm ?? 320);
  const stops = Array.isArray(ctx.stops) ? ctx.stops : [];
  const nextPending = stops.find((s) => !s.confirmed && !s.skipped);
  const nextFuel = stops.find((s) => s.type === 'fuel' && !s.confirmed && !s.skipped);
  const nextSnack = stops.find((s) => s.type === 'snack' && !s.confirmed && !s.skipped);

  if (q.includes('mechanic') || q.includes('breakdown') || q.includes('puncture') || q.includes('sos')) {
    return {
      reply:
        'Opening Nearby Emergency Bike Help will show the closest motorcycle mechanics and puncture shops with tap-to-call numbers.',
      suggestedAction: {
        type: 'emergency_mechanic',
        label: 'Open Emergency Mechanics',
      },
      provider: 'built-in-copilot',
    };
  }

  if (q.includes('fuel') || q.includes('petrol') || q.includes('gas') || q.includes('tank')) {
    if (q.includes('add') || q.includes('need') || q.includes('soon')) {
      return {
        reply: `You have ${Math.round(remainingKm)} km left on this leg with a ${fuelRangeKm} km tank range. Want me to insert an extra fuel stop ahead?`,
        suggestedAction: {
          type: 'add_fuel',
          label: 'Confirm: Add Fuel Pit-Stop',
        },
        provider: 'built-in-copilot',
      };
    }
    const fuelMsg = nextFuel
      ? `Next planned fuel stop is ${nextFuel.name} around ${nextFuel.arrivalTimeLabel} (${nextFuel.kmMark} km mark).`
      : remainingKm > fuelRangeKm * 0.75
      ? `Remaining distance (${Math.round(remainingKm)} km) is close to your ${fuelRangeKm} km tank range. I recommend adding a fuel stop.`
      : `You look good on fuel: ${Math.round(remainingKm)} km left vs your ${fuelRangeKm} km tank range.`;
    return {
      reply: fuelMsg,
      suggestedAction:
        !nextFuel && remainingKm > fuelRangeKm * 0.7
          ? { type: 'add_fuel', label: 'Confirm: Add Fuel Stop' }
          : { type: 'none' },
      provider: 'built-in-copilot',
    };
  }

  if (q.includes('snack') || q.includes('food') || q.includes('chai') || q.includes('eat') || q.includes('coffee') || q.includes('lunch') || q.includes('break')) {
    if (q.includes('skip') && nextSnack) {
      return {
        reply: `Confirm skipping "${nextSnack.name}" (${nextSnack.arrivalTimeLabel})? Your ETA will move up by ${nextSnack.durationMin || 20} minutes.`,
        suggestedAction: {
          type: 'skip_stop',
          stopId: nextSnack.id,
          label: `Confirm Skip: ${nextSnack.name}`,
        },
        provider: 'built-in-copilot',
      };
    }
    if (q.includes('add') || !nextSnack) {
      return {
        reply: 'Want me to add a 20-minute chai & snack pit-stop along your ongoing route?',
        suggestedAction: {
          type: 'add_snack',
          label: 'Confirm: Add Snack Break',
        },
        provider: 'built-in-copilot',
      };
    }
    return {
      reply: `Your next snack/meal stop is ${nextSnack.name} at ${nextSnack.arrivalTimeLabel} (${nextSnack.kmMark} km into the ride).`,
      suggestedAction: {
        type: 'confirm_stop',
        stopId: nextSnack.id,
        label: `Check-In at ${nextSnack.name}`,
      },
      provider: 'built-in-copilot',
    };
  }

  if (q.includes('weather') || q.includes('rain') || q.includes('fog') || q.includes('sunset') || q.includes('dark')) {
    const cond = ctx.weather?.condition || 'Clear conditions';
    const temp = ctx.weather?.temperatureC != null ? `${ctx.weather.temperatureC}°C` : '';
    const rainNote =
      ctx.weather?.maxRainProbNext12h >= 40
        ? `Rain chance up to ${ctx.weather.maxRainProbNext12h}% in the next 12h—keep waterproof gear handy.`
        : 'Low rain risk along this route.';
    const sunsetNote = ctx.sunsetLabel ? ` Local sunset is at ${ctx.sunsetLabel}.` : '';
    return {
      reply: `Current weather: ${cond} ${temp}. ${rainNote}${sunsetNote}`,
      suggestedAction: { type: 'none' },
      provider: 'built-in-copilot',
    };
  }

  if (q.includes('skip') && nextPending) {
    return {
      reply: `Ready to skip "${nextPending.name}" (${nextPending.arrivalTimeLabel}) and recalculate your route ETA?`,
      suggestedAction: {
        type: 'skip_stop',
        stopId: nextPending.id,
        label: `Confirm Skip: ${nextPending.name}`,
      },
      provider: 'built-in-copilot',
    };
  }

  if (q.includes('confirm') || q.includes('done') || q.includes('arrived') || q.includes('reached')) {
    if (nextPending) {
      return {
        reply: `Confirm arrival at "${nextPending.name}"? I will mark it complete and update the next leg.`,
        suggestedAction: {
          type: 'confirm_stop',
          stopId: nextPending.id,
          label: `Confirm Reached: ${nextPending.name}`,
        },
        provider: 'built-in-copilot',
      };
    }
  }

  const nextSummary = nextPending
    ? `Next stop is ${nextPending.name} at ${nextPending.arrivalTimeLabel} (${nextPending.kmMark} km).`
    : 'You are on the final leg toward your destination.';
  return {
    reply: `Ongoing ride to ${ctx.toLabel || 'destination'}: ${Math.round(remainingKm)} km remaining. ${nextSummary} Ask about fuel, snacks, weather, mechanics, or say "confirm" / "skip".`,
    suggestedAction: nextPending
      ? { type: 'confirm_stop', stopId: nextPending.id, label: `Confirm ${nextPending.name}` }
      : { type: 'none' },
    provider: 'built-in-copilot',
  };
}

// POST /api/ai/copilot
router.post('/copilot', writeLimiter, async (req, res) => {
  try {
    const { message, routeContext = {} } = req.body;
    const mod = moderateText(message, { maxLength: 500 });
    if (!mod.ok) return res.status(400).json({ error: mod.error });
    if (!mod.text) return res.status(400).json({ error: 'Ask a question or give a voice command.' });

    const { geminiApiKey } = getEnvConfig();
    if (!geminiApiKey) {
      return res.json(buildFallbackCopilotResponse(mod.text, routeContext));
    }

    const systemPrompt = `You are RideTrail AI Co-Pilot for motorcycle riders currently on a solo ride.
Keep answers concise (max 2 short sentences, suitable to be spoken aloud over helmet intercom).
Always respond strictly as valid JSON with shape:
{
  "reply": "concise spoken-friendly rider advice",
  "suggestedAction": {
    "type": "none" | "confirm_stop" | "skip_stop" | "add_fuel" | "add_snack" | "emergency_mechanic",
    "stopId": "optional stop id from routeContext.stops",
    "label": "short button label if type != none"
  }
}`;

    const userPrompt = `Rider message: "${mod.text}"\nLive Route Context: ${JSON.stringify(routeContext)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const gRes = await fetch(`${GEMINI_URL}?key=${encodeURIComponent(geminiApiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!gRes.ok) {
      throw new Error(`Gemini HTTP ${gRes.status}`);
    }

    const gData = await gRes.json();
    const rawText = gData.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawText);

    return res.json({
      reply: parsed.reply || 'Route looks good—ride safe!',
      suggestedAction: parsed.suggestedAction || { type: 'none' },
      provider: 'gemini-2.5-flash',
    });
  } catch (err) {
    console.warn('AI Co-Pilot fallback triggered:', err.message);
    return res.json(buildFallbackCopilotResponse(req.body?.message || '', req.body?.routeContext));
  }
});

export default router;
