/**
 * Content moderation & anti-spam filter for posts, comments, profiles, and chat messages.
 */

const BLOCKED_TERMS = [
  'viagra',
  'casino',
  'crypto giveaway',
  'free bitcoin',
  'porn',
  'xxx',
  'buy followers',
  'loan shark',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'slut',
];

const URL_REGEX = /https?:\/\/[^\s]+/gi;

export function moderateText(input = '', { allowLinks = false, maxLength = 2000 } = {}) {
  const text = String(input || '').trim();

  if (text.length > maxLength) {
    return { ok: false, error: `Text exceeds maximum length of ${maxLength} characters.` };
  }

  const lower = text.toLowerCase();
  for (const term of BLOCKED_TERMS) {
    const pattern = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (pattern.test(lower)) {
      return {
        ok: false,
        error: 'Message or post contains prohibited language. Keep RideTrail respectful.',
      };
    }
  }

  // Spam repetition check (e.g., 10+ identical characters in a row)
  if (/(.)\1{9,}/.test(text)) {
    return { ok: false, error: 'Spam-like repeated characters detected.' };
  }

  // Excessive external links check
  const urls = text.match(URL_REGEX) || [];
  if (!allowLinks && urls.length > 2) {
    return { ok: false, error: 'Too many external links in a single submission.' };
  }

  return { ok: true, text };
}
