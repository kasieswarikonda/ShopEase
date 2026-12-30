export default function Loader({ label = 'Loading…', fullPage = false }) {
  return (
    <div className={`loader-wrap ${fullPage ? 'loader-page' : ''}`} role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
