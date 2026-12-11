import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, CheckCircle2, Star, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { uploadMediaFiles } from '../services/mediaService.js';

/**
 * Modal to check in at a sightseeing spot, add rider notes, star rating, and photo.
 */
export default function VisitedModal({ spot, onClose, onSaved }) {
  const { isAuthenticated, markPlaceVisited } = useAuth();
  const [rating, setRating] = useState(5);
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState(spot?.photo || '');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!spot) return null;

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadProgress(0);
    setError('');
    try {
      const [uploaded] = await uploadMediaFiles([file], {
        includeGps: false,
        onProgress: setUploadProgress,
      });
      if (uploaded?.url) setPhoto(uploaded.url);
    } catch (err) {
      setError(err.message || 'Failed to upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await markPlaceVisited({
        placeId: spot.id,
        name: spot.name,
        category: spot.category,
        lat: spot.lat,
        lng: spot.lng,
        rating,
        notes,
        photo,
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message === 'AUTH_REQUIRED' ? 'Please sign in to save visited spots.' : err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visited-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
              <CheckCircle2 className="h-3.5 w-3.5" /> Rider Check-In
            </span>
            <h3 id="visited-modal-title" className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
              {spot.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isAuthenticated ? (
          <div className="mt-5 rounded-2xl border border-orange-500/30 bg-orange-500/10 p-4 text-sm">
            <p className="font-semibold text-slate-900 dark:text-white">Sign in to save your ride log</p>
            <p className="mt-1 text-slate-600 dark:text-slate-300">
              Create a free RideTrail rider profile to record visited spots, personal notes, ratings, and ride stats.
            </p>
            <div className="mt-4 flex gap-3">
              <Link
                to="/login"
                className="flex-1 rounded-xl bg-orange-500 py-2.5 text-center font-semibold text-white hover:bg-orange-600"
              >
                Sign In / Sign Up
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Continue as Guest
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                Ride Rating
              </label>
              <div className="mt-2 flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`h-6 w-6 ${
                        star <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="visit-notes" className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                Road & Stop Notes
              </label>
              <textarea
                id="visit-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="How was the tarmac, parking, or view?"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                Ride Photo (optional)
              </label>
              <div className="mt-1.5 flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Camera className="h-4 w-4 text-orange-500" />
                  {uploading ? `Uploading ${uploadProgress}%` : 'Upload Photo (EXIF Stripped)'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploading}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                {photo && (
                  <img
                    src={photo}
                    alt="Spot preview"
                    className="h-11 w-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                  />
                )}
              </div>
            </div>

            {error && <p className="text-sm font-medium text-red-500">{error}</p>}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-slate-300 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 rounded-xl bg-orange-500 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/25 hover:bg-orange-600 disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Check-In'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
