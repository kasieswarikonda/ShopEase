import { Star } from 'lucide-react';

/** Read-only star rating. `interactive` is handled separately in the review form. */
export default function StarRating({ value = 0, size = 15, showValue = false, count = null }) {
  const numeric = Number(value) || 0;
  const rounded = Math.round(numeric);
  return (
    <span className="star-rating" aria-label={`Rated ${numeric.toFixed(1)} out of 5`}>
      <span className="stars" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            size={size}
            className={star <= rounded ? 'star star-filled' : 'star'}
            fill={star <= rounded ? 'currentColor' : 'none'}
            strokeWidth={1.8}
          />
        ))}
      </span>
      {showValue ? <span className="rating-value">{numeric.toFixed(1)}</span> : null}
      {count !== null && count !== undefined ? <span className="rating-count">({count})</span> : null}
    </span>
  );
}
